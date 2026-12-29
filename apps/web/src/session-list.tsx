import { confirmDialog } from "./dialog";
import type { DbEvent } from "./db";
import { fmtDate, FORMAT_LABEL, StatusBadge } from "./ui";

export function EventList({
  events,
  onOpen,
  onDelete,
  meId,
  canManage = false,
}: {
  events: DbEvent[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  /** id user saat ini — tombol hapus untuk pemilik turnamen. */
  meId?: string | null;
  /** admin/owner liga — boleh hapus semua turnamen di liga ini. */
  canManage?: boolean;
}) {
  if (events.length === 0)
    return (
      <p className="text-sm text-on-surface-variant">No tournaments yet.</p>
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
                {e.description && (
                  <span className="block truncate text-xs text-on-surface-variant">
                    {e.description}
                  </span>
                )}
                <span className="text-xs text-on-surface-variant">
                  {FORMAT_LABEL[e.format]} · {e.players.length} players ·{" "}
                  {e.startAt ? `🗓 ${fmtDate(e.startAt)}` : fmtDate(e.createdAt)}
                </span>
              </span>
              <StatusBadge event={e} />
            </button>
            {!e.locked && (canManage || (meId && e.ownerId === meId)) && (
              <button
                onClick={async () => {
                  if (
                    await confirmDialog(`Delete tournament "${e.name}"?`, {
                      title: "Delete tournament",
                      confirmText: "Delete",
                      tone: "danger",
                    })
                  )
                    onDelete(e.id);
                }}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-outline hover:bg-error-container hover:text-error"
                aria-label="Delete"
                title="Delete"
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
