/** Pencarian pemain untuk sesi di luar liga. */
import { useEffect, useState } from "react";
import { searchUsers } from "./db";

interface PickResult {
  id: string;
  name: string;
  isGuest: boolean;
  isAccount: boolean;
  username?: string | null;
  avatarUrl?: string | null;
}

/**
 * Satu kotak search untuk menambah pemain:
 *  - query kosong → tampilkan pemain terdaftar (quick pick)
 *  - ≥ 3 huruf → gabungkan pemain terdaftar + USER akun yang cocok
 *  - bila tak ada yang sama persis → tombol "tambah sebagai tamu"
 */
export function PlayerPicker({
  registered,
  selectedIds,
  onToggle,
  onAddGuest,
}: {
  registered: { id: string; name: string; isGuest: boolean }[];
  selectedIds: string[];
  onToggle: (p: { id: string; name: string; isGuest: boolean }) => void;
  /** false = belum ditambahkan; ketikan dipertahankan. */
  onAddGuest: (name: string) => Promise<boolean>;
}) {
  const [q, setQ] = useState("");
  const [accounts, setAccounts] = useState<PickResult[]>([]);
  const [loading, setLoading] = useState(false);

  const term = q.trim();
  const enoughChars = term.length >= 3;

  // Cari user akun saat ≥3 huruf (debounce).
  useEffect(() => {
    if (!enoughChars) {
      setAccounts([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const found = await searchUsers(term);
        setAccounts(
          found.map((p) => ({
            id: p.id,
            name: p.name,
            isGuest: false,
            isAccount: true,
            username: p.username,
            avatarUrl: p.avatarUrl,
          }))
        );
      } catch {
        setAccounts([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [term, enoughChars]);

  // Hanya tampil saat mengetik: cocokkan nama terdaftar (+ hasil akun),
  // lalu buang yang sudah ditambahkan ("sisanya" yang bisa di-add).
  const lower = term.toLowerCase();
  const open = term.length >= 3;
  const localMatches: PickResult[] = open
    ? registered
        .filter((p) => p.name.toLowerCase().includes(lower))
        .map((p) => ({
          id: p.id,
          name: p.name,
          isGuest: p.isGuest,
          isAccount: !p.isGuest,
        }))
    : [];
  const merged: PickResult[] = [];
  const seen = new Set<string>();
  for (const p of [...localMatches, ...accounts]) {
    if (!seen.has(p.id) && !selectedIds.includes(p.id)) {
      seen.add(p.id);
      merged.push(p);
    }
  }
  const exactExists = registered.some((p) => p.name.toLowerCase() === lower);

  return (
    <div className="relative">
      <div className="relative">
        <span aria-hidden className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[20px] text-outline">
          search
        </span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name / @username, or add…"
          className="input w-full pl-9 pr-9"
        />
        {q && (
          <button
            onClick={() => setQ("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        )}
      </div>

      {/* Hint sebelum cukup huruf. */}
      {term.length > 0 && term.length < 3 && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-400 shadow-lg">
          Type at least 3 characters…
        </div>
      )}

      {/* Dropdown hasil — mulai 3 huruf. */}
      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between px-3 pt-2 text-[11px] text-slate-400">
            <span>Search results</span>
            {loading ? <span>searching…</span> : <span>{merged.length}</span>}
          </div>

          {merged.length > 0 && (
            <ul className="max-h-64 space-y-0.5 overflow-y-auto p-1">
              {merged.map((p) => (
                <li key={p.id}>
                  <button
                    onClick={() => {
                      onToggle({ id: p.id, name: p.name, isGuest: p.isGuest });
                      setQ("");
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-lime-50"
                  >
                    {p.avatarUrl ? (
                      <img
                        src={p.avatarUrl}
                        alt=""
                        className="h-8 w-8 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold ${
                          p.isAccount
                            ? "bg-sky-100 text-sky-700"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {p.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-slate-800">
                          {p.name}
                        </span>
                        <span
                          className={`rounded px-1 text-[10px] font-semibold uppercase ${
                            p.isAccount
                              ? "bg-sky-100 text-sky-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {p.isAccount ? "account" : "guest"}
                        </span>
                      </span>
                      {p.isAccount && p.username && (
                        <span className="block truncate text-xs text-slate-400">
                          @{p.username}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-lg text-slate-300">+</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Tambah tamu bila nama belum terdaftar persis. */}
          {!exactExists && (
            <button
              onClick={async () => {
                if (await onAddGuest(term)) setQ("");
              }}
              className="flex w-full items-center gap-2 border-t border-outline-variant/30 px-3 py-2 text-sm font-medium text-elo-bronze hover:bg-elo-gold/10"
            >
              <span className="grid h-6 w-6 place-items-center rounded-full bg-amber-200 text-amber-800">
                +
              </span>
              Add “{term}” as a guest
            </button>
          )}

          {merged.length === 0 && exactExists && (
            <p className="px-3 py-3 text-center text-xs text-slate-400">
              Already added.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
