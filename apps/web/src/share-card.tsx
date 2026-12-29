/**
 * Tampilan gambar berbagi, ukuran sebenarnya (px). Gaya ditulis inline karena
 * node ini disalin utuh oleh html-to-image.
 */
import type { CSSProperties, ReactNode } from "react";
import type { CardRow, ShareCard } from "./share-data";
import { initialsOf } from "./ui";

export type Shape = "square" | "story";
export type Look = "navy" | "court" | "none" | { photo: string; darkness: number };

export const SIZE: Record<Shape, { w: number; h: number }> = {
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
};
export const MAX_ROWS = 10;

const NAVY = "#131b2e";
const LIME = "#c3f400";
const COURT = "#0058be";
const DIM = "rgba(255,255,255,.78)";
const DISPLAY = "'Hanken Grotesk', sans-serif";
const MONO = "'JetBrains Mono', monospace";

const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const twoLines: CSSProperties = {
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: 2,
  overflow: "hidden",
  overflowWrap: "anywhere",
};

/** Nama panjang mengecil sampai 60%, setelah itu terpotong. */
const fit = (text: string, base: number, width: number) =>
  Math.round(Math.max(base * 0.6, Math.min(base, width / ([...text].length * 0.58))));

export const visibleRows = (card: ShareCard, from: number): CardRow[] =>
  card.kind === "table" ? card.rows.slice(from, from + MAX_ROWS) : card.kind === "podium" ? card.rows : [];

function Face({ name, src, size }: { name: string; src?: string; size: number }) {
  const box: CSSProperties = { width: size, height: size, borderRadius: size, flex: "none" };
  return src ? (
    <img src={src} alt="" style={{ ...box, objectFit: "cover" }} />
  ) : (
    <span
      style={{
        ...box,
        display: "grid",
        placeItems: "center",
        background: "#3f465c",
        color: "#fff",
        fontFamily: DISPLAY,
        fontWeight: 700,
        fontSize: size * 0.38,
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

const STEP: Record<number, { h: number; bg: string; ink: string }> = {
  1: { h: 220, bg: LIME, ink: "#161e00" },
  2: { h: 160, bg: "#fff", ink: NAVY },
  3: { h: 112, bg: "#aeb6c9", ink: NAVY },
};

function Podium({ rows }: { rows: CardRow[] }) {
  const ranks = [...new Set(rows.map((r) => r.rank))];
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 20 }}>
      {ranks.map((rank, i) => {
        const tied = rows.filter((r) => r.rank === rank);
        const shown = tied.length > 3 ? tied.slice(0, 2) : tied;
        const alone = tied.length === 1;
        const step = STEP[rank]!;
        return (
          <div key={rank} style={{ order: [1, 0, 2][i], width: 298, textAlign: "center" }}>
            {shown.map((r) => (
              <div key={r.key} style={{ display: "grid", justifyItems: "center", marginBottom: alone ? 22 : 12 }}>
                <Face name={r.name} src={r.photo} size={alone ? 136 : 72} />
                <div
                  style={{
                    ...twoLines,
                    maxWidth: 298,
                    marginTop: 10,
                    fontFamily: DISPLAY,
                    fontWeight: 700,
                    lineHeight: 1.15,
                    fontSize: alone ? fit(r.name, 46, 520) : fit(r.name, 32, 298),
                    ...(alone ? {} : { WebkitLineClamp: 1 }),
                  }}
                >
                  {r.name}
                </div>
                <div style={{ fontFamily: MONO, fontSize: alone ? 32 : 24, color: DIM }}>{r.value}</div>
              </div>
            ))}
            {shown.length < tied.length && (
              <div style={{ fontSize: 26, color: DIM, marginBottom: 12 }}>{`+${tied.length - shown.length} more`}</div>
            )}
            <div
              style={{
                height: step.h,
                display: "grid",
                placeItems: "center",
                borderRadius: "28px 28px 0 0",
                background: step.bg,
                color: step.ink,
                fontFamily: DISPLAY,
                fontWeight: 800,
                fontSize: 104,
                lineHeight: 1,
              }}
            >
              {rank}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Table({ rows, story }: { rows: CardRow[]; story: boolean }) {
  const h = story ? 116 : 72;
  const size = story ? 44 : 36;
  return (
    <div>
      {rows.map((r) => (
        <div
          key={r.key}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            height: h,
            borderBottom: "2px solid rgba(255,255,255,.14)",
          }}
        >
          <span
            style={{
              width: 88,
              flex: "none",
              fontFamily: DISPLAY,
              fontWeight: 800,
              fontSize: r.rank > 999 ? size * 0.8 : size,
              color: r.rank <= 3 ? LIME : "#fff",
            }}
          >
            {r.rank}
          </span>
          <Face name={r.name} src={r.photo} size={h - 20} />
          <span
            style={{ ...oneLine, flex: 1, minWidth: 0, fontWeight: 600, fontSize: fit(r.name, size, 460), lineHeight: 1.3 }}
          >
            {r.name}
          </span>
          <span style={{ flex: "none", fontFamily: MONO, fontSize: size * 0.7, color: DIM }}>{r.note}</span>
          <span style={{ flex: "none", minWidth: 140, textAlign: "right", fontFamily: MONO, fontWeight: 700, fontSize: size }}>
            {r.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function Me({ card, story }: { card: Extract<ShareCard, { kind: "me" }>; story: boolean }) {
  const stats = [
    ["Points", String(card.points)],
    ["W-L-T", card.record],
    ...(card.partner ? [["Best partner", card.partner]] : []),
  ] as [string, string][];
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 28, fontFamily: DISPLAY, fontWeight: 800 }}>
        <span style={{ fontSize: story ? 380 : 280, lineHeight: 0.9, letterSpacing: "-0.04em", color: LIME }}>
          {`#${card.rank}`}
        </span>
        <span style={{ fontSize: 64 }}>{`of ${card.of}`}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 28, marginTop: 48 }}>
        <Face name={card.name} src={card.photo} size={120} />
        <span style={{ ...twoLines, minWidth: 0, fontFamily: DISPLAY, fontWeight: 700, fontSize: fit(card.name, 72, 1200), lineHeight: 1.1 }}>
          {card.name}
        </span>
      </div>
      <div style={{ display: "flex", gap: 48, marginTop: 48 }}>
        {stats.map(([label, value]) => (
          <div key={label} style={label === "Best partner" ? { minWidth: 0 } : { flex: "none" }}>
            <div style={{ fontSize: 28, color: DIM }}>{label}</div>
            <div style={{ ...oneLine, fontFamily: DISPLAY, fontWeight: 700, fontSize: fit(value, 52, 460), lineHeight: 1.3 }}>
              {value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Moves({ card, story }: { card: Extract<ShareCard, { kind: "moves" }>; story: boolean }) {
  const max = story ? 10 : 6;
  const side = (label: string, color: string, arrow: string, list: { name: string; to: string }[]) =>
    list.length > 0 && (
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontFamily: DISPLAY, fontWeight: 800, fontSize: 48, color }}>
          <svg width={44} height={44} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
            <path d={arrow} />
          </svg>
          {label}
        </div>
        {list.slice(0, max).map((m, i) => (
          <div key={i} style={{ marginTop: 18 }}>
            <div style={{ ...oneLine, fontWeight: 600, fontSize: fit(m.name, 40, 440), lineHeight: 1.25 }}>{m.name}</div>
            <div style={{ ...oneLine, fontSize: 26, color: DIM }}>{`to ${m.to}`}</div>
          </div>
        ))}
        {list.length > max && (
          <div style={{ marginTop: 18, fontSize: 28, color: DIM }}>{`+${list.length - max} more`}</div>
        )}
      </div>
    );
  return (
    <div style={{ display: "flex", gap: 48 }}>
      {side("Going up", LIME, "M12 20V4M5 11l7-7 7 7", card.up)}
      {side("Going down", "#ff9c94", "M12 4v16M5 13l7 7 7-7", card.down)}
    </div>
  );
}

/** Garis lapangan padel dari atas, ciri SICOPA. */
const CourtLines = () => (
  <svg
    viewBox="0 0 100 120"
    preserveAspectRatio="xMidYMid slice"
    fill="none"
    stroke="#fff"
    strokeOpacity={0.1}
    strokeWidth={0.5}
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
  >
    <path d="M4 4H96V116H4ZM4 25H96M4 95H96M50 25V95M0 60H100" />
  </svg>
);

export function ShareCardView({
  card,
  shape,
  look,
  from,
}: {
  card: ShareCard;
  shape: Shape;
  look: Look;
  /** Baris pertama yang tampil di ranking panjang. */
  from: number;
}) {
  const { w, h } = SIZE[shape];
  const story = shape === "story";
  const photo = typeof look === "object" ? look : null;
  const sticker = look === "none";
  let body: ReactNode;
  if (card.kind === "me") body = <Me card={card} story={story} />;
  else if (card.kind === "moves") body = <Moves card={card} story={story} />;
  else if (card.kind === "podium") body = <Podium rows={card.rows} />;
  else body = <Table rows={visibleRows(card, from)} story={story} />;
  return (
    <div
      style={{
        position: "relative",
        width: w,
        height: h,
        overflow: "hidden",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        // Story: atas dan bawah tertutup nama akun dan kolom balasan.
        padding: sticker ? 32 : story ? "220px 72px" : "56px 72px",
        background: look === "navy" ? NAVY : look === "court" ? COURT : undefined,
        color: "#fff",
        fontFamily: "Inter, sans-serif",
        textAlign: "left",
      }}
    >
      {photo && (
        <>
          <img
            data-share-bg
            src={photo.photo}
            alt=""
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
          />
          <div style={{ position: "absolute", inset: 0, background: NAVY, opacity: photo.darkness }} />
        </>
      )}
      {(look === "navy" || look === "court") && <CourtLines />}
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          gap: story ? 64 : 36,
          // Tanpa latar: panel sendiri supaya terbaca di atas foto apa pun.
          ...(sticker ? { background: "rgba(19,27,46,.88)", borderRadius: 48, padding: "44px 40px" } : {}),
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <img src="/apple-touch-icon.png" alt="" style={{ width: 52, height: 52, borderRadius: 13 }} />
            <span style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 36, letterSpacing: "-0.02em" }}>SICOPA</span>
          </div>
          <div
            style={{
              ...twoLines,
              marginTop: 20,
              fontFamily: DISPLAY,
              fontWeight: 800,
              fontSize: fit(card.title, story ? 84 : 68, 1500),
              lineHeight: 1.08,
            }}
          >
            {card.title}
          </div>
          {card.lines.length > 0 && (
            <div style={{ ...oneLine, marginTop: 8, fontSize: 30, lineHeight: 1.35, color: DIM }}>
              {card.lines.join("  ·  ")}
            </div>
          )}
        </div>
        {body}
      </div>
    </div>
  );
}
