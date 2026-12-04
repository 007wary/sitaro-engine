// Tests for Kundli matching (Ashtakoota). Run: deno task test
// All people here are made up: births at 12:00 in New Delhi.

import { assert, assertEquals } from "jsr:@std/assert@1";
import {
  calculateMatch,
  GANA_NAMES,
  kootas,
  type MatchPersonInput,
  type MoonFacts,
  NADI_NAMES,
  totalOf,
  vashyaGroup,
  VASHYA_NAMES,
  YONI_NAMES,
} from "../supabase/functions/_shared/match.ts";
import { validateMatchInput } from "../supabase/functions/_shared/validate.ts";

const delhi = (date: string, time = "12:00", timeKnown = true): MatchPersonInput => ({
  birth: { date, time, latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" },
  timeKnown,
});

/** Moon in the middle of a nakshatra (nakshatra index 0..26). */
const midNak = (nak: number): MoonFacts => {
  const lon = nak * (360 / 27) + 6;
  return { signIndex: Math.floor(lon / 30), nakshatraIndex: nak, degreeInSign: lon % 30 };
};
const points = (b: MoonFacts, g: MoonFacts) => Object.fromEntries(kootas(b, g).map((k) => [k.name, k.points]));

Deno.test("Matches Drik Panchang Kundali Milan on 6 made-up pairs (12:00, New Delhi)", () => {
  // [bride date, groom date, Varna, Vashya, Tara, Yoni, Maitri, Gana, Bhakoot, Nadi], read from
  // drikpanchang.com/jyotisha/horoscope-match on 4 Dec 2026. Drik Panchang shows the total without the
  // half point (pair 5: rows add up to 26.5, it shows 26); Sitaro keeps the real sum.
  const drik: [string, string, ...number[]][] = [
    ["1986-08-10", "1987-12-17", 0, 2, 1.5, 4, 5, 6, 0, 8], // pair 5: Varna version (Virgo / Libra)
    ["1986-12-03", "1987-12-24", 0, 0.5, 1.5, 1, 3, 6, 0, 8], // pair 1: Sagittarius / Capricorn half-signs
    ["1985-02-17", "1985-03-24", 1, 2, 1.5, 2, 0.5, 6, 7, 8], // pair 7: groom deva + bride manushya
    ["1985-03-24", "1985-02-17", 0, 2, 1.5, 2, 0.5, 5, 7, 8], // pair 8: groom manushya + bride deva
    ["1985-03-24", "1985-01-10", 1, 0, 3, 3, 5, 1, 0, 8], // pair 9: horse–rat, groom rakshasa + bride deva
    ["1985-03-24", "1985-06-03", 1, 1, 3, 3, 5, 1, 0, 0], // pair 10: horse–deer, keeta groom
  ];
  for (const [bride, groom, ...expected] of drik) {
    const r = calculateMatch({ bride: delhi(bride), groom: delhi(groom) });
    assertEquals(r.kootas.map((k) => k.points), expected, `${bride} + ${groom}`);
    assertEquals(r.total, expected.reduce((s, p) => s + p, 0));
  }
});

Deno.test("Koota maximums add up to 36 and a person matched with a twin scores the same-nakshatra values", () => {
  const list = kootas(midNak(0), midNak(0));
  assertEquals(list.reduce((s, k) => s + k.max, 0), 36);
  // Same nakshatra: Varna 1, Vashya 2, Tara 3, Yoni 4, Maitri 5, Gana 6, Bhakoot 7, Nadi 0 (same nadi) = 28
  assertEquals(points(midNak(0), midNak(0)), {
    varna: 1, vashya: 2, tara: 3, yoni: 4, grahaMaitri: 5, gana: 6, bhakoot: 7, nadi: 0,
  });
  assertEquals(totalOf(list), 28);
});

Deno.test("Nakshatra groups: 9 per gana, 9 per nadi, every yoni animal used twice", () => {
  const gana = new Map<string, number>(), nadi = new Map<string, number>(), yoni = new Map<string, number>();
  for (let n = 0; n < 27; n++) {
    const k = kootas(midNak(n), midNak(n));
    const add = (m: Map<string, number>, key: string) => m.set(key, (m.get(key) ?? 0) + 1);
    add(gana, k.find((x) => x.name === "gana")!.bride);
    add(nadi, k.find((x) => x.name === "nadi")!.bride);
    add(yoni, k.find((x) => x.name === "yoni")!.bride);
  }
  for (const g of GANA_NAMES) assertEquals(gana.get(g), 9, g);
  for (const n of NADI_NAMES) assertEquals(nadi.get(n), 9, n);
  // 14 animals: 13 appear twice, and the one with Abhijit left out (mongoose) once = 27
  for (const y of YONI_NAMES) assertEquals(yoni.get(y), y === "mongoose" ? 1 : 2, y);
});

Deno.test("Yoni and Graha Maitri tables are symmetric; the classic enemy pairs score 0", () => {
  for (let a = 0; a < 27; a++) {
    for (let b = 0; b < 27; b++) {
      const ab = points(midNak(a), midNak(b)), ba = points(midNak(b), midNak(a));
      assertEquals(ab.yoni, ba.yoni);
      assertEquals(ab.grahaMaitri, ba.grahaMaitri);
      assertEquals(ab.tara, ba.tara);
      assertEquals(ab.nadi, ba.nadi);
      assertEquals(ab.bhakoot, ba.bhakoot);
    }
  }
  // Horse (Ashwini 0) – Buffalo (Hasta 12), Cat (Punarvasu 6) – Rat (Magha 9), Cow (U. Phalguni 11) – Tiger (Chitra 13),
  // Dog (Ardra 5) – Deer (Anuradha 16), Serpent (Rohini 3) – Mongoose (U. Ashadha 20),
  // Elephant (Bharani 1) – Lion (Dhanishta 22), Sheep (Krittika 2) – Monkey (P. Ashadha 19)
  for (const [a, b] of [[0, 12], [6, 9], [11, 13], [5, 16], [3, 20], [1, 22], [2, 19]]) {
    assertEquals(points(midNak(a), midNak(b)).yoni, 0, `${a}-${b}`);
  }
});

Deno.test("Tara: remainder 3, 5 or 7 counts 0 in that direction", () => {
  // Ashwini (0) → Krittika (2): count 3 → 0; Krittika → Ashwini: count 26, remainder 8 → 1.5
  assertEquals(points(midNak(0), midNak(2)).tara, 1.5);
  // Ashwini → Bharani: count 2 (1.5); back: count 27, remainder 9 (1.5)
  assertEquals(points(midNak(0), midNak(1)).tara, 3);
  // Ashwini → Mrigashira (4): count 5 → 0; back: count 24, remainder 6 → 1.5
  assertEquals(points(midNak(0), midNak(4)).tara, 1.5);
});

Deno.test("Bhakoot: 2/12, 5/9, 6/8 sign pairs score 0, others 7", () => {
  const sign = (s: number): MoonFacts => ({ signIndex: s, nakshatraIndex: Math.floor((s * 30 + 10) / (360 / 27)), degreeInSign: 10 });
  const expected: Record<number, number> = { 1: 7, 2: 0, 3: 7, 4: 7, 5: 0, 6: 0, 7: 7, 8: 0, 9: 0, 10: 7, 11: 7, 12: 0 };
  for (let d = 0; d < 12; d++) assertEquals(points(sign(0), sign(d)).bhakoot, expected[d + 1], `count ${d + 1}`);
});

Deno.test("Vashya: Sagittarius and Capricorn change group at 15°", () => {
  const at = (signIndex: number, degreeInSign: number) => VASHYA_NAMES[vashyaGroup({ signIndex, nakshatraIndex: 0, degreeInSign })];
  assertEquals(at(8, 14.99), "manava");
  assertEquals(at(8, 15), "chatushpada");
  assertEquals(at(9, 14.99), "chatushpada");
  assertEquals(at(9, 15), "jalachara");
  assertEquals(at(4, 10), "vanachara");
  assertEquals(at(7, 10), "keeta");
});

Deno.test("Known birth times: Moon, Mangal from Lagna and Moon, no range", () => {
  const r = calculateMatch({ bride: delhi("1986-12-03"), groom: delhi("1987-12-24") });
  assertEquals([r.bride.moon.sign, r.bride.moon.nakshatra], ["Sagittarius", "Mula"]);
  assertEquals([r.groom.moon.sign, r.groom.moon.nakshatra], ["Capricorn", "Dhanishta"]);
  assertEquals(r.kootas.length, 8);
  assertEquals(r.total, totalOf(r.kootas));
  assertEquals(r.range, { min: r.total, max: r.total, mayDiffer: false });
  assert(r.bride.mangal.fromLagna !== null);
  assertEquals(r.bride.moonDuringDay, null);
  assertEquals(r.engine.version, "1.2.0");
});

Deno.test("Unknown birth time: whole day checked, Mangal from Lagna left out, range when the Moon changes", () => {
  // 1986-12-03: the Moon moves from Mula into Purva Ashadha (and past 15° Sagittarius) during the day,
  // so Tara, Yoni, Gana, Nadi and Vashya can change: noon total 20, anything from 7 to 20.
  const r = calculateMatch({ bride: delhi("1986-12-03", "12:00", false), groom: delhi("1987-12-24") });
  assertEquals(r.bride.mangal.fromLagna, null);
  assertEquals(r.bride.moonDuringDay, [
    { sign: "Sagittarius", nakshatra: "Mula" },
    { sign: "Sagittarius", nakshatra: "Purva Ashadha" },
  ]);
  assertEquals(r.bride.mangal.fromMoonMayDiffer, false); // the Moon stays in Sagittarius
  assertEquals(r.total, 20);
  assertEquals(r.range, { min: 7, max: 20, mayDiffer: true });
  // The groom's time is known: no day check for him
  assertEquals(r.groom.moonDuringDay, null);
  assert(r.groom.mangal.fromLagna !== null);

  // Both times unknown: the range still covers the noon total
  const both = calculateMatch({ bride: delhi("1985-03-17", "12:00", false), groom: delhi("1987-12-24", "12:00", false) });
  assert(both.range.min <= both.total && both.total <= both.range.max);
});

Deno.test("Match input checks", () => {
  const p = { date: "1986-12-03", time: "12:00", latitude: 28.6, longitude: 77.2, timezone: "Asia/Kolkata", timeKnown: true };
  assert(validateMatchInput({ bride: p, groom: p }).ok);
  // Unknown time: time may be missing, and any time sent is replaced by 12:00
  const unknown = validateMatchInput({ bride: { ...p, time: undefined, timeKnown: false }, groom: { ...p, time: "03:00", timeKnown: false } });
  assert(unknown.ok);
  if (unknown.ok) assertEquals([unknown.input.bride.birth.time, unknown.input.groom.birth.time], ["12:00", "12:00"]);
  assert(!validateMatchInput({ bride: p }).ok);
  assert(!validateMatchInput({ bride: { ...p, timeKnown: "yes" }, groom: p }).ok);
  assert(!validateMatchInput({ bride: { ...p, time: undefined }, groom: p }).ok);
  assert(!validateMatchInput({ bride: p, groom: { ...p, latitude: 80 } }).ok);
  assert(!validateMatchInput(null).ok);
});
