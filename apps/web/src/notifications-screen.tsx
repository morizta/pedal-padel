/** Lonceng di header dan halaman Notifications. */
import { useEffect, useState } from "react";
import { openSignIn, useAuth } from "./auth";
import { countUnread, myNotices, readNotices, type Notice } from "./db";
import { whenLabel } from "./home";
import { LoadError } from "./league-screen";
import { badge, noticeText, noticeView } from "./notices";
import type { View } from "./routes";
import { primaryBtn } from "./ui";
import { useAsync } from "./useAsync";

const POLL_MS = 60_000;

/** Tidak live: dihitung saat pindah halaman, saat aplikasi dibuka lagi, dan tiap menit. */
export function Bell({ uid, view, onOpen }: { uid: string; view: View; onOpen: () => void }) {
  const [unread, setUnread] = useState<{ uid: string; n: number }>();
  const here = view.t === "notifications";
  useEffect(() => {
    let stop = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      countUnread().then(
        (n) => !stop && setUnread({ uid, n }),
        () => {} // dicoba lagi berikutnya
      );
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [uid, view]);
  // Di halamannya sendiri semuanya sedang ditandai sudah dibaca.
  const n = !here && unread?.uid === uid ? unread.n : 0;
  useEffect(() => {
    // Angka di ikon Home Screen, bila HP-nya mendukung.
    if (here || unread) void navigator.setAppBadge?.(n).catch(() => {});
  }, [n, here, unread]);
  return (
    <button
      onClick={onOpen}
      aria-label={n ? `Notifications, ${n} unread` : "Notifications"}
      aria-current={here ? "page" : undefined}
      className={`relative grid h-11 w-11 place-items-center rounded-xl transition hover:bg-white/10 ${
        here ? "text-primary-fixed" : "text-white/90"
      }`}
    >
      <span aria-hidden className={`material-symbols-outlined text-[24px] ${here ? "fill" : ""}`}>
        notifications
      </span>
      {n > 0 && (
        <span
          aria-hidden
          className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary-fixed px-1 text-xs font-bold tabular-nums text-on-primary-fixed"
        >
          {badge(n)}
        </span>
      )}
    </button>
  );
}

export function NoticeList({
  notices,
  now,
  onNavigate,
}: {
  notices: Notice[];
  now: number;
  onNavigate: (v: View) => void;
}) {
  if (!notices.length)
    return (
      <div className="rounded-2xl bg-surface-container-lowest p-6 text-center shadow-sm">
        <p className="font-semibold">Nothing new yet.</p>
        <p className="mt-1 text-sm text-on-surface-variant">
          We'll tell you here when a session you joined changes, or when a club needs you.
        </p>
      </div>
    );
  return (
    <ul className="divide-y divide-surface-container overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm">
      {notices.map((n) => {
        const { title, note, icon } = noticeText(n, now);
        const to = noticeView(n);
        const body = (
          <>
            <span aria-hidden className="material-symbols-outlined mt-0.5 text-[22px] text-on-surface-variant">
              {icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block break-words ${n.read ? "" : "font-semibold"}`}>{title}</span>
              {note && <span className="block break-words text-sm text-on-surface-variant">{note}</span>}
              <span className="mt-0.5 block text-xs text-on-surface-variant">{whenLabel(n.at, now)}</span>
            </span>
            {!n.read && (
              <span className="mt-0.5 rounded-full bg-primary-fixed px-2 py-0.5 text-xs font-bold text-on-primary-fixed">
                New
              </span>
            )}
          </>
        );
        const row = "flex min-h-14 w-full items-start gap-3 px-4 py-3 text-left";
        return (
          <li key={n.id}>
            {to ? (
              <button
                onClick={() => onNavigate(to)}
                className={`${row} transition hover:bg-surface-container-low`}
              >
                {body}
              </button>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function NotificationsScreen({ onNavigate }: { onNavigate: (v: View) => void }) {
  const { user, loading: authLoading } = useAuth();
  const uid = user?.id ?? null;
  const q = useAsync(
    async () => ({ uid, list: uid ? await myNotices() : [] }),
    [uid]
  );
  // Tanda "New" tetap tampil sampai halaman ini ditinggalkan.
  useEffect(() => {
    const ids = q.data?.list.filter((n) => !n.read).map((n) => n.id);
    if (ids?.length) void readNotices(ids).catch(() => {}); // tetap belum dibaca; dicoba lagi nanti
  }, [q.data]);
  const list = q.data?.uid === uid ? q.data.list : undefined;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="font-display text-2xl font-bold">Notifications</h1>
      {!uid && !authLoading ? (
        <div className="space-y-4 rounded-2xl bg-surface-container-lowest p-6 text-center shadow-sm">
          <p>Sign in to see what changed in your sessions and clubs.</p>
          <button onClick={openSignIn} className={primaryBtn}>
            Sign in
          </button>
        </div>
      ) : q.error ? (
        <LoadError error={q.error} onRetry={q.reload} />
      ) : list && uid ? (
        <NoticeList notices={list} now={Date.now()} onNavigate={onNavigate} />
      ) : (
        <div role="status" aria-label="Loading" className="h-40 animate-pulse rounded-2xl bg-surface-container" />
      )}
    </div>
  );
}
