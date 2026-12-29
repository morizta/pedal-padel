/** Pemilih ranking: semua orang, atau salah satu club. Sama ringkasnya untuk 1 atau 100 club. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SearchBox } from "./ui";

type Club = { id: string; name: string };

/** Lebih dari ini, daftar club diberi kotak pencarian. */
export const SEARCH_OVER = 8;

export function findClubs<T extends { name: string }>(clubs: readonly T[], term: string): T[] {
  const t = term.trim().toLowerCase();
  return clubs.filter((c) => c.name.toLowerCase().includes(t));
}

export function ClubPicker({
  label,
  mine,
  other,
  current,
  onPick,
}: {
  /** Nama ranking yang sedang dibuka. */
  label: string;
  mine: Club[];
  /** Club dari link, yang bukan club saya. */
  other?: Club;
  current: string | undefined;
  onPick: (id: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-outline bg-surface-container-lowest px-4 py-2 text-left transition hover:bg-surface-container-low sm:max-w-sm"
      >
        <span className="min-w-0 break-words font-semibold">
          <span className="block text-sm font-normal text-on-surface-variant">Show ranking for</span>
          {label}
        </span>
        <span aria-hidden className="material-symbols-outlined text-on-surface-variant">expand_more</span>
      </button>
      {open && (
        <PickerSheet onClose={() => setOpen(false)}>
          {(close) => (
            <ClubList
              mine={mine}
              other={other}
              now={current}
              onPick={(id) => {
                close();
                onPick(id);
              }}
            />
          )}
        </PickerSheet>
      )}
    </>
  );
}

/** Selalu ditutup lewat `close()` bawaan, supaya fokus kembali ke tombolnya. */
function PickerSheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => ref.current?.close();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="picker-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && close()}
      className="sim-sheet-in mx-auto mb-0 mt-auto w-full max-w-xl overflow-hidden rounded-t-3xl bg-surface-container-lowest p-0 text-on-surface shadow-2xl backdrop:bg-black/50 md:mb-auto md:rounded-3xl"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 id="picker-title" className="font-display text-xl font-bold">Show ranking for</h2>
          <button
            onClick={close}
            aria-label="Close"
            className="-mr-2 grid h-11 w-11 place-items-center rounded-xl text-on-surface-variant hover:bg-surface-container-low"
          >
            <span aria-hidden className="material-symbols-outlined">close</span>
          </button>
        </div>
        {children(close)}
      </div>
    </dialog>
  );
}

export function ClubList({
  mine,
  other,
  now,
  onPick,
}: {
  mine: Club[];
  other?: Club;
  now: string | undefined;
  onPick: (id: string | undefined) => void;
}) {
  const [term, setTerm] = useState("");
  const search = mine.length > SEARCH_OVER;
  const found = findClubs(mine, term);
  const row = (id: string | undefined, name: string, note?: string) => (
    <li key={id ?? ""}>
      <button
        onClick={() => onPick(id)}
        aria-current={now === id ? "true" : undefined}
        className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
          now === id ? "bg-primary-container/25" : "hover:bg-surface-container-low"
        }`}
      >
        <span className="min-w-0">
          <span className="block break-words font-semibold">{name}</span>
          {note && <span className="block text-sm text-on-surface-variant">{note}</span>}
        </span>
        {now === id && (
          <span aria-hidden className="material-symbols-outlined shrink-0 text-primary">check</span>
        )}
      </button>
    </li>
  );
  return (
    <>
      {search && (
        <div className="px-5 pb-3">
          <SearchBox value={term} onChange={setTerm} label="Search your clubs" />
        </div>
      )}
      {/* Tinggi tetap saat ada pencarian: kotaknya tidak melompat ketika hasilnya menyusut. */}
      <div className={`overflow-y-auto overscroll-contain px-2 pb-8 ${search ? "h-[70dvh]" : ""}`}>
        {!term.trim() && (
          <ul>
            {row(undefined, "Everyone", "Global ranking, all players with an account")}
            {other && row(other.id, other.name)}
          </ul>
        )}
        {mine.length > 0 && (
          <>
            <h3 className="px-3 pb-1 pt-4 text-sm font-semibold text-on-surface-variant">My clubs</h3>
            <ul>{found.map((c) => row(c.id, c.name))}</ul>
          </>
        )}
        {search && !found.length && (
          <p role="status" className="px-3 text-on-surface-variant">{`No club called "${term.trim()}".`}</p>
        )}
      </div>
    </>
  );
}
