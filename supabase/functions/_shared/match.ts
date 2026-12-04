// Sitaro astrology engine: Kundli matching (Ashtakoota / guna milan, North Indian 36-point system)
// and a Mangal (Mars) check for each person.
//
// Only the Moon (sign + nakshatra) is used for the 8 kootas. Mars is used for the Mangal check.
// Tables: the standard North Indian tables as used by Drik Panchang's Kundali Milan (checked on 6 made-up pairs
// in tests/match_test.ts). PyJHora (an open-source port of Jagannatha Hora, AGPL-3.0) was the starting point;
// it differs from Drik Panchang in the Gana direction and in two Yoni cells (see below).
//
// When a birth time is unknown, the Moon is checked through the whole day (every hour + 23:59),
// so the result can say that the score may differ, with the lowest and highest possible total.

import * as swe from "./swisseph/swe.ts";
import { type BirthInput, calculateChart, ENGINE_VERSION, FLAGS, julianDayUt, NAKSHATRAS, SIGNS } from "./engine.ts";
import { localToUtc } from "./time.ts";

// ---------- Types ----------

export interface MatchPersonInput {
  birth: BirthInput;
  /** false = the birth time is unknown; birth.time is then 12:00 and the whole day is checked */
  timeKnown: boolean;
}

export interface MatchInput {
  bride: MatchPersonInput;
  groom: MatchPersonInput;
}

/** The Moon facts the kootas need. */
export interface MoonFacts {
  /** 0 = Aries ... 11 = Pisces */
  signIndex: number;
  /** 0 = Ashwini ... 26 = Revati */
  nakshatraIndex: number;
  /** 0..30 within the sign (needed for the Sagittarius / Capricorn half-signs in Vashya) */
  degreeInSign: number;
}

export interface Koota {
  /** "varna" | "vashya" | "tara" | "yoni" | "grahaMaitri" | "gana" | "bhakoot" | "nadi" */
  name: KootaName;
  points: number;
  max: number;
  /** What each side has, for display (e.g. "deva", "horse", "Mars") */
  bride: string;
  groom: string;
}

export type KootaName = "varna" | "vashya" | "tara" | "yoni" | "grahaMaitri" | "gana" | "bhakoot" | "nadi";

export interface MangalCheck {
  /** Mars's house counted from the Lagna; null when the birth time is unknown */
  fromLagna: { house: number; inMangalHouse: boolean } | null;
  /** Mars's house counted from the Moon sign */
  fromMoon: { house: number; inMangalHouse: boolean };
  /** true when the Moon may change sign during an unknown-time birth day, so `fromMoon` may differ */
  fromMoonMayDiffer: boolean;
}

export interface MatchPerson {
  timeKnown: boolean;
  moon: { sign: string; signIndex: number; nakshatra: string; nakshatraIndex: number; pada: number };
  /** Unknown time only: every different Moon sign + nakshatra seen during the day (one entry = no change) */
  moonDuringDay: { sign: string; nakshatra: string }[] | null;
  mars: { sign: string; signIndex: number };
  mangal: MangalCheck;
}

export interface MatchResult {
  engine: { name: string; version: string; system: string };
  bride: MatchPerson;
  groom: MatchPerson;
  kootas: Koota[];
  total: number;
  maxTotal: number;
  /** Unknown birth time(s): the lowest and highest total over the day. Equal to `total` when nothing changes. */
  range: { min: number; max: number; mayDiffer: boolean };
}

// ---------- Tables ----------

/** Mangal check houses (counted from the Lagna and from the Moon). */
export const MANGAL_HOUSES = [1, 2, 4, 7, 8, 12];

/** Varna by Moon sign: 0 = Brahmin (highest), 1 = Kshatriya, 2 = Vaishya, 3 = Shudra. */
export const VARNA_NAMES = ["brahmin", "kshatriya", "vaishya", "shudra"];
// Water signs Brahmin, fire Kshatriya, earth Vaishya, air Shudra.
// Checked with Drik Panchang (some other sources swap Vaishya and Shudra).
const VARNA_BY_SIGN = [1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0];

/** Vashya groups. Sagittarius and Capricorn are split at 15°. */
export const VASHYA_NAMES = ["chatushpada", "manava", "jalachara", "vanachara", "keeta"];
const [CHATUSHPADA, MANAVA, JALACHARA, VANACHARA, KEETA] = [0, 1, 2, 3, 4];

export function vashyaGroup(moon: MoonFacts): number {
  switch (moon.signIndex) {
    case 0: case 1: return CHATUSHPADA; // Aries, Taurus
    case 2: case 5: case 6: case 10: return MANAVA; // Gemini, Virgo, Libra, Aquarius
    case 3: case 11: return JALACHARA; // Cancer, Pisces
    case 4: return VANACHARA; // Leo
    case 7: return KEETA; // Scorpio
    case 8: return moon.degreeInSign < 15 ? MANAVA : CHATUSHPADA; // Sagittarius
    default: return moon.degreeInSign < 15 ? CHATUSHPADA : JALACHARA; // Capricorn (9)
  }
}

// VASHYA_POINTS[groom group][bride group].
// Sources differ in a few cells; these match Drik Panchang (cells checked: chat/chat, man/man, jal→man, van→chat, keeta→chat).
const VASHYA_POINTS = [
  //  chat  man   jal   van   keeta   (bride)
  [2, 1, 1, 0.5, 1], // groom chatushpada
  [1, 2, 0.5, 0, 1], // groom manava
  [1, 0.5, 2, 1, 1], // groom jalachara
  [0, 0, 0, 2, 0], // groom vanachara
  [1, 1, 1, 0, 2], // groom keeta
];

/** Yoni animal by nakshatra (Abhijit not used). */
export const YONI_NAMES = [
  "horse", "elephant", "sheep", "serpent", "dog", "cat", "rat", "cow", "buffalo", "tiger", "deer", "monkey",
  "mongoose", "lion",
];
const YONI_BY_NAKSHATRA = [0, 1, 2, 3, 3, 4, 5, 2, 5, 6, 6, 7, 8, 9, 8, 9, 10, 10, 4, 11, 12, 11, 13, 0, 13, 7, 1];
// Symmetric 14×14 table, same order as YONI_NAMES.
// Two cells differ from PyJHora and follow Drik Panchang: horse–rat 3 and horse–deer 3 (both checked).
const YONI_POINTS = [
  [4, 2, 2, 3, 2, 2, 3, 1, 0, 1, 3, 3, 2, 1],
  [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0],
  [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2],
  [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1],
  [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [3, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2],
  [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1],
  [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 0, 1, 4, 1, 1, 2, 1],
  [3, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1],
  [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2],
  [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4],
];

/** Sign lords, as indexes into MAITRI_PLANETS. */
export const MAITRI_PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];
const LORD_BY_SIGN = [2, 5, 3, 1, 0, 3, 5, 2, 4, 6, 6, 4];
// Symmetric 7×7 table, same order as MAITRI_PLANETS (standard; PyJHora).
const MAITRI_POINTS = [
  [5, 5, 5, 4, 5, 0, 0],
  [5, 5, 4, 1, 4, 0.5, 0.5],
  [5, 4, 5, 0.5, 5, 3, 0.5],
  [4, 1, 0.5, 5, 0.5, 5, 4],
  [5, 4, 5, 0.5, 5, 0.5, 3],
  [0, 0.5, 3, 5, 0.5, 5, 5],
  [0, 0.5, 0.5, 4, 3, 5, 5],
];

/** Gana by nakshatra: 0 = deva, 1 = manushya, 2 = rakshasa. */
export const GANA_NAMES = ["deva", "manushya", "rakshasa"];
const GANA_BY_NAKSHATRA = [0, 1, 2, 1, 0, 1, 0, 0, 2, 2, 1, 1, 0, 2, 0, 2, 0, 2, 2, 1, 1, 0, 2, 2, 1, 1, 0];
// GANA_POINTS[groom gana][bride gana]. Checked with Drik Panchang: groom deva + bride manushya = 6,
// groom manushya + bride deva = 5 (PyJHora reads this table the other way round).
// Groom rakshasa + bride deva = 1 (checked).
const GANA_POINTS = [
  [6, 6, 0], // groom deva
  [5, 6, 0], // groom manushya
  [1, 0, 6], // groom rakshasa
];

/** Nadi by nakshatra: 0 = adi, 1 = madhya, 2 = antya. */
export const NADI_NAMES = ["adi", "madhya", "antya"];
const NADI_BY_NAKSHATRA = [0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 0, 0, 1, 2];

// ---------- The 8 kootas ----------

/** Tara for one direction: count from one nakshatra to the other (both included); remainder 3, 5, 7 = 0. */
function taraOneWay(from: number, to: number): number {
  const count = ((to - from + 27) % 27) + 1;
  const remainder = count % 9 === 0 ? 9 : count % 9;
  return [3, 5, 7].includes(remainder) ? 0 : 1.5;
}

/** Bhakoot: sign count from bride to groom (both included); 2/12, 5/9 and 6/8 = 0. */
function bhakoot(brideSign: number, groomSign: number): number {
  const count = ((groomSign - brideSign + 12) % 12) + 1;
  return [2, 12, 5, 9, 6, 8].includes(count) ? 0 : 7;
}

export function kootas(bride: MoonFacts, groom: MoonFacts): Koota[] {
  const bVarna = VARNA_BY_SIGN[bride.signIndex], gVarna = VARNA_BY_SIGN[groom.signIndex];
  const bVashya = vashyaGroup(bride), gVashya = vashyaGroup(groom);
  const bYoni = YONI_BY_NAKSHATRA[bride.nakshatraIndex], gYoni = YONI_BY_NAKSHATRA[groom.nakshatraIndex];
  const bLord = LORD_BY_SIGN[bride.signIndex], gLord = LORD_BY_SIGN[groom.signIndex];
  const bGana = GANA_BY_NAKSHATRA[bride.nakshatraIndex], gGana = GANA_BY_NAKSHATRA[groom.nakshatraIndex];
  const bNadi = NADI_BY_NAKSHATRA[bride.nakshatraIndex], gNadi = NADI_BY_NAKSHATRA[groom.nakshatraIndex];
  return [
    { name: "varna", points: gVarna <= bVarna ? 1 : 0, max: 1, bride: VARNA_NAMES[bVarna], groom: VARNA_NAMES[gVarna] },
    {
      name: "vashya", points: VASHYA_POINTS[gVashya][bVashya], max: 2,
      bride: VASHYA_NAMES[bVashya], groom: VASHYA_NAMES[gVashya],
    },
    {
      name: "tara",
      points: taraOneWay(bride.nakshatraIndex, groom.nakshatraIndex) + taraOneWay(groom.nakshatraIndex, bride.nakshatraIndex),
      max: 3, bride: NAKSHATRAS[bride.nakshatraIndex], groom: NAKSHATRAS[groom.nakshatraIndex],
    },
    { name: "yoni", points: YONI_POINTS[bYoni][gYoni], max: 4, bride: YONI_NAMES[bYoni], groom: YONI_NAMES[gYoni] },
    {
      name: "grahaMaitri", points: MAITRI_POINTS[bLord][gLord], max: 5,
      bride: MAITRI_PLANETS[bLord], groom: MAITRI_PLANETS[gLord],
    },
    { name: "gana", points: GANA_POINTS[gGana][bGana], max: 6, bride: GANA_NAMES[bGana], groom: GANA_NAMES[gGana] },
    {
      name: "bhakoot", points: bhakoot(bride.signIndex, groom.signIndex), max: 7,
      bride: SIGNS[bride.signIndex], groom: SIGNS[groom.signIndex],
    },
    { name: "nadi", points: bNadi === gNadi ? 0 : 8, max: 8, bride: NADI_NAMES[bNadi], groom: NADI_NAMES[gNadi] },
  ];
}

export const totalOf = (list: Koota[]) => list.reduce((sum, k) => sum + k.points, 0);

// ---------- Moon through the day (unknown birth time) ----------

const NAK_SPAN = 360 / 27;

function moonFacts(longitude: number): MoonFacts {
  const lon = ((longitude % 360) + 360) % 360;
  const signIndex = Math.floor(lon / 30);
  return { signIndex, nakshatraIndex: Math.floor(lon / NAK_SPAN), degreeInSign: lon - signIndex * 30 };
}

/** The Moon every hour of the birth day (00:00 … 23:00) and at 23:59, local time. */
export function moonThroughDay(birth: BirthInput): MoonFacts[] {
  const times = [...Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`), "23:59"];
  return times.map((time) => {
    const utc = localToUtc(birth.date, time, birth.timezone, birth.utcOffsetMinutes);
    return moonFacts(swe.swe_calc_ut(julianDayUt(utc.utcMs), swe.SE_MOON, FLAGS).longitude);
  });
}

// ---------- Main calculation ----------

function house(fromSign: number, toSign: number): number {
  return ((toSign - fromSign + 12) % 12) + 1;
}

function person(input: MatchPersonInput, daySamples: MoonFacts[] | null): { facts: MoonFacts; out: MatchPerson } {
  const chart = calculateChart({ ...input.birth, today: input.birth.today ?? "2000-01-01" });
  const moon = chart.planets.find((p) => p.planet === "Moon")!;
  const mars = chart.planets.find((p) => p.planet === "Mars")!;

  let moonDuringDay: { sign: string; nakshatra: string }[] | null = null;
  let moonSigns = new Set([moon.signIndex]);
  if (daySamples) {
    const seen = new Map<string, { sign: string; nakshatra: string }>();
    for (const s of daySamples) {
      seen.set(`${s.signIndex}-${s.nakshatraIndex}`, { sign: SIGNS[s.signIndex], nakshatra: NAKSHATRAS[s.nakshatraIndex] });
    }
    moonDuringDay = [...seen.values()];
    moonSigns = new Set(daySamples.map((s) => s.signIndex));
  }

  const fromMoon = house(moon.signIndex, mars.signIndex);
  const fromLagna = mars.house;
  return {
    facts: { signIndex: moon.signIndex, nakshatraIndex: moon.nakshatraIndex, degreeInSign: moon.degreeInSign },
    out: {
      timeKnown: input.timeKnown,
      moon: {
        sign: moon.sign, signIndex: moon.signIndex, nakshatra: moon.nakshatra, nakshatraIndex: moon.nakshatraIndex,
        pada: moon.pada,
      },
      moonDuringDay,
      mars: { sign: mars.sign, signIndex: mars.signIndex },
      mangal: {
        fromLagna: input.timeKnown ? { house: fromLagna, inMangalHouse: MANGAL_HOUSES.includes(fromLagna) } : null,
        fromMoon: { house: fromMoon, inMangalHouse: MANGAL_HOUSES.includes(fromMoon) },
        fromMoonMayDiffer: moonSigns.size > 1,
      },
    },
  };
}

export function calculateMatch(input: MatchInput): MatchResult {
  const brideDay = input.bride.timeKnown ? null : moonThroughDay(input.bride.birth);
  const groomDay = input.groom.timeKnown ? null : moonThroughDay(input.groom.birth);
  const bride = person(input.bride, brideDay);
  const groom = person(input.groom, groomDay);

  const list = kootas(bride.facts, groom.facts);
  const total = totalOf(list);

  // Lowest and highest total over every Moon the unknown-time day(s) allow
  let min = total, max = total;
  for (const b of brideDay ?? [bride.facts]) {
    for (const g of groomDay ?? [groom.facts]) {
      const t = totalOf(kootas(b, g));
      if (t < min) min = t;
      if (t > max) max = t;
    }
  }

  return {
    engine: { name: "sitaro-engine", version: ENGINE_VERSION, system: "Ashtakoota (North Indian), 36 points" },
    bride: bride.out,
    groom: groom.out,
    kootas: list,
    total,
    maxTotal: 36,
    range: { min, max, mayDiffer: min !== max },
  };
}
