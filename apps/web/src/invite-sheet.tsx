/** Undangan club: satu link. Untuk club Private, kodenya hanya bisa dimuat admin. */
import { useState } from "react";
import { inviteUrl } from "./club-action";
import { clubCode, resetClubCode, type League } from "./db";
import { alertDialog, confirmDialog } from "./dialog";
import { LoadError } from "./league-screen";
import { errMsg, Modal, outlineBtn, ShareLink } from "./ui";
import { useAsync } from "./useAsync";

export function InviteSheet({ league, onClose }: { league: League; onClose: () => void }) {
  const isPrivate = league.visibility === "private";
  const codeQ = useAsync(() => (isPrivate ? clubCode(league.id) : Promise.resolve(null)), [league.id]);
  const [busy, setBusy] = useState(false);
  const url = inviteUrl(league, codeQ.data ?? null);

  async function reset() {
    const ok = await confirmDialog("The old link and code stop working right away. People already in the club stay.", {
      title: "Make a new invite link?",
      confirmText: "Reset link",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await resetClubCode(league.id);
      codeQ.reload();
    } catch (e) {
      void alertDialog("Couldn't reset the link: " + errMsg(e), { title: "Not reset", tone: "danger" });
    }
    setBusy(false);
  }

  return (
    <Modal
      title={`Invite to ${league.name}`}
      subtitle={isPrivate ? "Anyone with this link can join right away." : "People ask to join, and an admin lets them in."}
      onClose={onClose}
    >
      {codeQ.error ? (
        <LoadError error={codeQ.error} onRetry={codeQ.reload} />
      ) : url ? (
        // key: pesan "Link copied" milik link lama tidak terbawa
        <ShareLink key={url} url={url} label="Invite link" text={`Join ${league.name} on SICOPA`} />
      ) : (
        <p role="status" className="text-sm text-on-surface-variant">
          {codeQ.loading ? "Loading…" : "This club has no invite link. Reload the page and try again."}
        </p>
      )}
      {isPrivate && codeQ.data && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/30 pt-4">
          <p className="text-sm">
            Or type this code in Clubs:{" "}
            <strong className="whitespace-nowrap font-data-mono text-base tracking-wider">{codeQ.data}</strong>
          </p>
          <button disabled={busy || codeQ.loading} onClick={() => void reset()} className={outlineBtn}>
            {busy ? "Resetting…" : "Reset link"}
          </button>
        </div>
      )}
    </Modal>
  );
}
