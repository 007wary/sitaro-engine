// Sitaro astrology engine: yogas (classical planet combinations), since 1.4.0.
//
// Only five well-known yogas, each with its basic classical rule (no extra cancelling conditions), so anyone can
// check them by hand. Rahu and Ketu are never part of these yogas. Houses are whole-sign houses from the Lagna, the
// same as the chart.
//
//   Gajakesari      Jupiter in house 1, 4, 7 or 10 counted from the Moon's sign.
//   Budhaditya      Sun and Mercury in the same sign.
//   Chandra-Mangal  Moon and Mars in the same sign or in opposite signs (mutual 7th), as Jagannatha Hora counts it.
//   Pancha Mahapurusha  Mars (Ruchaka), Mercury (Bhadra), Jupiter (Hamsa), Venus (Malavya) or Saturn (Shasha) in its
//                   own or exalted sign AND in house 1, 4, 7 or 10 from the Lagna.
//   Raj yoga        (Parashari) two different planets, one ruling a kendra (house 1, 4, 7, 10), the other a trikona
//                   (house 1, 5, 9), linked by sitting in the same sign, by aspecting each other (each in the other's
//                   Parashari aspect list) or by sign exchange (each in a sign the other rules).
//   Yogakaraka      one planet that alone rules a kendra (4, 7 or 10) and a trikona (5 or 9). The Lagna lord rules
//                   house 1, which is both, but on its own that is not a yoga.
//
// `basis` tells the caller what a yoga depends on:
//   "lagna" – houses from the Lagna: needs a known birth time;
//   "moon"  – the Moon's sign: with an unknown birth time only usable when the Moon stays in one sign all birth day
//             (`moonDay.signStable`);
//   "none"  – planet signs only (Sun, Mercury). On the rare day the Sun or Mercury changes sign it could still differ
//             for an unknown birth time.

import type { Aspect, House } from "./engine.ts";

export type YogaName =
  | "gajakesari"
  | "budhaditya"
  | "chandraMangal"
  | "ruchaka"
  | "bhadra"
  | "hamsa"
  | "malavya"
  | "shasha"
  | "raj"
  | "yogakaraka";

export type YogaLink = "same_sign" | "mutual_aspect" | "exchange";

export interface Yoga {
  name: YogaName;
  /** The planets that form it */
  planets: string[];
  basis: "lagna" | "moon" | "none";
  detail: {
    /** Gajakesari: Jupiter's house counted from the Moon */
    houseFromMoon?: number;
    /** Budhaditya / Chandra-Mangal in one sign: the shared sign */
    sign?: string;
    /** Chandra-Mangal: Moon and Mars in the same sign or in opposite signs */
    moonMars?: "same_sign" | "opposite";
    /** Pancha Mahapurusha: the planet's house from the Lagna */
    house?: number;
    /** Pancha Mahapurusha */
    dignity?: "own sign" | "exalted";
    /** Raj yoga: how the two planets are linked (one or more) */
    links?: YogaLink[];
    /** Raj yoga: the kendra houses ruled by either planet */
    kendraHouses?: number[];
    /** Raj yoga: the trikona houses ruled by either planet */
    trikonaHouses?: number[];
    /** Yogakaraka: the kendra and trikona houses it rules */
    houses?: number[];
  };
}

/** What findYogas needs of each planet (the chart's PlanetPosition has all of it). */
export interface YogaPlanet {
  planet: string;
  sign: string;
  signIndex: number;
  /** House from the Lagna */
  house: number;
}

const KENDRAS = [1, 4, 7, 10];
const TRIKONAS = [1, 5, 9];
/** The seven planets that can rule a sign; Rahu and Ketu never take part. */
const RULERS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];

const MAHAPURUSHA: { planet: string; name: YogaName; own: string[]; exalted: string }[] = [
  { planet: "Mars", name: "ruchaka", own: ["Aries", "Scorpio"], exalted: "Capricorn" },
  { planet: "Mercury", name: "bhadra", own: ["Gemini", "Virgo"], exalted: "Virgo" },
  { planet: "Jupiter", name: "hamsa", own: ["Sagittarius", "Pisces"], exalted: "Cancer" },
  { planet: "Venus", name: "malavya", own: ["Taurus", "Libra"], exalted: "Pisces" },
  { planet: "Saturn", name: "shasha", own: ["Capricorn", "Aquarius"], exalted: "Libra" },
];

const houseFrom = (fromSignIndex: number, signIndex: number) => ((signIndex - fromSignIndex + 12) % 12) + 1;

/**
 * Every yoga of the five kinds above that the chart forms, in a fixed order (Gajakesari, Budhaditya, Chandra-Mangal,
 * Pancha Mahapurusha, Raj yoga pairs, yogakaraka). An empty list when none.
 */
export function findYogas(
  planets: YogaPlanet[],
  houses: Pick<House, "house" | "signIndex" | "lord">[],
  aspects: Pick<Aspect, "planet" | "aspectsPlanets">[],
): Yoga[] {
  const out: Yoga[] = [];
  const get = (name: string) => planets.find((p) => p.planet === name);
  const sun = get("Sun"), moon = get("Moon"), mars = get("Mars"), mercury = get("Mercury"), jupiter = get("Jupiter");

  // Gajakesari
  if (moon && jupiter) {
    const h = houseFrom(moon.signIndex, jupiter.signIndex);
    if (KENDRAS.includes(h)) {
      out.push({ name: "gajakesari", planets: ["Jupiter", "Moon"], basis: "moon", detail: { houseFromMoon: h } });
    }
  }

  // Budhaditya
  if (sun && mercury && sun.signIndex === mercury.signIndex) {
    out.push({ name: "budhaditya", planets: ["Sun", "Mercury"], basis: "none", detail: { sign: sun.sign } });
  }

  // Chandra-Mangal
  if (moon && mars) {
    const h = houseFrom(moon.signIndex, mars.signIndex);
    if (h === 1) {
      out.push({
        name: "chandraMangal",
        planets: ["Moon", "Mars"],
        basis: "moon",
        detail: { sign: moon.sign, moonMars: "same_sign" },
      });
    } else if (h === 7) {
      out.push({ name: "chandraMangal", planets: ["Moon", "Mars"], basis: "moon", detail: { moonMars: "opposite" } });
    }
  }

  // Pancha Mahapurusha
  for (const m of MAHAPURUSHA) {
    const p = get(m.planet);
    if (!p || !KENDRAS.includes(p.house)) continue;
    const dignity = p.sign === m.exalted ? "exalted" : m.own.includes(p.sign) ? "own sign" : undefined;
    if (dignity) out.push({ name: m.name, planets: [m.planet], basis: "lagna", detail: { house: p.house, dignity } });
  }

  // Raj yoga (pairs) and yogakaraka
  const lordOf = (house: number) => houses.find((h) => h.house === house)?.lord;
  const ruled = (planet: string) => houses.filter((h) => h.lord === planet).map((h) => h.house);
  const isKendraLord = (planet: string) => ruled(planet).some((h) => KENDRAS.includes(h));
  const isTrikonaLord = (planet: string) => ruled(planet).some((h) => TRIKONAS.includes(h));
  const aspectsOf = (planet: string) => aspects.find((a) => a.planet === planet)?.aspectsPlanets ?? [];
  const rulesSign = (planet: string, signIndex: number) =>
    houses.some((h) => h.signIndex === signIndex && h.lord === planet);

  for (let i = 0; i < RULERS.length; i++) {
    for (let j = i + 1; j < RULERS.length; j++) {
      const a = get(RULERS[i]), b = get(RULERS[j]);
      if (!a || !b) continue;
      const pair = (isKendraLord(a.planet) && isTrikonaLord(b.planet)) ||
        (isTrikonaLord(a.planet) && isKendraLord(b.planet));
      if (!pair) continue;
      const links: YogaLink[] = [];
      if (a.signIndex === b.signIndex) links.push("same_sign");
      if (aspectsOf(a.planet).includes(b.planet) && aspectsOf(b.planet).includes(a.planet)) links.push("mutual_aspect");
      if (rulesSign(b.planet, a.signIndex) && rulesSign(a.planet, b.signIndex)) links.push("exchange");
      if (!links.length) continue;
      const both = [...ruled(a.planet), ...ruled(b.planet)];
      out.push({
        name: "raj",
        planets: [a.planet, b.planet],
        basis: "lagna",
        detail: {
          links,
          kendraHouses: KENDRAS.filter((h) => both.includes(h)),
          trikonaHouses: TRIKONAS.filter((h) => both.includes(h)),
        },
      });
    }
  }

  const lagnaLord = lordOf(1);
  for (const planet of RULERS) {
    if (planet === lagnaLord) continue;
    const r = ruled(planet);
    const k = r.filter((h) => [4, 7, 10].includes(h));
    const t = r.filter((h) => [5, 9].includes(h));
    if (k.length && t.length) {
      out.push({ name: "yogakaraka", planets: [planet], basis: "lagna", detail: { houses: [...k, ...t].sort((x, y) => x - y) } });
    }
  }

  return out;
}
