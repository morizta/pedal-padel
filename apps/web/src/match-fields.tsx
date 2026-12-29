/** Isian aturan pertandingan, dipakai saat memulai sesi dan di League settings. */
import type { ReactNode } from "react";
import type { MatchRules } from "./match-rules";
import type { Format, ScoringConfig } from "./session";
import type { RankMode, SortBy } from "./session-result";
import { Field, FORMAT_LABEL, Toggle } from "./ui";

const FORMATS: { id: Format; name: string; desc: string }[] = [
  {
    id: "americano",
    name: "Americano",
    desc: "Individual. Play with & against everyone.",
  },
  {
    id: "mexicano",
    name: "Mexicano",
    desc: "Individual. Balanced matchups each round.",
  },
  {
    id: "team_americano",
    name: "Team Americano",
    desc: "Fixed pairs. Play against all teams.",
  },
  {
    id: "team_mexicano",
    name: "Team Mexicano",
    desc: "Fixed pairs. Balanced matchups each round.",
  },
  {
    id: "mix_americano",
    name: "Mix Americano",
    desc: "Mixed teams (♂+♀). Play with & against everyone.",
  },
  {
    id: "mixicano",
    name: "Mixicano",
    desc: "Mixed teams (♂+♀). Balanced matchups each round.",
  },
];

const POINT_OPTIONS = [16, 21, 24, 32, 0]; // 0 = Undefined / bebas
const NORMAL_TARGETS = [3, 4, 5, 6, 7];

function SortToggle({
  value,
  onChange,
}: {
  value: SortBy;
  onChange: (v: SortBy) => void;
}) {
  return (
    <div className="flex w-full overflow-hidden rounded-xl border border-outline-variant text-sm font-semibold">
      {(["points", "wins"] as const).map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={`min-h-11 flex-1 px-3 transition ${
            value === k
              ? "bg-primary-fixed text-on-primary-fixed"
              : "text-on-surface-variant hover:bg-surface-container-low"
          }`}
        >
          {k === "points" ? "Points" : "Wins"}
        </button>
      ))}
    </div>
  );
}

function RankModeSelect({
  value,
  onChange,
}: {
  value: RankMode;
  onChange: (v: RankMode) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as RankMode)}
      title="Tie-break rule"
      className="min-h-11 w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5 text-sm font-semibold text-on-surface outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30"
    >
      <option value="unique">No ties · 1,2,3</option>
      <option value="allow">Allow ties · 1,2,2,3</option>
      <option value="skip">Skip ties · 1,2,2,4</option>
    </select>
  );
}

export function Chip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 min-w-11 rounded-full px-4 text-sm font-semibold transition ${
        active
          ? "bg-primary-fixed text-on-primary-fixed"
          : "border border-outline-variant text-on-surface-variant hover:bg-surface-container"
      }`}
    >
      {label}
    </button>
  );
}

export function FormatPicker({
  value,
  onChange,
}: {
  value: Format;
  onChange: (f: Format) => void;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {FORMATS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onChange(f.id)}
            aria-pressed={f.id === value}
            className={`min-h-11 rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${
              f.id === value
                ? "bg-primary-fixed text-on-primary-fixed"
                : "border border-outline-variant hover:bg-surface-container-low"
            }`}
          >
            {f.name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-on-surface-variant">
        {FORMATS.find((f) => f.id === value)!.desc}
      </p>
    </>
  );
}

export function ScoringFields({
  value,
  onChange,
}: {
  value: ScoringConfig;
  onChange: (s: ScoringConfig) => void;
}) {
  return (
    <div className="space-y-2">
      <Toggle
        value={value.type === "point"}
        onChange={(p) =>
          onChange(
            p
              ? { type: "point", points: 24 }
              : { type: "normal", mode: "first", target: 5 }
          )
        }
        onLabel="Points"
        offLabel="Games"
      />
      {value.type === "normal" && (
        <Toggle
          value={value.mode === "first"}
          onChange={(first) =>
            onChange({ ...value, mode: first ? "first" : "total" })
          }
          onLabel="First to"
          offLabel="Total of"
        />
      )}
      <div className="flex flex-wrap gap-1.5">
        {value.type === "point"
          ? POINT_OPTIONS.map((p) => (
              <Chip
                key={p}
                active={value.points === p}
                onClick={() => onChange({ type: "point", points: p })}
                label={p === 0 ? "Free" : String(p)}
              />
            ))
          : NORMAL_TARGETS.map((t) => (
              <Chip
                key={t}
                active={value.target === t}
                onClick={() => onChange({ ...value, target: t })}
                label={String(t)}
              />
            ))}
      </div>
      <p className="text-xs text-on-surface-variant">{scoringText(value)}</p>
    </div>
  );
}

export function scoringText(s: ScoringConfig): string {
  if (s.type === "point")
    return s.points ? `${s.points} points shared per match` : "Free score";
  return s.mode === "first"
    ? `First team to ${s.target} games wins`
    : `${s.target} games per match`;
}

const TIE_TEXT: Record<RankMode, string> = {
  unique: "no ties",
  allow: "ties allowed",
  skip: "ties skip a rank",
};
const rankingText = (r: MatchRules) =>
  `By ${r.standingsSort}, ${TIE_TEXT[r.tiebreak]}, compensation ${r.compensate ? "on" : "off"}`;

export function RankingFields({
  value,
  onChange,
}: {
  value: MatchRules;
  onChange: (patch: Partial<MatchRules>) => void;
}) {
  return (
    <Fold title="Ranking rules" summary={rankingText(value)}>
      <Field label="Ranking sort">
        <SortToggle
          value={value.standingsSort}
          onChange={(standingsSort) => onChange({ standingsSort })}
        />
      </Field>
      <Field label="Tie-break rule">
        <RankModeSelect
          value={value.tiebreak}
          onChange={(tiebreak) => onChange({ tiebreak })}
        />
      </Field>
      <Field label="Compensation points (+M)">
        <Toggle
          value={value.compensate}
          onChange={(compensate) => onChange({ compensate })}
          onLabel="On"
          offLabel="Off"
        />
        <p className="mt-1 text-xs text-on-surface-variant">
          {value.compensate
            ? "Players with fewer matches get their own average per match for each one missed, so a bye doesn't cost them the lead."
            : "Raw points only, even if someone played fewer matches."}
        </p>
      </Field>
    </Fold>
  );
}

/** Isian jarang dipakai: tertutup, dengan ringkasan nilainya. */
export function Fold({
  title,
  summary,
  children,
}: {
  title: string;
  summary: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-xl border border-outline-variant/60">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block truncate text-xs text-on-surface-variant">
            {summary}
          </span>
        </span>
        <span className="material-symbols-outlined text-[20px] text-on-surface-variant transition group-open:rotate-180">
          expand_more
        </span>
      </summary>
      <div className="px-3 pt-2">{children}</div>
    </details>
  );
}

/** Aturan yang sudah ditetapkan di liga: hanya dibaca. */
export function RulesSummary({ rules }: { rules: MatchRules }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {(
        [
          ["Format", FORMAT_LABEL[rules.format]],
          ["Scoring", scoringText(rules.scoring)],
          ["Ranking", rankingText(rules)],
        ] as const
      ).map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-on-surface-variant">{k}</dt>
          <dd className="font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
