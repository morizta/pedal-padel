/** Penjaga istilah: teks layar hanya memakai Club, Session, Ranking, Rating. */
import ts from "typescript";
import { expect, it } from "vitest";

const OLD = /\b(leagues?|liga|tournaments?|standings|leaderboards?|rankings|elo(?!-))\b/i;
const EMOJI = /[\p{Emoji_Presentation}\u{2139}\u{270F}\u{2B50}]|\p{Extended_Pictographic}\u{FE0F}/u;
const raw = (files: Record<string, unknown>) => files as Record<string, string>;
const code = raw(import.meta.glob("./*.{ts,tsx}", { query: "?raw", import: "default", eager: true }));
const other = raw(
  import.meta.glob(["../index.html", "../../../supabase/schema.sql"], {
    query: "?raw", import: "default", eager: true,
  })
);

/** Teks di kode yang mungkin tampil di layar: "baris teks". */
function screenText(name: string, code: string): string[] {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const add = (n: ts.Node, text: string) => {
    const t = text.replace(/\s+/g, " ").trim();
    // Satu kata huruf kecil = nilai kode (nama view, tab, ikon, bucket).
    if (t && !(ts.isStringLiteralLike(n) && /^[a-z][\w-]*$/.test(t)))
      out.push(`${file.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${t}`);
  };
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return;
    if (ts.isJsxAttribute(n) && n.name.getText() === "className") return;
    // Kolom untuk database, bukan teks layar.
    if (ts.isVariableDeclaration(n) && /_COLS$/.test(n.name.getText())) return;
    if (ts.isPropertyAssignment(n) && n.name.getText() === "referencedTable") return;
    if (ts.isCallExpression(n) && /\.(select|or|rpc|from)$/.test(n.expression.getText())) {
      visit(n.expression);
      return;
    }
    if (ts.isStringLiteralLike(n) || ts.isJsxText(n)) add(n, n.text);
    else if (ts.isTemplateExpression(n))
      add(n, n.head.text + n.templateSpans.map((s) => "…" + s.literal.text).join(""));
    ts.forEachChild(n, visit);
  };
  visit(file);
  return out;
}

const bad = (texts: string[]) => texts.filter((t) => OLD.test(t) || EMOJI.test(t));

it("pemeriksanya membedakan teks layar dan nilai kode", () => {
  expect(bad(screenText("a.tsx", "const x = <p>My League</p>"))).toHaveLength(1);
  expect(bad(screenText("a.tsx", "const x = `Delete tournament ${n}?`"))).toHaveLength(1);
  expect(bad(screenText("a.tsx", 'go({ t: "league" }); up("league-photos")'))).toEqual([]);
  expect(bad(screenText("a.tsx", "const x = <h2>🏆 Ranking</h2>"))).toHaveLength(1);
});

it("tidak ada istilah lama atau emoji di layar", () => {
  const files = Object.entries(code).filter(([f]) => !f.includes(".test."));
  expect(files.length).toBeGreaterThan(20);
  expect(files.flatMap(([f, c]) => bad(screenText(f, c)).map((t) => `${f}:${t}`))).toEqual([]);
});

it("judul situs dan pesan error database", () => {
  const html = other["../index.html"]!;
  expect([...html.matchAll(/<title>[^<]*|content="[^"]*/g)].map((m) => m[0]).filter((t) => OLD.test(t))).toEqual([]);
  const sql = other["../../../supabase/schema.sql"]!;
  expect([...sql.matchAll(/raise exception '(?:[^']|'')*'/g)].map((m) => m[0]).filter((t) => OLD.test(t))).toEqual([]);
});
