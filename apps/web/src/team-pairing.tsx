/** Susunan pasangan untuk format tim: otomatis atau manual. */
import { useState } from "react";
import { TeamAvatar } from "./ui";

type ManualPlayer = { id: string; name: string };

// ── Util pasangan tim ──────────────────────────────────────────────────
export function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Pasangkan berurutan jadi tim berisi 2 (sisa ganjil diabaikan). */
export function chunkPairs<T>(arr: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i + 1 < arr.length; i += 2) out.push([arr[i]!, arr[i + 1]!]);
  return out;
}

/** Kerangka kartu tim — header "Tim N" + isi (2 baris kursi). */
function TeamCard({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-2.5 shadow-sm">
      <div className="mb-1.5 font-label-caps text-label-caps text-primary">
        Team {index + 1}
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

const TEAM_GRID = "grid grid-cols-1 gap-2 sm:grid-cols-2";
const EMPTY_HINT =
  "rounded-lg bg-surface-container-low px-3 py-4 text-center text-xs text-on-surface-variant";

/**
 * Pratinjau pasangan otomatis (read-only) — kartu tim grid + tombol acak ulang.
 * Tim yang tampil di sini persis yang dipakai saat sesi dibuat.
 */
export function AutoTeamPreview({
  teams,
  leftover,
  onReshuffle,
}: {
  teams: ManualPlayer[][];
  leftover: ManualPlayer[];
  onReshuffle: () => void;
}) {
  const hasLeftover = leftover.length > 0;
  return (
    <div className="space-y-2">
      {teams.length === 0 && !hasLeftover ? (
        <p className={EMPTY_HINT}>Select at least 4 players to form teams.</p>
      ) : (
        <div className={TEAM_GRID}>
          {teams.map((t, i) => (
            <TeamCard key={i} index={i}>
              {t.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-lg bg-surface-container-low px-2 py-1.5 text-sm"
                >
                  <TeamAvatar name={p.name} />
                  <span className="truncate">{p.name}</span>
                </div>
              ))}
            </TeamCard>
          ))}

          {/* Kartu untuk pemain sisa (jumlah ganjil) — kursi kedua menunggu. */}
          {hasLeftover && (
            <TeamCard index={teams.length}>
              {leftover.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 rounded-lg bg-surface-container-low px-2 py-1.5 text-sm"
                >
                  <TeamAvatar name={p.name} />
                  <span className="truncate">{p.name}</span>
                </div>
              ))}
              <div className="rounded-lg border border-dashed border-on-warning-container/40 bg-warning-container px-2 py-1.5 text-center text-xs text-on-warning-container">
                waiting for partner
              </div>
            </TeamCard>
          )}
        </div>
      )}
      <div className="flex items-center justify-between pt-1">
        <p className="text-xs text-on-surface-variant">
          {hasLeftover
            ? `${leftover.length} players not yet on a team (an even count is needed).`
            : "Pairs are formed automatically."}
        </p>
        {(teams.length > 0 || hasLeftover) && (
          <button
            onClick={onReshuffle}
            className="shrink-0 text-xs font-medium text-primary hover:underline"
          >
            ↻ Reshuffle
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Susun tim manual (format tim): kartu Tim grid dengan 2 kursi. Ketuk kursi
 * untuk membuka daftar pemain (dropdown di tempat) lalu pilih — bisa isi kursi
 * mana saja, urutan bebas. Ketuk × untuk mengosongkan.
 * Controlled — sumber kebenaran ada di `teams` (mentah, boleh separuh terisi).
 */
export function ManualTeamEditor({
  players,
  teams,
  onChange,
}: {
  players: ManualPlayer[];
  teams: ManualPlayer[][];
  onChange: (teams: ManualPlayer[][]) => void;
}) {
  const [open, setOpen] = useState<{ team: number; seat: number } | null>(null);

  const inSel = (p: ManualPlayer) => players.some((s) => s.id === p.id);
  const teamCount = Math.floor(players.length / 2);

  // Normalisasi tanpa mengubah urutan: buang pemain yang tak lagi dipilih,
  // cap 2/tim, ambil sebanyak teamCount, lalu pad dengan kursi kosong.
  const slots: ManualPlayer[][] = teams
    .slice(0, teamCount)
    .map((t) => t.filter(inSel).slice(0, 2));
  while (slots.length < teamCount) slots.push([]);

  const assigned = new Set(slots.flatMap((t) => t.map((p) => p.id)));
  const pool = players.filter((p) => !assigned.has(p.id));
  const allPaired = pool.length === 0;

  // Isi/ganti/kosongkan satu kursi (compact agar tak ada celah di tengah).
  function setSeat(teamIdx: number, seatIdx: number, p: ManualPlayer | null) {
    const next = slots.map((t) => [...t]);
    if (p === null) next[teamIdx]!.splice(seatIdx, 1);
    else next[teamIdx]![seatIdx] = p;
    next[teamIdx] = next[teamIdx]!.filter(Boolean);
    onChange(next);
  }

  function autoFill() {
    const next = slots.map((t) => [...t]);
    const rest = [...pool];
    for (const t of next) while (t.length < 2 && rest.length) t.push(rest.shift()!);
    setOpen(null);
    onChange(next);
  }

  return (
    <div className="space-y-2">
      {teamCount === 0 ? (
        <p className={EMPTY_HINT}>Select at least 4 players to form teams.</p>
      ) : (
        <div className={TEAM_GRID}>
          {slots.map((team, i) => (
            <TeamCard key={i} index={i}>
              {[0, 1].map((seat) => {
                const p = team[seat];
                const isOpen = open?.team === i && open?.seat === seat;
                return (
                  <div key={seat} className="relative">
                    {p ? (
                      <div
                        className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                          isOpen ? "bg-primary-container/40 ring-1 ring-primary" : "bg-primary-container/25"
                        }`}
                      >
                        <TeamAvatar name={p.name} />
                        <button
                          onClick={() =>
                            setOpen(isOpen ? null : { team: i, seat })
                          }
                          className="flex-1 truncate text-left"
                        >
                          {p.name}
                        </button>
                        <button
                          onClick={() => setSeat(i, seat, null)}
                          className="text-on-surface-variant hover:text-on-surface"
                          aria-label="Clear seat"
                        >
                          ×
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setOpen(isOpen ? null : { team: i, seat })}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border border-dashed px-2 py-1.5 text-sm ${
                          isOpen
                            ? "border-primary bg-primary-container/25 text-primary"
                            : "border-outline-variant text-on-surface-variant hover:border-outline"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-dashed border-current text-current">
                            +
                          </span>
                          Pick player
                        </span>
                        <span aria-hidden>▾</span>
                      </button>
                    )}

                    {isOpen && (
                      <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-auto rounded-lg border border-outline-variant bg-surface-container-lowest p-1 shadow-lg">
                        {pool.length === 0 ? (
                          <p className="px-2 py-1.5 text-xs text-on-surface-variant">
                            No players left.
                          </p>
                        ) : (
                          pool.map((op) => (
                            <button
                              key={op.id}
                              onClick={() => {
                                setSeat(i, seat, op);
                                setOpen(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-primary-container/40"
                            >
                              <TeamAvatar name={op.name} />
                              <span className="truncate">{op.name}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </TeamCard>
          ))}
        </div>
      )}

      {/* Backdrop transparan: ketuk di luar untuk menutup dropdown. */}
      {open && (
        <button
          aria-hidden
          tabIndex={-1}
          onClick={() => setOpen(null)}
          className="fixed inset-0 z-10 cursor-default"
        />
      )}

      <div className="flex items-center justify-between pt-1">
        <p
          className={`text-xs ${
            allPaired ? "text-win-green" : "text-on-surface-variant"
          }`}
        >
          {allPaired
            ? "All players are on a team."
            : `${pool.length} players not yet on a team.`}
        </p>
        {pool.length >= 1 && (
          <button
            onClick={autoFill}
            className="shrink-0 text-xs font-medium text-primary hover:underline"
          >
            Auto-fill the rest
          </button>
        )}
      </div>
    </div>
  );
}
