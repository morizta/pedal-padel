/** Kartu (DOM) → PNG, seluruhnya di HP. */
import { toPng } from "html-to-image";
import { SIZE, type Shape } from "./share-card";

/** node: kartu berukuran asli dari ShareCardView, fotonya sudah data URL. */
export async function renderCard(node: HTMLElement, shape: Shape, fileName: string): Promise<File> {
  const { w, h } = SIZE[shape];
  // Tanpa ini teks memakai font pengganti dan foto bisa kosong.
  await document.fonts?.ready;
  await waitForImages(node);
  const bg = node.querySelector<HTMLImageElement>("img[data-share-bg]");
  // Data URL foto besar sering gagal tertanam di SVG foreignObject di HP, jadi
  // foto latar tidak dititipkan ke html-to-image melainkan digambar di compose().
  const filter = (n: Node) => n !== bg;
  const options = { width: w, height: h, pixelRatio: 1, filter };
  // Render pertama di Safari sering belum lengkap: sekali pemanasan, dibuang.
  await toPng(node, options).catch(() => "");
  const card = await loadImage(await toPng(node, options));
  const blob = await compose(bg && (await loadImage(bg.src)), card, w, h);
  return new File([blob], fileName, { type: "image/png" });
}

/** Foto → data URL supaya canvas boleh membacanya. Null bila gagal. */
export async function toDataUrl(url: string): Promise<string | null> {
  try {
    let src = url;
    if (!url.startsWith("data:")) {
      const res = await fetch(url, { signal: AbortSignal.timeout?.(8000) });
      if (!res.ok) return null;
      src = await readFile(await res.blob());
    }
    await loadImage(src);
    return src;
  } catch {
    return null;
  }
}

function readFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Couldn't read the photo."));
    reader.readAsDataURL(file);
  });
}

/** Pastikan semua <img> di node sudah ter-load/decode sebelum di-capture. */
export async function waitForImages(node: HTMLElement): Promise<void> {
  const imgs = Array.from(node.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) =>
      img.complete // juga yang sudah gagal: onerror-nya tidak akan datang lagi
        ? img.decode().catch(() => undefined)
        : new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
          })
    )
  );
}

/** Muat gambar dari URL/data URL. */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't load a picture."));
    img.src = src;
  });
}

/** Foto latar (cover) lewat canvas, lalu isi kartu di atasnya. */
function compose(photo: HTMLImageElement | null, card: HTMLImageElement, w: number, h: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw pictures.");
  if (photo) {
    const s = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
    const pw = photo.naturalWidth * s;
    const ph = photo.naturalHeight * s;
    ctx.drawImage(photo, (w - pw) / 2, (h - ph) / 2, pw, ph);
  }
  ctx.drawImage(card, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture is empty."))), "image/png")
  );
}

/**
 * Foto kamera HP bisa 4000 px / 8 MB. Data URL sebesar itu berat di preview dan
 * gampang gagal saat capture, jadi diperkecil dulu — 1600 px sudah lebih dari
 * cukup untuk kanvas 1080×1920.
 */
export async function shrinkPhoto(file: File, max = 1600): Promise<string> {
  const src = await readFile(file);
  const img = await loadImage(src);
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1 && file.size <= 1_500_000) return src;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * Simpan file. Pakai blob URL (bukan data URL): di HP, data URL beberapa MB
 * kerap ditolak/diabaikan browser saat diunduh. Anchor dipasang ke DOM dulu
 * karena sebagian browser mobile mengabaikan klik pada elemen lepas.
 */
export function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
