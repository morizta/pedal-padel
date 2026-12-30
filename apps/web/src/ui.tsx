/** Komponen & helper UI kecil yang dipakai lintas layar. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Format } from "./session";

/** Error Supabase adalah objek biasa ber-`message`, bukan instance Error. */
export const errMsg = (e: unknown): string =>
  String((e as { message?: unknown } | null)?.message ?? e);

export function Stepper({
  value,
  min,
  max,
  step = 1,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Wajib bila ada lebih dari satu di layar yang sama. */
  label?: string;
  onChange: (v: number) => void;
}) {
  const btn =
    "grid h-11 w-11 place-items-center rounded-xl border border-outline-variant text-xl text-on-surface transition hover:bg-surface-container disabled:cursor-not-allowed disabled:text-outline disabled:hover:bg-transparent";
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - step))}
        disabled={value <= min}
        className={btn}
        aria-label={label ? `Less: ${label}` : "Decrease"}
      >
        −
      </button>
      <span className="min-w-8 text-center text-lg font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + step))}
        disabled={value >= max}
        className={btn}
        aria-label={label ? `More: ${label}` : "Increase"}
      >
        +
      </button>
    </span>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="sim-fade-in fixed inset-0 z-50 m-0! flex items-end justify-center bg-black/50 md:items-center md:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sim-sheet-in flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl md:rounded-3xl bg-surface-container-lowest text-on-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative shrink-0 border-b border-outline-variant/40 py-4 pl-5 pr-14">
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-xl text-on-surface-variant transition hover:bg-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
          <h3 className="font-display text-xl font-bold">{title}</h3>
          <p className="text-sm text-on-surface-variant">{subtitle}</p>
        </div>
        <div className="space-y-5 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div className="relative">
      <span aria-hidden className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[20px] text-outline">
        search
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        placeholder={label}
        className="min-h-12 w-full rounded-xl border border-outline bg-surface-container-lowest pl-10 pr-3 text-base outline-none placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/30"
      />
    </div>
  );
}

/* Status turunan sesi: scheduled = "live" dengan start_at masa depan (sesi lama). */
type SessionStatus = "planned" | "scheduled" | "live" | "finished" | "cancelled";

export function eventStatus(
  e: { status: string; startAt: number | null },
  now = Date.now()
): SessionStatus {
  if (e.status === "finished" || e.status === "planned" || e.status === "cancelled")
    return e.status;
  if (e.startAt && e.startAt > now) return "scheduled";
  return "live";
}

const STATUS_STYLE: Record<SessionStatus, { label: string; cls: string }> = {
  planned: { label: "Planned", cls: "bg-warning-container text-on-warning-container" },
  scheduled: { label: "Scheduled", cls: "bg-warning-container text-on-warning-container" },
  live: { label: "Live", cls: "bg-success-container text-on-success-container" },
  finished: {
    label: "Finished",
    cls: "bg-surface-container text-on-surface-variant",
  },
  cancelled: {
    label: "Cancelled",
    cls: "bg-surface-container text-on-surface-variant",
  },
};

export function StatusBadge({
  event,
  className = "",
}: {
  event: { status: string; startAt: number | null };
  className?: string;
}) {
  const status = eventStatus(event);
  const { label, cls } = STATUS_STYLE[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${cls} ${className}`}
    >
      {status === "live" && (
        <span aria-hidden className="sim-blink h-1.5 w-1.5 rounded-full bg-win-green" />
      )}
      {label}
    </span>
  );
}

export const FORMAT_LABEL: Record<Format, string> = {
  americano: "Americano",
  mexicano: "Mexicano",
  team_americano: "Team Americano",
  team_mexicano: "Team Mexicano",
  mix_americano: "Mix Americano",
  mixicano: "Mixicano",
};

/** Editor WYSIWYG ringan (contentEditable + execCommand) — ramah mobile. */
export function RichText({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== value)
      ref.current.innerHTML = value;
    // sekali saat mount saja
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cmd = (c: string) => {
    document.execCommand(c, false);
    ref.current?.focus();
    onChange(ref.current?.innerHTML ?? "");
  };
  const Btn = ({ c, icon }: { c: string; icon: string }) => (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => cmd(c)}
      className="grid h-11 w-11 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container-high"
    >
      <span className="material-symbols-outlined text-[18px]">{icon}</span>
    </button>
  );
  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30">
      <div className="flex gap-0.5 border-b border-outline-variant/50 bg-surface-container-low p-1">
        <Btn c="bold" icon="format_bold" />
        <Btn c="italic" icon="format_italic" />
        <Btn c="insertUnorderedList" icon="format_list_bulleted" />
        <Btn c="insertOrderedList" icon="format_list_numbered" />
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={() => onChange(ref.current?.innerHTML ?? "")}
        data-placeholder={placeholder}
        className="min-h-24 px-3 py-2 text-base outline-none [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
      />
    </div>
  );
}

/** Render catatan HTML (read-only) dengan sanitasi ringan: hanya tag format,
 * semua atribut dibuang (cegah XSS dari event-handler / javascript: / style). */
export function NotesHtml({ html }: { html: string }) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const ok = new Set([
    "B", "I", "EM", "STRONG", "U", "UL", "OL", "LI", "P", "BR", "DIV", "SPAN",
  ]);
  doc.body.querySelectorAll("*").forEach((el) => {
    if (!ok.has(el.tagName)) {
      el.replaceWith(...Array.from(el.childNodes)); // unwrap tag tak diizinkan
      return;
    }
    Array.from(el.attributes).forEach((a) => el.removeAttribute(a.name));
  });
  return (
    <div
      className="text-sm text-on-surface-variant [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
      dangerouslySetInnerHTML={{ __html: doc.body.innerHTML }}
    />
  );
}

/* Date+time picker custom (kalender ber-design-token; nol dependency). */
export function DateTimePicker({
  value,
  onChange,
}: {
  value: string; // "YYYY-MM-DDTHH:MM" | ""
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = value ? new Date(value) : null;
  const [view, setView] = useState(() => {
    const d = selected ?? new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

  const year = view.getFullYear();
  const month = view.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array<null>(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const pickDay = (day: number) => {
    const d = new Date(
      year,
      month,
      day,
      selected?.getHours() ?? 18,
      selected?.getMinutes() ?? 0
    );
    onChange(fmt(d));
  };
  const setTime = (h: number, m: number) => {
    const b = selected ?? new Date(year, month, 1);
    onChange(fmt(new Date(b.getFullYear(), b.getMonth(), b.getDate(), h, m)));
  };

  const isSel = (d: number) =>
    selected != null &&
    selected.getFullYear() === year &&
    selected.getMonth() === month &&
    selected.getDate() === d;

  const label = selected
    ? selected.toLocaleString("en-US", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Pick date & time";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="input flex items-center justify-between text-left"
      >
        <span className={selected ? "" : "text-on-surface-variant"}>{label}</span>
        <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
          calendar_month
        </span>
      </button>
      {open && (
        <div className="sim-fade-in absolute left-0 z-50 mt-2 w-full min-w-64 max-w-sm rounded-2xl border border-outline-variant bg-surface-container-lowest p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setView(new Date(year, month - 1, 1))}
              aria-label="Previous month"
              className="grid h-11 w-11 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_left</span>
            </button>
            <span className="text-sm font-semibold">
              {view.toLocaleString("en-US", { month: "long", year: "numeric" })}
            </span>
            <button
              type="button"
              onClick={() => setView(new Date(year, month + 1, 1))}
              aria-label="Next month"
              className="grid h-11 w-11 place-items-center rounded-lg text-on-surface-variant hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-[20px]">chevron_right</span>
            </button>
          </div>
          <div className="grid grid-cols-7 text-center font-label-caps text-xs text-on-surface-variant">
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) =>
              d === null ? (
                <span key={i} />
              ) : (
                <button
                  key={i}
                  type="button"
                  onClick={() => pickDay(d)}
                  className={`h-11 rounded-lg text-sm tabular-nums transition ${
                    isSel(d)
                      ? "bg-navy font-bold text-white"
                      : "hover:bg-surface-container"
                  }`}
                >
                  {d}
                </button>
              )
            )}
          </div>
          <div className="mt-3 flex items-center gap-2 border-t border-outline-variant/40 pt-3">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
              schedule
            </span>
            <input
              type="time"
              value={selected ? `${pad(selected.getHours())}:${pad(selected.getMinutes())}` : "18:00"}
              onChange={(e) => {
                const [hs, ms] = e.target.value.split(":");
                const h = Number(hs);
                const m = Number(ms ?? "0");
                if (!Number.isNaN(h)) setTime(h, Number.isNaN(m) ? 0 : m);
              }}
              className="input flex-1"
            />
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="min-h-11 rounded-xl bg-primary-fixed px-4 text-sm font-semibold text-on-primary-fixed hover:bg-primary-fixed-dim"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: [string, string][] }) {
  return (
    <dl className="mt-4 space-y-1 border-t border-outline-variant/30 pt-3 text-xs text-on-surface-variant">
      {items.map(([k, v]) => (
        <div key={k} className="flex gap-2">
          <dt className="w-12 shrink-0 font-semibold text-on-surface">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Card({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="font-display text-lg font-bold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-4">
      <label className="mb-1.5 block font-label-caps text-label-caps text-on-surface-variant">
        {label}
      </label>
      {children}
    </div>
  );
}

export function Toggle({
  value,
  onChange,
  onLabel,
  offLabel,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  onLabel: string;
  offLabel: string;
}) {
  return (
    <div className={`w-full ${segments}`}>
      {[
        { v: true, label: onLabel },
        { v: false, label: offLabel },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          onClick={() => onChange(o.v)}
          aria-pressed={value === o.v}
          className={segment(value === o.v)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const AVATAR_COLORS = [
  "bg-rose-200 text-rose-900",
  "bg-amber-200 text-amber-900",
  "bg-lime-200 text-lime-900",
  "bg-emerald-200 text-emerald-900",
  "bg-sky-200 text-sky-900",
  "bg-violet-200 text-violet-900",
  "bg-fuchsia-200 text-fuchsia-900",
];
export function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length]!;
}

/** Huruf dan angka saja; per karakter utuh supaya emoji tidak terbelah. */
export function initialsOf(name: string): string {
  const words = name
    .split(/\s+/)
    .map((w) => [...w.replace(/[^\p{L}\p{N}\p{M}]/gu, "")])
    .filter((w) => w.length);
  const s =
    words.length > 1
      ? words[0]![0]! + words[1]![0]!
      : words[0]?.slice(0, 2).join("") ?? [...name.trim()][0] ?? "?";
  return s.toUpperCase();
}

export function TeamAvatar({ name, src }: { name: string; src?: string | null }) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className="h-7 w-7 shrink-0 rounded-full object-cover"
      />
    );
  }
  return (
    <span
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${avatarColor(
        name
      )}`}
    >
      {initialsOf(name)}
    </span>
  );
}

export function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function StateText({
  loading,
  error,
  empty,
  emptyText,
  onRetry,
}: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  emptyText: string;
  onRetry?: () => void;
}) {
  if (loading) return <p role="status" className="animate-pulse text-sm text-on-surface-variant">Loading…</p>;
  if (error)
    return (
      <p role="alert" className="text-sm text-error">
        Couldn't load this: {error}{" "}
        {onRetry && (
          <button onClick={onRetry} className="min-h-11 font-semibold underline">
            Try again
          </button>
        )}
      </p>
    );
  if (empty) return <p className="text-sm text-on-surface-variant">{emptyText}</p>;
  return null;
}

/** Pilihan aktif. Lime disimpan untuk satu aksi utama per layar dan pemenang. */
export const picked = "border border-navy bg-navy text-white";
export const unpicked =
  "border border-outline-variant text-on-surface-variant hover:bg-surface-container-low";
export const segments =
  "flex rounded-xl bg-surface-container p-1 text-sm font-semibold";
export const segment = (on: boolean) =>
  `min-h-11 min-w-0 flex-1 rounded-lg px-1 transition ${
    on
      ? "bg-surface-container-lowest text-on-surface shadow-sm"
      : "text-on-surface-variant hover:text-on-surface"
  }`;

const btnBase =
  "min-h-11 rounded-xl px-4 text-sm font-semibold transition active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-40";
export const primaryBtn = `${btnBase} bg-primary-fixed text-on-primary-fixed hover:bg-primary-fixed-dim disabled:bg-surface-container-high disabled:text-outline disabled:opacity-100`;
export const outlineBtn = `${btnBase} border border-outline-variant text-on-surface hover:bg-surface-container-low`;

/** Salin atau bagikan link. Menyalin butuh ketukan tersendiri di iPhone. */
export function ShareLink({ url, label, text }: { url: string; label: string; text: string }) {
  const [note, setNote] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote("Link copied.");
    } catch {
      setNote("Couldn't copy. Select the link above and copy it yourself.");
    }
  }
  return (
    <div className="space-y-2">
      <input
        readOnly
        value={url}
        aria-label={label}
        onFocus={(e) => e.target.select()}
        className="input"
      />
      <div className="flex gap-2">
        <button onClick={() => void copy()} className={`${primaryBtn} flex-1`}>
          Copy link
        </button>
        {"share" in navigator && (
          <button
            onClick={() =>
              // Menutup lembar berbagi juga dilaporkan sebagai error: abaikan.
              void navigator.share({ text, url }).catch(() => {})
            }
            className={`${outlineBtn} flex-1`}
          >
            Share
          </button>
        )}
      </div>
      <p role="status" className="text-xs text-on-surface-variant">
        {note}
      </p>
    </div>
  );
}
