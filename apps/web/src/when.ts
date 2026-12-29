/** Tanggal dalam kalimat. Tanpa React: dipakai juga oleh service worker. */
const DAY = 24 * 3600_000;

/** Selisih tanggal lokal, bukan selisih 24 jam. */
function daysAway(t: number, now: number): number {
  const day = (x: number) => new Date(x).setHours(0, 0, 0, 0);
  return Math.round((day(t) - day(now)) / DAY);
}

export function dayName(t: number, now: number): string {
  const d = daysAway(t, now);
  if (d === 0) return "today";
  if (d === 1) return "tomorrow";
  return new Date(t).toLocaleDateString(
    "en-GB",
    d > 1 && d < 7 ? { weekday: "long" } : { day: "numeric", month: "short" }
  );
}

/** "Tomorrow, 19:00" */
export function whenLabel(t: number, now: number): string {
  const d = dayName(t, now);
  const time = new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return `${d[0]!.toUpperCase()}${d.slice(1)}, ${time}`;
}
