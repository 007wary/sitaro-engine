// Tests for the yogas and the Moon through the birth day (engine 1.4.0). Run: deno task test
//
// Made-up charts are built from signs only, with the engine's own house and aspect code (housesFor, aspectsFor),
// so each rule is tested on its own: present, and just missing.
// The reference charts (T4, T2, T5 – same inputs as engine_test.ts / jh_reference_test.ts) were checked by hand
// against the rules in yogas.ts; Jagannatha Hora readings follow (ENGINE-V6-PLAN.md in the Sitaro app repo).

import { assert, assertEquals } from "@std/assert";
import { aspectsFor, calculateChart, housesFor, SIGNS } from "../supabase/functions/_shared/engine.ts";
import { moonThroughDay } from "../supabase/functions/_shared/match.ts";
import { findYogas, type Yoga } from "../supabase/functions/_shared/yogas.ts";

const S = { Ar: 0, Ta: 1, Ge: 2, Cn: 3, Le: 4, Vi: 5, Li: 6, Sc: 7, Sg: 8, Cp: 9, Aq: 10, Pi: 11 } as const;
type Sign = keyof typeof S;
type Planet = "Sun" | "Moon" | "Mars" | "Mercury" | "Jupiter" | "Venus" | "Saturn" | "Rahu" | "Ketu";

/** A neutral starting chart (no planet shares a sign); each test moves the planets it needs. */
const BASE: Record<Planet, Sign> = {
  Sun: "Ar", Moon: "Ta", Mars: "Ge", Mercury: "Cn", Jupiter: "Le", Venus: "Vi", Saturn: "Li", Rahu: "Sc", Ketu: "Ta",
};

function yogas(lagna: Sign, moves: Partial<Record<Planet, Sign>> = {}): Yoga[] {
  const signs = { ...BASE, ...moves };
  const planets = (Object.keys(signs) as Planet[]).map((planet) => {
    const signIndex = S[signs[planet]];
    return { planet, sign: SIGNS[signIndex], signIndex, house: ((signIndex - S[lagna] + 12) % 12) + 1 };
  });
  return findYogas(planets, housesFor(S[lagna], planets), aspectsFor(planets));
}
const names = (list: Yoga[]) => list.map((y) => y.name);
const raj = (list: Yoga[], a: string, b: string) =>
  list.find((y) => y.name === "raj" && y.planets.includes(a) && y.planets.includes(b));

Deno.test("Gajakesari: Jupiter in house 1, 4, 7 or 10 from the Moon", () => {
  for (const [jupiter, house] of [["Ar", 1], ["Cn", 4], ["Li", 7], ["Cp", 10]] as const) {
    const y = yogas("Ge", { Moon: "Ar", Jupiter: jupiter }).find((x) => x.name === "gajakesari");
    assertEquals(y, { name: "gajakesari", planets: ["Jupiter", "Moon"], basis: "moon", detail: { houseFromMoon: house } });
  }
  for (const jupiter of ["Ta", "Ge", "Le", "Pi"] as const) {
    assert(!names(yogas("Ge", { Moon: "Ar", Jupiter: jupiter })).includes("gajakesari"), jupiter);
  }
});

Deno.test("Budhaditya: same sign; Chandra-Mangal: same or opposite sign", () => {
  assertEquals(
    yogas("Ar", { Sun: "Vi", Mercury: "Vi" }).find((y) => y.name === "budhaditya"),
    { name: "budhaditya", planets: ["Sun", "Mercury"], basis: "none", detail: { sign: "Virgo" } },
  );
  assert(!names(yogas("Ar", { Sun: "Vi", Mercury: "Li" })).includes("budhaditya"));
  assertEquals(
    yogas("Ar", { Moon: "Sg", Mars: "Sg" }).find((y) => y.name === "chandraMangal"),
    {
      name: "chandraMangal",
      planets: ["Moon", "Mars"],
      basis: "moon",
      detail: { sign: "Sagittarius", moonMars: "same_sign" },
    },
  );
  // Opposite signs (mutual 7th) count too, as in Jagannatha Hora (made-up chart Y3: Moon Virgo, Mars Pisces)
  assertEquals(
    yogas("Ar", { Moon: "Vi", Mars: "Pi" }).find((y) => y.name === "chandraMangal"),
    { name: "chandraMangal", planets: ["Moon", "Mars"], basis: "moon", detail: { moonMars: "opposite" } },
  );
  for (const mars of ["Ar", "Ta", "Ge", "Cn", "Le", "Li", "Sc", "Sg", "Cp", "Aq"] as const) {
    assert(!names(yogas("Ar", { Moon: "Vi", Mars: mars })).includes("chandraMangal"), mars);
  }
});

Deno.test("Pancha Mahapurusha: own or exalted sign AND a kendra from the Lagna", () => {
  // Mars exalted in Capricorn: house 10 from Aries = Ruchaka; house 2 from Sagittarius = none
  assertEquals(
    yogas("Ar", { Mars: "Cp" }).find((y) => y.name === "ruchaka")?.detail,
    { house: 10, dignity: "exalted" },
  );
  assert(!names(yogas("Sg", { Mars: "Cp" })).includes("ruchaka"));
  // Mercury in Virgo counts as exalted (exaltation wins over own sign)
  assertEquals(yogas("Vi", { Mercury: "Vi" }).find((y) => y.name === "bhadra")?.detail, { house: 1, dignity: "exalted" });
  assertEquals(yogas("Ge", { Jupiter: "Sg" }).find((y) => y.name === "hamsa")?.detail, { house: 7, dignity: "own sign" });
  assertEquals(yogas("Ge", { Venus: "Pi" }).find((y) => y.name === "malavya")?.detail, { house: 10, dignity: "exalted" });
  assertEquals(yogas("Cn", { Saturn: "Li" }).find((y) => y.name === "shasha")?.detail, { house: 4, dignity: "exalted" });
  // Own sign in a non-kendra house, and a kendra without dignity: none
  assert(!names(yogas("Ar", { Saturn: "Aq" })).includes("shasha")); // house 11
  assert(!names(yogas("Ar", { Saturn: "Cn" })).includes("shasha")); // house 4, debilitated sign
  for (const y of yogas("Ar", { Mars: "Cp", Jupiter: "Cn" })) {
    if (["ruchaka", "hamsa"].includes(y.name)) assertEquals(y.basis, "lagna");
  }
});

Deno.test("Raj yoga: kendra lord + trikona lord linked by same sign, mutual aspect or exchange", () => {
  // Aries Lagna: Sun rules 5 (trikona), Moon rules 4 (kendra)
  assertEquals(raj(yogas("Ar", { Sun: "Le", Moon: "Ta" }), "Sun", "Moon"), undefined); // no link
  assertEquals(raj(yogas("Ar", { Sun: "Le", Moon: "Le" }), "Sun", "Moon")?.detail.links, ["same_sign"]);
  assertEquals(raj(yogas("Ar", { Sun: "Le", Moon: "Aq" }), "Sun", "Moon")?.detail.links, ["mutual_aspect"]);
  assertEquals(raj(yogas("Ar", { Sun: "Cn", Moon: "Le" }), "Sun", "Moon")?.detail.links, ["exchange"]);
  assertEquals(raj(yogas("Ar", { Sun: "Le", Moon: "Le" }), "Sun", "Moon")?.detail, {
    links: ["same_sign"],
    kendraHouses: [4],
    trikonaHouses: [5],
  });
  // A one-way aspect is not enough: Jupiter (9th lord) aspects Venus (7th lord), Venus does not aspect back
  assertEquals(raj(yogas("Ar", { Jupiter: "Ar", Venus: "Le" }), "Jupiter", "Venus"), undefined);
  // Two kendra lords only (Moon 4, Venus 7): not a Raj yoga
  assertEquals(raj(yogas("Ar", { Moon: "Ge", Venus: "Ge" }), "Moon", "Venus"), undefined);
});

Deno.test("Yogakaraka: one planet ruling a kendra and a trikona, never the Lagna lord alone", () => {
  const karaka = (lagna: Sign) => yogas(lagna).filter((y) => y.name === "yogakaraka").map((y) => [y.planets[0], y.detail.houses]);
  assertEquals(karaka("Ta"), [["Saturn", [9, 10]]]);
  assertEquals(karaka("Li"), [["Saturn", [4, 5]]]);
  assertEquals(karaka("Cn"), [["Mars", [5, 10]]]);
  assertEquals(karaka("Le"), [["Mars", [4, 9]]]);
  assertEquals(karaka("Cp"), [["Venus", [5, 10]]]);
  assertEquals(karaka("Aq"), [["Venus", [4, 9]]]);
  // Gemini: Mercury rules 1 and 4 but is the Lagna lord; Aries: no planet qualifies
  assertEquals(karaka("Ge"), []);
  assertEquals(karaka("Ar"), []);
});

Deno.test("Rahu and Ketu are never part of a yoga", () => {
  for (const lagna of Object.keys(S) as Sign[]) {
    for (const y of yogas(lagna, { Rahu: "Ar", Ketu: "Li", Moon: "Ar", Sun: "Li" })) {
      assert(!y.planets.includes("Rahu") && !y.planets.includes("Ketu"), `${lagna} ${y.name}`);
    }
  }
});

// ---------- Reference charts (hand-checked) ----------

const GUWAHATI = [26 + 8 / 60 + 40 / 3600, 91 + 44 / 60 + 10 / 3600] as const;
const MUMBAI = [19 + 4 / 60 + 34 / 3600, 72 + 52 / 60 + 40 / 3600] as const;
const CHENNAI = [13 + 4 / 60 + 58 / 3600, 80 + 16 / 60 + 15 / 3600] as const;
const DELHI = [28 + 36 / 60 + 50 / 3600, 77 + 12 / 60 + 32 / 3600] as const;
const chart = (date: string, time: string, [latitude, longitude]: readonly [number, number]) =>
  calculateChart({ date, time, latitude, longitude, timezone: "Asia/Kolkata", today: "2026-12-14" });
const summary = (list: Yoga[]) => list.map((y) => `${y.name} ${y.planets.join("+")}`);

const T4 = chart("1975-11-05", "22:15:19", GUWAHATI);
const T2 = chart("1925-07-20", "14:00", MUMBAI);
const T5 = chart("2003-05-25", "04:45", CHENNAI);

Deno.test("T4 yogas (Cancer Lagna)", () => {
  assertEquals(summary(T4.yogas), ["budhaditya Sun+Mercury", "raj Jupiter+Venus", "yogakaraka Mars"]);
  assertEquals(T4.yogas[1].detail, { links: ["mutual_aspect"], kendraHouses: [4], trikonaHouses: [9] });
});

Deno.test("T2 yogas (Libra Lagna)", () => {
  assertEquals(summary(T2.yogas), [
    "gajakesari Jupiter+Moon",
    "budhaditya Sun+Mercury",
    "shasha Saturn",
    "raj Moon+Mercury",
    "raj Mars+Mercury",
    "raj Mars+Venus",
    "raj Mars+Saturn",
    "raj Mercury+Venus",
    "yogakaraka Saturn",
  ]);
  assertEquals(T2.yogas[3].detail.links, ["exchange"]);
});

Deno.test("T5 yogas (Aries Lagna)", () => {
  assertEquals(summary(T5.yogas), ["ruchaka Mars", "hamsa Jupiter", "raj Moon+Jupiter", "raj Mars+Jupiter"]);
});

// ---------- Moon through the birth day ----------

Deno.test("moonDay: one sign all day, nakshatra changes (T4)", () => {
  assertEquals(T4.moonDay, {
    signs: ["Scorpio"],
    nakshatras: ["Anuradha", "Jyeshtha"],
    signStable: true,
    nakshatraStable: false,
  });
});

Deno.test("moonDay: sign changes, one nakshatra all day (T2 – Punarvasu spans Gemini and Cancer)", () => {
  assertEquals(T2.moonDay, { signs: ["Gemini", "Cancer"], nakshatras: ["Punarvasu"], signStable: false, nakshatraStable: true });
});

Deno.test("moonDay: both change (Moon enters Sagittarius at 18:28 on 14 Feb 1985, Delhi)", () => {
  const r = chart("1985-02-14", "12:00", DELHI);
  assertEquals(r.moonDay, { signs: ["Scorpio", "Sagittarius"], nakshatras: ["Jyeshtha", "Mula"], signStable: false, nakshatraStable: false });
  // The same day at another birth time gives the same moonDay (it covers the whole day)
  assertEquals(chart("1985-02-14", "06:00", DELHI).moonDay, r.moonDay);
});

Deno.test("moonDay uses the same samples as matching", () => {
  const birth = { date: "1985-02-14", time: "12:00", latitude: DELHI[0], longitude: DELHI[1], timezone: "Asia/Kolkata" };
  const samples = moonThroughDay(birth);
  assertEquals(samples.length, 25);
  const signs = [...new Set(samples.map((s) => SIGNS[s.signIndex]))];
  assertEquals(signs, chart("1985-02-14", "12:00", DELHI).moonDay.signs);
});
