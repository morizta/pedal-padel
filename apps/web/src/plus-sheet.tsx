/** Lembar tombol +: main sekarang atau rencanakan dulu. */
import { useEffect, useRef } from "react";
import type { View } from "./routes";

const OPTIONS: { icon: string; title: string; note: string; t: "create" | "plan" }[] = [
  {
    icon: "sports_tennis",
    title: "Play now",
    note: "Everyone is here",
    t: "create",
  },
  {
    icon: "event",
    title: "Plan a session",
    note: "Pick a day and share a link",
    t: "plan",
  },
];

/** `<dialog>` bawaan: fokus terkurung di dalamnya dan Escape menutup. */
export function PlusSheet({
  leagueId = null,
  onPick,
  onClose,
}: {
  /** Dibuka dari halaman club: sesinya milik club itu. */
  leagueId?: string | null;
  onPick: (v: View) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="plus-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="sim-sheet-in mx-auto mb-0 mt-auto w-full max-w-xl rounded-t-3xl bg-surface-container-lowest p-0 text-on-surface shadow-2xl backdrop:bg-black/50 md:mb-auto md:rounded-3xl"
    >
      <div className="space-y-2 p-5 pb-8">
        <div className="flex items-center justify-between gap-3">
          <h2 id="plus-title" className="font-display text-xl font-bold">New session</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 grid h-11 w-11 place-items-center rounded-xl text-on-surface-variant hover:bg-surface-container-low"
          >
            <span aria-hidden className="material-symbols-outlined">close</span>
          </button>
        </div>
        {OPTIONS.map((o) => (
          <button
            key={o.title}
            onClick={() => onPick({ t: o.t, leagueId })}
            className="flex min-h-18 w-full items-center gap-4 rounded-2xl bg-surface-container-low p-4 text-left transition hover:bg-surface-container active:scale-[.99]"
          >
            <span
              aria-hidden
              className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary-fixed text-on-primary-fixed"
            >
              <span className="material-symbols-outlined">{o.icon}</span>
            </span>
            <span>
              <span className="block font-display text-lg font-bold">{o.title}</span>
              <span className="block text-sm text-on-surface-variant">{o.note}</span>
            </span>
          </button>
        ))}
      </div>
    </dialog>
  );
}
