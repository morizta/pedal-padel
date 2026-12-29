import { useState, type ReactNode } from "react";
import { deleteEvent, type DbEvent } from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import { Card, errMsg, fmtDate, FORMAT_LABEL, outlineBtn, StatusBadge } from "./ui";

function EventList({
  events,
  onOpen,
  onDelete,
  meId,
  canManage = false,
  label,
}: {
  events: DbEvent[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  /** id user saat ini — tombol hapus untuk pemilik turnamen. */
  meId?: string | null;
  /** admin/owner liga — boleh hapus semua turnamen di liga ini. */
  canManage?: boolean;
  /** Jenis sesi, mis. "Matchday 2 · Liga 1"; kosong = tidak ditampilkan. */
  label?: (e: DbEvent) => string;
}) {
  if (events.length === 0)
    return (
      <p className="text-sm text-on-surface-variant">No sessions yet.</p>
    );
  return (
    <ul className="space-y-2">
      {events.map((e) => {
        return (
          <li
            key={e.id}
            className="group flex items-center gap-2 rounded-xl border border-outline-variant/50 p-2.5 transition hover:border-primary-fixed-dim hover:bg-surface-container-low"
          >
            {e.photoUrl ? (
              <img
                src={e.photoUrl}
                alt=""
                className="h-10 w-10 shrink-0 rounded-lg object-cover"
              />
            ) : (
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-surface-container">
                <span className="material-symbols-outlined text-[20px] text-on-surface-variant">
                  {e.visibility === "private" ? "lock" : "sports_tennis"}
                </span>
              </span>
            )}
            <button
              onClick={() => onOpen(e.id)}
              className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">{e.name}</span>
                {label?.(e) && (
                  <span className="block truncate text-xs font-semibold text-on-surface-variant">
                    {label(e)}
                  </span>
                )}
                {e.description && (
                  <span className="block truncate text-xs text-on-surface-variant">
                    {e.description}
                  </span>
                )}
                <span className="text-xs text-on-surface-variant">
                  {FORMAT_LABEL[e.format]} · {e.players.length} players ·{" "}
                  {fmtDate(e.startAt ?? e.createdAt)}
                </span>
              </span>
              <StatusBadge event={e} />
            </button>
            {!e.locked && (canManage || (meId && e.ownerId === meId)) && (
              <button
                onClick={async () => {
                  if (
                    await confirmDialog(`Delete session "${e.name}"? Its scores are deleted too.`, {
                      title: "Delete session",
                      confirmText: "Delete",
                      tone: "danger",
                    })
                  )
                    onDelete(e.id);
                }}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-outline hover:bg-error-container hover:text-error"
                aria-label={`Delete ${e.name}`}
              >
                <span className="material-symbols-outlined text-[18px]">
                  delete
                </span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const PREVIEW = 6;

/** Kartu daftar sesi, terbaru dulu. */
export function SessionsCard({
  title = "Sessions",
  events,
  filters,
  onOpen,
  onChanged,
  ...list
}: {
  title?: string;
  events: DbEvent[];
  filters?: ReactNode;
  onOpen: (id: string) => void;
  onChanged: () => void;
  meId: string | null;
  canManage: boolean;
  label?: (e: DbEvent) => string;
}) {
  const [all, setAll] = useState(false);
  const sorted = [...events].sort(
    (a, b) => (b.startAt ?? b.createdAt) - (a.startAt ?? a.createdAt)
  );
  return (
    <Card title={events.length ? `${title} (${events.length})` : title}>
      <div className="space-y-3">
        {filters}
        <EventList
          {...list}
          events={all ? sorted : sorted.slice(0, PREVIEW)}
          onOpen={onOpen}
          onDelete={async (id) => {
            try {
              await deleteEvent(id);
            } catch (e) {
              void alertDialog("Couldn't delete the session: " + errMsg(e), {
                title: "Failed",
                tone: "danger",
              });
            }
            onChanged();
          }}
        />
        {sorted.length > PREVIEW && (
          <button onClick={() => setAll(!all)} className={`${outlineBtn} w-full`}>
            {all ? "Show less" : `Show all ${sorted.length}`}
          </button>
        )}
      </div>
    </Card>
  );
}
