/** Berapa lama main: penuh, jumlah ronde, atau waktu sewa, beserta hasilnya. */
import type { ReactNode } from "react";
import { Chip } from "./match-fields";
import { lengthText, MAX_ROUNDS, targetOf, type Length } from "./round-length";
import { isScheduledFormat, type RoundContext } from "./session";
import { Field, Stepper } from "./ui";

export function LengthField({
  ctx,
  value,
  onChange,
}: {
  /** null = pemainnya belum cocok dengan format, jadi hasilnya belum bisa dihitung. */
  ctx: Omit<RoundContext, "subs"> | null;
  value: Length;
  onChange: (v: Length) => void;
}) {
  const text = ctx && lengthText(ctx, targetOf(value));
  const choices = [
    ["full", !ctx || isScheduledFormat(ctx.format) ? "Full" : "No limit"],
    ["rounds", "Rounds"],
    ["time", "Time"],
  ] as const;
  return (
    <Field label="How long to play">
      <div role="group" aria-label="How long to play" className="flex flex-wrap gap-1.5">
        {choices.map(([by, label]) => (
          <Chip key={by} active={value.by === by} label={label} onClick={() => onChange({ ...value, by })} />
        ))}
      </div>
      {value.by === "rounds" && (
        <Row label="Rounds">
          <Stepper
            label="rounds"
            value={value.rounds}
            min={1}
            max={MAX_ROUNDS}
            onChange={(rounds) => onChange({ ...value, rounds })}
          />
        </Row>
      )}
      {value.by === "time" && (
        <>
          <Row label="Minutes you have">
            <Stepper
              label="minutes you have"
              value={value.minutes}
              min={30}
              max={480}
              step={15}
              onChange={(minutes) => onChange({ ...value, minutes })}
            />
          </Row>
          <Row label="Minutes per round">
            <Stepper
              label="minutes per round"
              value={value.perRound}
              min={5}
              max={60}
              onChange={(perRound) => onChange({ ...value, perRound })}
            />
          </Row>
        </>
      )}
      {text && (
        <div aria-live="polite" className="mt-3 rounded-xl bg-surface-container-low px-3 py-2.5">
          <p className="font-display text-lg font-bold">{text.title}</p>
          <p className="text-sm text-on-surface-variant">{text.note}</p>
        </div>
      )}
    </Field>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-semibold">{label}</span>
      {children}
    </div>
  );
}
