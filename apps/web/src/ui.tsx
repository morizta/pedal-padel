/** Komponen & helper UI kecil yang dipakai lintas layar. */

/** Error Supabase adalah objek biasa ber-`message`, bukan instance Error. */
export const errMsg = (e: unknown): string =>
  String((e as { message?: unknown } | null)?.message ?? e);

export function Stepper({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const btn =
    "grid h-10 w-10 place-items-center rounded-xl border border-outline-variant text-xl text-on-surface transition hover:bg-surface-container disabled:cursor-not-allowed disabled:text-outline disabled:hover:bg-transparent";
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        className={btn}
        aria-label="Decrease"
      >
        −
      </button>
      <span className="w-8 text-center text-lg font-bold tabular-nums">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className={btn}
        aria-label="Increase"
      >
        +
      </button>
    </span>
  );
}
