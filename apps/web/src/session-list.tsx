import { useState, type ReactNode } from "react";
import { deleteEvent, type DbEvent } from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import { whenLabel } from "./home";
import { openPlans, spotsLabel } from "./plan";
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
    <ul className="divide-y divide-outline-variant/30">
      {events.map((e) => {
        return (
          <li
            key={e.id}
            className="flex items-center gap-2 py-3"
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
              className="min-h-11 min-w-0 flex-1 rounded-lg text-left transition hover:bg-surface-container-low"
            >
                <span className="block break-words font-semibold">{e.name}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-on-surface-variant">
                  <StatusBadge event={e} />
                  {label?.(e)}
                </span>
                {e.description && (
                  <span className="block truncate text-xs text-on-surface-variant">
                    {e.description}
                  </span>
                )}
                <span className="text-xs text-on-surface-variant">
                  {e.status === "planned"
                    ? `${whenLabel(e.startAt!, Date.now())} · ${spotsLabel(e)}`
                    : `${FORMAT_LABEL[e.format]} · ${e.players.length - e.inactiveIds.length} players · ${fmtDate(e.startAt ?? e.createdAt)}`}
                </span>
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

/** Kartu daftar sesi: rencana terdekat dulu, lalu yang terbaru. */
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
  const soon = openPlans(events, Date.now());
  const sorted = [
    ...soon,
    ...events
      .filter((e) => !soon.includes(e))
      .sort((a, b) => (b.startAt ?? b.createdAt) - (a.startAt ?? a.createdAt)),
  ];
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
