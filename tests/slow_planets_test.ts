// Tests for the slow planets in "sky" (engine 1.3.0): Jupiter, Saturn, Rahu and Ketu, when each entered its
// present sign and every sign change in the next 3 years. Run: deno task test
//
// Known dates (public): Saturn entered Pisces on 29 Mar 2025; Rahu moved into Capricorn after midnight on
// 5 Dec 2026 (also in daily_test.ts). Every other listed date is checked by code: the sign really is different
// one minute before and at the listed moment.

import { assert, assertEquals } from "@std/assert";
import { FLAGS, julianDayUt, SIGNS } from "../supabase/functions/_shared/engine.ts";
import { calculateSky, SLOW_YEARS } from "../supabase/functions/_shared/sky.ts";
import * as swe from "../supabase/functions/_shared/swisseph/swe.ts";

const IDS: Record<string, number> = { Jupiter: swe.SE_JUPITER, Saturn: swe.SE_SATURN };

/** Sidereal sign 0–11 of a slow planet at a UTC moment (Ketu = opposite Rahu). */
function signAt(planet: string, ms: number): number {
  const jd = julianDayUt(ms);
  const lon = planet === "Rahu" || planet === "Ketu"
    ? swe.swe_calc_ut(jd, swe.SE_MEAN_NODE, FLAGS).longitude + (planet === "Ketu" ? 180 : 0)
    : swe.swe_calc_ut(jd, IDS[planet], FLAGS).longitude;
  return Math.floor((((lon % 360) + 360) % 360) / 30);
}

const istDate = (ms: number) => new Date(ms + 330 * 60_000).toISOString().slice(0, 10);

const SKY = calculateSky("2026-12-13");

Deno.test("Slow planets 13 Dec 2026: order, present signs and known entry dates", () => {
  assertEquals(SKY.slowPlanets.map((p) => p.planet), ["Jupiter", "Saturn", "Rahu", "Ketu"]);
  // The present sign is the same as in the day's planet list
  for (const p of SKY.slowPlanets) {
    assertEquals(p.sign, SKY.planets.find((x) => x.planet === p.planet)!.sign, p.planet);
    assertEquals(SIGNS[p.signIndex], p.sign);
  }
  const saturn = SKY.slowPlanets.find((p) => p.planet === "Saturn")!;
  assertEquals([saturn.sign, saturn.enteredOn], ["Pisces", "2025-03-29"]);
  const rahu = SKY.slowPlanets.find((p) => p.planet === "Rahu")!;
  assertEquals([rahu.sign, rahu.enteredOn], ["Capricorn", "2026-12-06"]);
});

Deno.test("Slow planets vs Drik Panchang (New Delhi): same day, within the known setting difference", () => {
  // Drik uses standard Lahiri with apparent positions; the kundli (and so these dates) use LAHIRI_1940 with true
  // positions to match Jagannatha Hora (kept on purpose, Sitaro D92). About 1 arc-minute apart, so a slow planet
  // changes sign some hours earlier or later: Jupiter/Saturn within 8 hours, Rahu/Ketu within 1 day.
  const saturn = calculateSky("2025-06-01").slowPlanets.find((p) => p.planet === "Saturn")!;
  const drikMs = Date.parse("2025-03-29T23:01:00+05:30"); // Drik: Meena, 29 Mar 2025 11:01 PM
  assertEquals(saturn.enteredOn, "2025-03-29");
  assert(Math.abs(Date.parse(saturn.enteredUtc!) - drikMs) <= 8 * 3_600_000, `Saturn entry ${saturn.enteredUtc}`);

  // Drik (nakshatra page): Jupiter into Magha = into Leo (both start at 120°), 31 Oct 2026 12:50 PM
  const jupiter = SKY.slowPlanets.find((p) => p.planet === "Jupiter")!;
  assertEquals([jupiter.sign, jupiter.enteredOn], ["Leo", "2026-10-31"]);
  assert(
    Math.abs(Date.parse(jupiter.enteredUtc!) - Date.parse("2026-10-31T12:50:00+05:30")) <= 8 * 3_600_000,
    `Jupiter entry ${jupiter.enteredUtc}`,
  );

  // Drik (mean Rahu, like Sitaro): Makara, 5 Dec 2026 19:28 – Sitaro 6 Dec 05:14, one day apart (allowed for Rahu)
  const rahu = SKY.slowPlanets.find((p) => p.planet === "Rahu")!;
  assertEquals(rahu.sign, "Capricorn");
  assert(
    Math.abs(Date.parse(rahu.enteredUtc!) - Date.parse("2026-12-05T19:28:00+05:30")) <= 24 * 3_600_000,
    `Rahu entry ${rahu.enteredUtc}`,
  );
});

Deno.test("Slow planets: every listed change is a real sign change, in order, within 3 years", () => {
  const start = Date.parse("2026-12-13T00:30:00Z"); // 06:00 India time
  for (const p of SKY.slowPlanets) {
    let previousSign = p.signIndex;
    let previousMs = start;
    for (const c of p.changes) {
      const ms = Date.parse(c.atUtc);
      assert(ms > previousMs, `${p.planet}: ${c.atUtc} out of order`);
      assert(ms <= start + (SLOW_YEARS * 365.25 + 1) * 86_400_000, `${p.planet}: ${c.atUtc} beyond ${SLOW_YEARS} years`);
      assertEquals(signAt(p.planet, ms - 60_000), previousSign, `${p.planet} one minute before ${c.atUtc}`);
      assertEquals(signAt(p.planet, ms), c.toSignIndex, `${p.planet} at ${c.atUtc}`);
      assertEquals([SIGNS[c.toSignIndex], c.date], [c.toSign, istDate(ms)]);
      previousSign = c.toSignIndex;
      previousMs = ms;
    }
    // The entry date is a real change into the present sign
    if (p.enteredUtc) {
      const ms = Date.parse(p.enteredUtc);
      assert(signAt(p.planet, ms - 60_000) !== p.signIndex, `${p.planet} entry`);
      assertEquals(signAt(p.planet, ms), p.signIndex);
      assertEquals(p.enteredOn, istDate(ms));
    }
  }
});

Deno.test("Slow planets: Jupiter and Saturn go back and forth when retrograde; Ketu is always opposite Rahu", () => {
  const jupiter = SKY.slowPlanets.find((p) => p.planet === "Jupiter")!;
  const saturn = SKY.slowPlanets.find((p) => p.planet === "Saturn")!;
  // Within 3 years both re-enter a sign they left (retrograde), so some sign appears twice among the changes
  for (const p of [jupiter, saturn]) {
    const signs = p.changes.map((c) => c.toSign);
    assert(new Set(signs).size < signs.length, `${p.planet}: ${signs.join(", ")}`);
  }
  const rahu = SKY.slowPlanets.find((p) => p.planet === "Rahu")!;
  const ketu = SKY.slowPlanets.find((p) => p.planet === "Ketu")!;
  assertEquals(ketu.signIndex, (rahu.signIndex + 6) % 12);
  assertEquals(ketu.enteredUtc, rahu.enteredUtc);
  assertEquals(ketu.changes.map((c) => [c.atUtc, c.toSignIndex]), rahu.changes.map((c) => [c.atUtc, (c.toSignIndex + 6) % 12]));
  // The mean Rahu always moves backwards: each change goes to the previous sign
  let sign = rahu.signIndex;
  for (const c of rahu.changes) {
    assertEquals(c.toSignIndex, (sign + 11) % 12);
    sign = c.toSignIndex;
  }
});

Deno.test("Slow planets: the day's own sign change shows in both lists (Rahu, 5 Dec 2026)", () => {
  const s = calculateSky("2026-12-05");
  const today = s.signChanges.find((c) => c.planet === "Rahu")!;
  const rahu = s.slowPlanets.find((p) => p.planet === "Rahu")!;
  assertEquals([rahu.sign, rahu.changes[0].toSign, rahu.changes[0].atUtc], ["Aquarius", "Capricorn", today.atUtc]);
});
