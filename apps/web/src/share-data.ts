/** Isi gambar berbagi, tanpa tampilannya. Satu kartu = satu jenis gambar. */
import type { ClubRank } from "./club-ranking";
import type { DbEvent, LeagueMove } from "./db";
import type { Ranked } from "./ranking";
import { podium, type myResult, type ResultRow } from "./session-result";
import { fmtDate } from "./ui";

export interface CardRow {
  key: string;
  rank: number;
  name: string;
  photo?: string;
  value: string;
  note: string;
}

export type ShareCard = { title: string; lines: string[] } & (
  | { kind: "podium" | "table"; rows: CardRow[] }
  | {
      kind: "me";
      name: string;
      photo?: string;
      rank: number;
      of: number;
      points: number;
      record: string;
      partner: string | null;
    }
  | {
      kind: "moves";
      up: { name: string; to: string }[];
      down: { name: string; to: string }[];
    }
);

const record = (r: { wins: number; losses: number; ties: number }) =>
  `${r.wins}-${r.losses}-${r.ties}`;

/** Yang tidak berlaku tidak ada: sesi berjalan hanya punya ranking sementara. */
export function sessionCards({
  event,
  club,
  rows,
  me,
  avatars,
}: {
  event: Pick<DbEvent, "name" | "status" | "place" | "startAt" | "createdAt">;
  club: string | null;
  rows: ResultRow[];
  me: ReturnType<typeof myResult>;
  /** Nama → foto profil. */
  avatars: Record<string, string>;
}): ShareCard[] {
  const played = rows.filter((r) => r.played > 0);
  if (!played.length) return [];
  const finished = event.status === "finished";
  const head = {
    title: event.name,
    lines: [
      finished ? null : "So far",
      club,
      event.place,
      fmtDate(event.startAt ?? event.createdAt),
    ].filter((x): x is string => !!x),
  };
  const toRow = (r: ResultRow): CardRow => ({
    key: r.key,
    rank: r.rank,
    name: r.name,
    photo: avatars[r.name],
    value: `${r.points} pts`,
    note: record(r),
  });
  const table: ShareCard = { ...head, kind: "table", rows: played.map(toRow) };
  const top = podium(rows);
  if (!finished || !top.length) return [table];
  const cards: ShareCard[] = [{ ...head, kind: "podium", rows: top.map(toRow) }, table];
  if (me)
    cards.push({
      ...head,
      kind: "me",
      name: me.row.name,
      photo: avatars[me.row.name],
      rank: me.row.rank,
      of: me.of,
      points: me.row.points,
      record: record(me.row),
      partner: me.partner,
    });
  return cards;
}

/** Ranking club atau satu divisinya; avatars: ID pemain → foto. */
export function clubCard(
  title: string,
  lines: string[],
  rows: readonly ClubRank[],
  avatars: Record<string, string>
): ShareCard {
  return {
    kind: "table",
    title,
    lines,
    rows: rows
      .filter((r) => r.played > 0)
      .map((r) => ({
        key: r.id,
        rank: r.rank,
        name: r.name,
        photo: avatars[r.id],
        value: `${r.points} pts`,
        note: record(r),
      })),
  };
}

export function globalCard(rows: readonly Ranked[], avatars: Record<string, string>): ShareCard {
  return {
    kind: "table",
    title: "Global ranking",
    lines: ["Rating", fmtDate(Date.now())],
    rows: rows.map((r) => ({
      key: r.id,
      rank: r.rank,
      name: r.name,
      photo: avatars[r.id],
      value: String(Math.round(r.rating)),
      note: record(r),
    })),
  };
}

export function movesCard(
  club: string,
  stage: number,
  moves: readonly LeagueMove[],
  /** ID → nama sekarang. */
  names: Record<string, string>
): ShareCard {
  const side = (d: LeagueMove["direction"]) =>
    moves
      .filter((m) => m.direction === d)
      .map((m) => ({ name: (m.playerId && names[m.playerId]) || m.playerName, to: m.toName }));
  return { kind: "moves", title: club, lines: [`Matchday ${stage}`], up: side("up"), down: side("down") };
}

export const shareText = (title: string, url: string) => `${title}\n${url}`;
