import { expect, it } from "vitest";
import { activeTab, type View } from "./routes";

const L = { id: "L" };
it.each<[string, View[]]>([
  ["home", [{ t: "home" }, { t: "session", id: "S" }]],
  ["explore", [{ t: "leagues" }, { t: "leagues", tab: "clubs" }]],
  ["create", [{ t: "create", leagueId: null }]],
  ["clubs", [
    { t: "league", ...L }, { t: "division", ...L, divisionId: "D" }, { t: "leagueSettings", ...L },
    { t: "createLeague" }, { t: "myLeagues" },
  ]],
  ["profile", [
    { t: "profile" }, { t: "leaderboard" }, { t: "player", id: "P" }, { t: "myEvents" },
    { t: "myMatches" }, { t: "admin" },
  ]],
])("menu %s", (tab, views) => views.forEach((v) => expect(activeTab(v)).toBe(tab)));
