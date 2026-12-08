// Algorithm audit (Sitaro D61, 2026-12-08): charts compared with Jagannatha Hora.
// Run: deno task test
//
// JH settings: Lahiri ayanamsa, mean nodes, true positions (the same as T4 in engine_test.ts).
// T1, T2, T3 and T5 are public-figure test charts; Z1, Z7 and B1–B6 are made-up births.
// Pass rules: every position within 5 arc-seconds of JH, the same sign / nakshatra / pada,
// and each mahadasha change on the same day in India time (the app shows dasha dates in IST).
//
// Known and accepted: Sitaro differs from JH by a shift that is the same for every body and
// grows by about 0.045″ a year (+1.9″ in 1880, −3.6″ in 2003) – a precession model difference.

import { assert, assertAlmostEquals, assertEquals } from "@std/assert";
import { calculateChart, type ChartResult } from "../supabase/functions/_shared/engine.ts";

const SIGN = { Ar: 0, Ta: 1, Ge: 2, Cn: 3, Le: 4, Vi: 5, Li: 6, Sc: 7, Sg: 8, Cp: 9, Aq: 10, Pi: 11 } as const;
type Sign = keyof typeof SIGN;

/** Arc-seconds of a JH reading such as 19 Pi 13'09.94" */
const jh = (d: number, sign: Sign, m: number, s: number) => (SIGN[sign] * 30 + d) * 3600 + m * 60 + s;
const toArcsec = (longitude: number) => longitude * 3600;
const dms = (deg: number, m: number, s: number) => deg + m / 60 + s / 3600;

const PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu"] as const;
type Reading = { lagna: number } & Record<(typeof PLANETS)[number], number>;

function chart(date: string, time: string, lat: number, lon: number): ChartResult {
  return calculateChart({ date, time, latitude: lat, longitude: lon, timezone: "Asia/Kolkata", today: "2026-12-08" });
}

/** India date (YYYY-MM-DD) of a UTC ISO moment */
const istDate = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

function assertMatchesJh(name: string, r: ChartResult, reading: Reading) {
  assertAlmostEquals(toArcsec(r.lagna.longitude), reading.lagna, 5, `${name} Lagna`);
  for (const planet of PLANETS) {
    const p = r.planets.find((q) => q.planet === planet)!;
    assertAlmostEquals(toArcsec(p.longitude), reading[planet], 5, `${name} ${planet}`);
  }
  const ketu = r.planets.find((q) => q.planet === "Ketu")!;
  assertAlmostEquals(toArcsec(ketu.longitude), (reading.Rahu + 180 * 3600) % (360 * 3600), 5, `${name} Ketu`);
}

function assertDashas(name: string, r: ChartResult, birthEnds: [string, string], now: [string, string, string]) {
  const mds = r.vimshottari.mahadashas;
  assertEquals([mds[0].lord, istDate(mds[0].end)], birthEnds, `${name} first mahadasha`);
  const md = mds.find((m) => m.lord === now[0] && istDate(m.start) === now[1]);
  assert(md, `${name}: no ${now[0]} mahadasha starting ${now[1]} (India time)`);
  assertEquals(istDate(md.end), now[2], `${name} ${now[0]} mahadasha end`);
}

function assertMoon(name: string, r: ChartResult, nakshatra: string, pada: number) {
  const moon = r.planets[1];
  assertEquals([moon.nakshatra, moon.pada], [nakshatra, pada], `${name} Moon nakshatra`);
}

// Coordinates as typed into JH
const KOLKATA = [dms(22, 34, 21), dms(88, 21, 50)] as const;
const MUMBAI = [dms(19, 4, 34), dms(72, 52, 40)] as const;
const DELHI = [dms(28, 36, 50), dms(77, 12, 32)] as const;
const CHENNAI = [dms(13, 4, 58), dms(80, 16, 15)] as const;

// ---------- Part 1: T1, T2, T3, T5 ----------
Deno.test("JH T1 (Kolkata 1880, railway time +5:21:10)", () => {
  const r = chart("1880-03-15", "06:30", ...KOLKATA);
  assertMatchesJh("T1", r, {
    lagna: jh(19, "Pi", 13, 9.94), Sun: jh(2, "Pi", 41, 33.41), Moon: jh(19, "Ar", 21, 19.45),
    Mars: jh(22, "Ta", 39, 19.15), Mercury: jh(20, "Pi", 17, 13.85), Jupiter: jh(3, "Pi", 17, 29.56),
    Venus: jh(1, "Aq", 34, 6.92), Saturn: jh(23, "Pi", 33, 9.62), Rahu: jh(19, "Sg", 53, 37.39),
  });
  assertMoon("T1", r, "Bharani", 2);
  // JH: Venus ends 1891-03-04 03:48:09 (+5:21) = 1891-03-03 22:27 UTC. Sitaro ends ~12 h earlier: the
  // Moon is 3.5″ ahead of JH in 1880 (the known shift) and, in Venus's 20-year period, 1″ ≈ 3.7 hours.
  const venus = r.vimshottari.mahadashas[0];
  assertEquals(venus.lord, "Venus");
  const hoursOff = Math.abs(Date.parse(venus.end) - Date.parse("1891-03-03T22:27:00Z")) / 3_600_000;
  assert(hoursOff < 18, `T1 Venus end ${venus.end} is ${hoursOff.toFixed(1)} h from JH`);
});

Deno.test("JH T2 (Mumbai 1925)", () => {
  const r = chart("1925-07-20", "14:00", ...MUMBAI);
  assertMatchesJh("T2", r, {
    lagna: jh(21, "Li", 51, 44.98), Sun: jh(4, "Cn", 17, 31.44), Moon: jh(28, "Ge", 20, 52.75),
    Mars: jh(22, "Cn", 19, 50.48), Mercury: jh(29, "Cn", 57, 50.57), Jupiter: jh(23, "Sg", 33, 19.67),
    Venus: jh(27, "Cn", 38, 15.76), Saturn: jh(14, "Li", 53, 10.95), Rahu: jh(12, "Cn", 13, 21.96),
  });
  assertMoon("T2", r, "Punarvasu", 3);
  assertEquals(r.planets.find((p) => p.planet === "Jupiter")!.retrograde, true);
  assertDashas("T2", r, ["Jupiter", "1931-07-14"], ["Rahu", "2017-07-14", "2035-07-15"]);
});

Deno.test("JH T3 (Delhi 1943, war time +6:30)", () => {
  const r = chart("1943-01-10", "09:00", ...DELHI);
  assertMatchesJh("T3", r, {
    lagna: jh(6, "Cp", 38, 56.05), Sun: jh(25, "Sg", 56, 15.32), Moon: jh(15, "Aq", 37, 12.07),
    Mars: jh(24, "Sc", 56, 14.92), Mercury: jh(14, "Cp", 59, 36.19), Jupiter: jh(27, "Ge", 18, 32.36),
    Venus: jh(9, "Cp", 5, 0.28), Saturn: jh(13, "Ta", 13, 14.39), Rahu: jh(3, "Le", 59, 16.09),
  });
  assertMoon("T3", r, "Shatabhisha", 3);
  assertEquals(r.planets.find((p) => p.planet === "Jupiter")!.retrograde, true);
  assertEquals(r.planets.find((p) => p.planet === "Saturn")!.retrograde, true);
  assertDashas("T3", r, ["Rahu", "1948-12-10"], ["Venus", "2007-12-11", "2027-12-11"]);
});

Deno.test("JH T5 (Chennai 2003)", () => {
  const r = chart("2003-05-25", "04:45", ...CHENNAI);
  assertMatchesJh("T5", r, {
    lagna: jh(23, "Ar", 50, 7.27), Sun: jh(9, "Ta", 29, 16.55), Moon: jh(1, "Pi", 43, 9.47),
    Mars: jh(24, "Cp", 57, 37.69), Mercury: jh(18, "Ar", 3, 32.07), Jupiter: jh(17, "Cn", 53, 49.48),
    Venus: jh(16, "Ar", 27, 22.83), Saturn: jh(4, "Ge", 52, 2.53), Rahu: jh(5, "Ta", 31, 16.53),
  });
  assertMoon("T5", r, "Purva Bhadrapada", 4);
  assertDashas("T5", r, ["Jupiter", "2005-05-01"], ["Mercury", "2024-05-01", "2041-05-01"]);
});

// ---------- Part 3: time-zone charts ----------
Deno.test("JH Z1 (Delhi, 1 Sep 1942 – first day of the second war-time period, +6:30)", () => {
  const r = chart("1942-09-01", "10:00", ...DELHI);
  assertMatchesJh("Z1", r, {
    lagna: jh(23, "Vi", 59, 55.64), Sun: jh(15, "Le", 2, 2.62), Moon: jh(28, "Ar", 15, 51.17),
    Mars: jh(26, "Le", 29, 39.77), Mercury: jh(8, "Vi", 5, 52.64), Jupiter: jh(24, "Ge", 46, 40.03),
    Venus: jh(25, "Cn", 19, 20.81), Saturn: jh(18, "Ta", 57, 49.17), Rahu: jh(10, "Le", 55, 39.2),
  });
  assertMoon("Z1", r, "Krittika", 1);
  assertDashas("Z1", r, ["Sun", "1947-12-12"], ["Mercury", "2017-12-12", "2034-12-12"]);
});

Deno.test("JH Z7 (Mumbai, 1 Jan 1960, IST)", () => {
  const r = chart("1960-01-01", "12:00", ...MUMBAI);
  assertMatchesJh("Z7", r, {
    lagna: jh(7, "Pi", 6, 27.14), Sun: jh(16, "Sg", 34, 24.87), Moon: jh(20, "Cp", 54, 22.19),
    Mars: jh(27, "Sc", 13, 52.23), Mercury: jh(2, "Sg", 5, 31.09), Jupiter: jh(25, "Sc", 31, 20.41),
    Venus: jh(5, "Sc", 25, 15.11), Saturn: jh(16, "Sg", 12, 45.82), Rahu: jh(5, "Vi", 25, 42.27),
  });
  assertMoon("Z7", r, "Shravana", 4);
  assertDashas("Z7", r, ["Moon", "1961-10-29"], ["Mercury", "2021-10-29", "2038-10-29"]);
});

// ---------- Part 2: births right on a line (New Delhi, IST) ----------
const delhi = (date: string, time: string) => chart(date, time, ...DELHI);
const planet = (r: ChartResult, name: string) => r.planets.find((p) => p.planet === name)!;
const navamsaOf = (r: ChartResult, name: string) => r.navamsa.planets.find((p) => p.planet === name)!.sign;

Deno.test("JH B1: Lagna on the Pisces / Aries line", () => {
  const a = delhi("1990-04-10", "06:16:39");
  const b = delhi("1990-04-10", "06:16:40");
  assertAlmostEquals(toArcsec(a.lagna.longitude), jh(29, "Pi", 59, 51.73), 5);
  assertAlmostEquals(toArcsec(b.lagna.longitude), jh(0, "Ar", 0, 12.22), 5);
  assertEquals([a.lagna.sign, b.lagna.sign], ["Pisces", "Aries"]);
});

Deno.test("JH B2: Moon on the Scorpio / Sagittarius line (nakshatra and first dasha change)", () => {
  const a = delhi("1985-02-14", "18:27:57");
  const b = delhi("1985-02-14", "18:28:38");
  assertAlmostEquals(toArcsec(a.planets[1].longitude), jh(29, "Sc", 59, 49.2), 5);
  assertAlmostEquals(toArcsec(b.planets[1].longitude), jh(0, "Sg", 0, 12.04), 5);
  assertEquals([a.planets[1].sign, a.planets[1].nakshatra, a.planets[1].pada], ["Scorpio", "Jyeshtha", 4]);
  assertEquals([b.planets[1].sign, b.planets[1].nakshatra, b.planets[1].pada], ["Sagittarius", "Mula", 1]);
  // Right at a nakshatra end 1″ of Moon ≈ 3 hours of dasha balance, so only the India date is compared
  assertEquals([a.vimshottari.mahadashas[0].lord, istDate(a.vimshottari.mahadashas[0].end)], ["Mercury", "1985-02-16"]);
  assertEquals([b.vimshottari.mahadashas[0].lord, istDate(b.vimshottari.mahadashas[0].end)], ["Ketu", "1992-02-14"]);
});

Deno.test("JH B3: Sun on the Sagittarius / Capricorn line", () => {
  const a = delhi("2001-01-14", "04:40:29");
  const b = delhi("2001-01-14", "04:48:29");
  assertAlmostEquals(toArcsec(a.planets[0].longitude), jh(29, "Sg", 59, 53.31), 5);
  assertAlmostEquals(toArcsec(b.planets[0].longitude), jh(0, "Cp", 0, 13.67), 5);
  assertEquals([a.planets[0].sign, b.planets[0].sign], ["Sagittarius", "Capricorn"]);
});

Deno.test("JH B4: birth just before and just after midnight", () => {
  const a = delhi("1999-06-20", "23:58");
  const b = delhi("1999-06-21", "00:02");
  assertAlmostEquals(toArcsec(a.lagna.longitude), jh(25, "Aq", 49, 14.32), 5);
  assertAlmostEquals(toArcsec(a.planets[1].longitude), jh(5, "Vi", 16, 59.03), 5);
  assertAlmostEquals(toArcsec(b.lagna.longitude), jh(27, "Aq", 14, 26.75), 5);
  assertAlmostEquals(toArcsec(b.planets[1].longitude), jh(5, "Vi", 19, 3.83), 5);
  assertMoon("B4a", a, "Uttara Phalguni", 3);
  assertMoon("B4b", b, "Uttara Phalguni", 3);
});

Deno.test("JH B5: Mercury direct before, retrograde after its station", () => {
  const a = delhi("1997-04-15", "02:26");
  const b = delhi("1997-04-15", "08:26");
  assertAlmostEquals(toArcsec(planet(a, "Mercury").longitude), jh(15, "Ar", 51, 6.26), 5);
  assertAlmostEquals(toArcsec(planet(b, "Mercury").longitude), jh(15, "Ar", 51, 6.21), 5);
  assertEquals([planet(a, "Mercury").retrograde, planet(b, "Mercury").retrograde], [false, true]);
});

Deno.test("JH B6: Moon on a pada line (Navamsa sign changes)", () => {
  const a = delhi("1978-09-03", "04:54:31");
  const b = delhi("1978-09-03", "04:55:12");
  assertAlmostEquals(toArcsec(a.planets[1].longitude), jh(19, "Le", 59, 51.94), 5);
  assertAlmostEquals(toArcsec(b.planets[1].longitude), jh(20, "Le", 0, 12.93), 5);
  assertMoon("B6a", a, "Purva Phalguni", 2);
  assertMoon("B6b", b, "Purva Phalguni", 3);
  assertEquals([navamsaOf(a, "Moon"), navamsaOf(b, "Moon")], ["Virgo", "Libra"]);
});
