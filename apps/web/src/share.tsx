/** Tombol dan lembar Share. Gambarnya selalu sudah jadi sebelum tombolnya bisa ditekan. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Chip } from "./match-fields";
import { MAX_ROWS, ShareCardView, SIZE, visibleRows, type Look, type Shape } from "./share-card";
import { shareText, type ShareCard } from "./share-data";
import { download, renderCard, shrinkPhoto, toDataUrl } from "./share-image";
import { errMsg, outlineBtn, primaryBtn } from "./ui";

const KIND: Record<ShareCard["kind"], string> = {
  podium: "Podium",
  table: "Full ranking",
  me: "My result",
  moves: "Promotion",
};

/** Pilihan terakhir di HP ini; foto tidak ikut disimpan. */
const STORE = "sicopa-share";
function savedChoice(): { shape: Shape; look: "navy" | "court" | "none" } {
  let v: { shape?: unknown; look?: unknown } | null = null;
  try {
    v = JSON.parse(localStorage.getItem(STORE) ?? "null");
  } catch {
    // Penyimpanan diblokir atau isinya rusak: pakai bawaan.
  }
  return {
    shape: v?.shape === "story" ? "story" : "square",
    look: v?.look === "court" || v?.look === "none" ? v.look : "navy",
  };
}

const canShareFiles = () =>
  !!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] });

const facesOf = (card: ShareCard, from: number) =>
  (card.kind === "me" ? [card.photo] : visibleRows(card, from).map((r) => r.photo)).filter(
    (u): u is string => !!u
  );

/** Foto diganti data URL-nya; yang gagal dimuat menjadi inisial. */
function withFaces(card: ShareCard, faces: Record<string, string | null>): ShareCard {
  const swap = (u?: string) => (u && faces[u]) || undefined;
  if (card.kind === "me") return { ...card, photo: swap(card.photo) };
  if (card.kind === "moves") return card;
  return { ...card, rows: card.rows.map((r) => ({ ...r, photo: swap(r.photo) })) };
}

function ShareSheet({
  cards,
  url,
  photo,
  onClose,
}: {
  cards: ShareCard[];
  url: string;
  photo?: string | null;
  onClose: () => void;
}) {
  const [kind, setKind] = useState(cards[0]!.kind);
  const [choice, setChoice] = useState(savedChoice);
  const [bg, setBg] = useState<{ photo: string; from: "session" | "own" } | null>(null);
  const [darkness, setDarkness] = useState(0.55);
  const [from, setFrom] = useState(0);
  const [faces, setFaces] = useState<Record<string, string | null>>({});
  const [tries, setTries] = useState(0);
  const [made, setMade] = useState<{ key: string; file?: File; error?: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const card = cards.find((c) => c.kind === kind) ?? cards[0]!;
  const { shape } = choice;
  const look: Look = bg ? { photo: bg.photo, darkness } : choice.look;
  const { w, h } = SIZE[shape];

  // Foto profil yang tampil, sekali per alamat.
  const wanted = facesOf(card, from);
  const missing = wanted.filter((u) => !(u in faces));
  const missingKey = missing.join("\n");
  useEffect(() => {
    if (!missingKey) return;
    let gone = false;
    const urls = missingKey.split("\n");
    void Promise.all(urls.map(toDataUrl)).then((got) => {
      if (!gone) setFaces((f) => ({ ...f, ...Object.fromEntries(urls.map((u, i) => [u, got[i]!])) }));
    });
    return () => {
      gone = true;
    };
  }, [missingKey]);

  const cardKey = JSON.stringify(card);
  // Gambar hanya dipakai bila kuncinya sama dengan pilihan yang sedang tampil.
  const key = useMemo(
    () => JSON.stringify([cardKey, shape, look, from, tries]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardKey, shape, choice.look, bg, darkness, from, tries]
  );
  const waiting = missing.length > 0;
  useEffect(() => {
    if (waiting) return;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const name = `${card.title} ${KIND[card.kind]}`.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60);
        const file = await renderCard(node.current!, shape, `${name}.png`);
        if (!stale) setMade({ key, file });
      } catch (e) {
        if (!stale) setMade({ key, error: errMsg(e) });
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, waiting]);
  const now = !waiting && made?.key === key ? made : null;
  const file = now?.file;

  // Pratinjau: kartu asli yang diperkecil.
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  useEffect(() => {
    const fit = () =>
      setScale(Math.min((frame.current?.clientWidth ?? 320) / w, (window.innerHeight * 0.46) / h));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [w, h]);

  function choose(next: Partial<typeof choice>) {
    const v = { ...choice, ...next };
    setChoice(v);
    try {
      localStorage.setItem(STORE, JSON.stringify(v));
    } catch {
      // Tidak tersimpan: pilihannya tetap berlaku sekarang.
    }
  }

  async function usePhoto(from: "session" | "own", get: () => Promise<string | null>) {
    setNote(null);
    const got = await get().catch(() => null);
    if (got) setBg({ photo: got, from });
    else setNote("Couldn't open that photo. Try another one.");
  }

  // Tanpa await sebelum share(): iPhone hanya mengizinkannya langsung setelah ketukan.
  function share(f: File) {
    setNote(null);
    navigator
      .share({ files: [f], title: card.title, text: shareText(card.title, url) })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setNote("Couldn't open sharing. Save the picture instead.");
      });
  }

  const [canShare] = useState(canShareFiles);
  const save = (
    <button
      disabled={!file}
      onClick={() => {
        download(file!);
        setNote("Picture saved.");
      }}
      className={`${canShare ? outlineBtn : primaryBtn} flex-1`}
    >
      {canShare || file ? "Save" : "Preparing…"}
    </button>
  );
  const pages = card.kind === "table" ? Math.ceil(card.rows.length / MAX_ROWS) : 1;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      className="sim-sheet-in mx-auto mb-0 mt-auto max-h-[94dvh] w-full max-w-md overflow-hidden rounded-t-3xl bg-surface-container-lowest p-0 text-left text-on-surface shadow-2xl backdrop:bg-black/60 md:mb-auto md:rounded-3xl"
    >
      <div className="flex max-h-[94dvh] flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-3">
          <h2 id="share-title" className="font-display text-xl font-bold">Share</h2>
          <button
            onClick={() => dialog.current?.close()}
            aria-label="Close"
            className="-mr-2 grid h-11 w-11 place-items-center rounded-xl text-on-surface-variant hover:bg-surface-container-low"
          >
            <span aria-hidden className="material-symbols-outlined">close</span>
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-3">
          {cards.length > 1 && (
            <div role="group" aria-label="Picture" className="flex flex-wrap gap-2">
              {cards.map((c) => (
                <Chip
                  key={c.kind}
                  active={c.kind === card.kind}
                  label={KIND[c.kind]}
                  onClick={() => {
                    setKind(c.kind);
                    setFrom(0);
                  }}
                />
              ))}
            </div>
          )}
          <div ref={frame}>
            <div
              role="img"
              aria-label={`${KIND[card.kind]} picture for ${card.title}`}
              className="mx-auto overflow-hidden rounded-2xl bg-[conic-gradient(#0000_90deg,#d6dae3_0_180deg,#0000_0_270deg,#d6dae3_0)] bg-[length:24px_24px]"
              style={{ width: w * scale, height: h * scale }}
            >
              <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: w, height: h }}>
                <div ref={node}>
                  <ShareCardView card={withFaces(card, faces)} shape={shape} look={look} from={from} />
                </div>
              </div>
            </div>
          </div>
          <details className="group rounded-2xl bg-surface-container-low px-4">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
              Customize
              <span aria-hidden className="material-symbols-outlined transition group-open:rotate-180">
                expand_more
              </span>
            </summary>
            <div className="space-y-4 pb-4">
              <div role="group" aria-label="Shape" className="flex flex-wrap gap-2">
                <Chip active={shape === "square"} label="Square" onClick={() => choose({ shape: "square" })} />
                <Chip active={shape === "story"} label="Story" onClick={() => choose({ shape: "story" })} />
              </div>
              <div role="group" aria-label="Background" className="flex flex-wrap gap-2">
                {(
                  [
                    ["navy", "Navy"],
                    ["court", "Court blue"],
                    ["none", "No background"],
                  ] as const
                ).map(([k, label]) => (
                  <Chip
                    key={k}
                    active={!bg && choice.look === k}
                    label={label}
                    onClick={() => {
                      setBg(null);
                      choose({ look: k });
                    }}
                  />
                ))}
                {photo && (
                  <Chip
                    active={bg?.from === "session"}
                    label="Session photo"
                    onClick={() => void usePhoto("session", () => toDataUrl(photo))}
                  />
                )}
                <label
                  className={`flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-primary ${
                    bg?.from === "own"
                      ? "bg-primary-fixed text-on-primary-fixed"
                      : "border border-outline-variant text-on-surface-variant hover:bg-surface-container"
                  }`}
                >
                  {bg?.from === "own" ? "Change photo" : "Your photo"}
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = ""; // file yang sama tetap bisa dipilih lagi
                      if (f) void usePhoto("own", () => shrinkPhoto(f));
                    }}
                  />
                </label>
              </div>
              {bg && (
                <label className="block text-sm font-semibold">
                  Photo darkness
                  <input
                    type="range"
                    min={0.2}
                    max={0.9}
                    step={0.05}
                    value={darkness}
                    onChange={(e) => setDarkness(+e.target.value)}
                    className="block h-11 w-full accent-primary"
                  />
                </label>
              )}
              {pages > 1 && card.kind === "table" && (
                <label className="block text-sm font-semibold">
                  Rows
                  <select value={from} onChange={(e) => setFrom(+e.target.value)} className="input mt-1 min-h-11">
                    {Array.from({ length: pages }, (_, i) => i * MAX_ROWS).map((n) => (
                      <option key={n} value={n}>
                        {`${n + 1} to ${Math.min(n + MAX_ROWS, card.rows.length)}`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </details>
        </div>
        <div className="space-y-2 border-t border-outline-variant/30 p-4">
          {now?.error ? (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0">Couldn't make the picture.</span>
              <button onClick={() => setTries((n) => n + 1)} className={outlineBtn}>
                Try again
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              {canShare && (
                <button disabled={!file} onClick={() => share(file!)} className={`${primaryBtn} flex-1`}>
                  {file ? "Share" : "Preparing…"}
                </button>
              )}
              {save}
            </div>
          )}
          <p role="status" className="text-center text-xs text-on-surface-variant empty:hidden">
            {note}
          </p>
        </div>
      </div>
    </dialog>
  );
}

export function ShareButton({
  cards,
  url,
  photo,
  label = "Share",
  className = outlineBtn,
}: {
  cards: ShareCard[];
  /** Alamat halaman di aplikasi, misalnya "/session/ID". */
  url: string;
  /** Foto sesi, ditawarkan sebagai latar. */
  photo?: string | null;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!cards.length) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open && (
        <ShareSheet
          cards={cards}
          url={window.location.origin + url}
          photo={photo}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
