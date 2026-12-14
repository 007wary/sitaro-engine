// Sitaro astrology engine: calculates a Vedic birth chart.
//
// Settings (chosen to match Jagannatha Hora's defaults, see the README):
//   - Swiss Ephemeris, built-in Moshier ephemeris (no data files)
//   - Lahiri ayanamsa, SE_SIDM_LAHIRI_1940 variant
//   - true geometric planet positions (SEFLG_TRUEPOS)
//   - mean Rahu/Ketu
//   - whole-sign houses, Lagna from the standard ascendant formula
//   - Parashari aspects (graha drishti); Rahu/Ketu aspects not included
//   - Vimshottari dasha with "true sidereal solar years" (a year = the Sun returning to the same sidereal longitude)
//   - Navamsa (D9): Parashari, each sign split into nine 3°20' parts (1.1.0)
//   - Kundli matching (Ashtakoota, 36 points) + Mangal check: see match.ts (1.2.0)
//   - 1.3.0: 10 mahadashas (list reaches 120+ years after birth); degree text cuts seconds; sky.ts adds slow planets
//   - 1.4.0: `moonDay` (the Moon through the whole birth day, for unknown birth times) and `yogas` (yogas.ts)

import * as swe from "./swisseph/swe.ts";
import { localToUtc } from "./time.ts";
import { findYogas, type Yoga } from "./yogas.ts";

export const ENGINE_VERSION = "1.4.0";

// ---------- Input and output types ----------

export interface BirthInput {
  /** Local date of birth, "YYYY-MM-DD" */
  date: string;
  /** Local clock time of birth, "HH:MM" or "HH:MM:SS" (24-hour) */
  time: string;
  /** North positive, -90..90 */
  latitude: number;
  /** East positive, -180..180 */
  longitude: number;
  /** IANA time zone, for example "Asia/Kolkata" */
  timezone: string;
  /** Optional: offset in minutes east of UTC chosen by the user (old births, DECISIONS.md D6) */
  utcOffsetMinutes?: number;
  /** Optional: the date used for "current dasha", "YYYY-MM-DD". Default: today (UTC). */
  today?: string;
}

export interface Position {
  /** Sidereal longitude 0..360 */
  longitude: number;
  sign: string;
  /** 0 = Aries ... 11 = Pisces */
  signIndex: number;
  /** 0..30 within the sign */
  degreeInSign: number;
  /** For display, for example "11°16'39\"" */
  dms: string;
  nakshatra: string;
  /** 0 = Ashwini ... 26 = Revati */
  nakshatraIndex: number;
  nakshatraLord: string;
  pada: number;
}

export interface PlanetPosition extends Position {
  planet: string;
  /** House 1..12 counted from the Lagna sign (whole-sign houses) */
  house: number;
  /** true if moving backwards; null for Rahu and Ketu (always retrograde by nature) */
  retrograde: boolean | null;
  /** Degrees per day */
  speed: number;
}

export interface House {
  house: number;
  sign: string;
  signIndex: number;
  lord: string;
  planets: string[];
}

export interface Aspect {
  planet: string;
  fromHouse: number;
  aspectsHouses: number[];
  aspectsPlanets: string[];
}

export interface Period {
  lord: string;
  /** ISO 8601 UTC */
  start: string;
  /** ISO 8601 UTC */
  end: string;
}

export interface Mahadasha extends Period {
  antardashas: Period[];
}

/** A sign in a divisional chart. */
export interface VargaSign {
  sign: string;
  /** 0 = Aries ... 11 = Pisces */
  signIndex: number;
}

export interface VargaPlanet extends VargaSign {
  planet: string;
  /** House 1..12 counted from this chart's own Lagna sign (whole-sign houses) */
  house: number;
}

/** Navamsa (D9). Only signs: degrees inside a divisional chart are not used. */
export interface Navamsa {
  lagna: VargaSign;
  planets: VargaPlanet[];
}

/** The Moon facts at one moment (also used by the matching kootas, match.ts). */
export interface MoonFacts {
  /** 0 = Aries ... 11 = Pisces */
  signIndex: number;
  /** 0 = Ashwini ... 26 = Revati */
  nakshatraIndex: number;
  /** 0..30 within the sign (needed for the Sagittarius / Capricorn half-signs in Vashya) */
  degreeInSign: number;
}

/**
 * The Moon through the whole local birth day (1.4.0): every hour 00:00 … 23:00 and 23:59.
 * Always calculated – the engine does not know whether the birth time is known; the caller decides when to use it.
 */
export interface MoonDay {
  /** Every Moon sign seen during the day, in order */
  signs: string[];
  /** Every nakshatra seen during the day, in order */
  nakshatras: string[];
  /** One sign all day */
  signStable: boolean;
  /** One nakshatra all day */
  nakshatraStable: boolean;
}

export interface ChartResult {
  engine: {
    name: string;
    version: string;
    ephemeris: string;
    ayanamsa: string;
    positions: string;
    nodes: string;
    houses: string;
    aspects: string;
    dasha: string;
    navamsa: string;
    moonDay: string;
    yogas: string;
  };
  birth: {
    localDate: string;
    localTime: string;
    timezone: string;
    utcOffsetMinutes: number;
    offsetSource: "timezone-database" | "user-override";
    utc: string;
    latitude: number;
    longitude: number;
    /** true for births in India before 1956 when no offset was given: local times differed (D6) */
    needsTimeConfirmation: boolean;
  };
  julianDayUt: number;
  ayanamsaDegrees: number;
  lagna: Position;
  planets: PlanetPosition[];
  houses: House[];
  aspects: Aspect[];
  navamsa: Navamsa;
  /** 1.4.0 */
  moonDay: MoonDay;
  /** 1.4.0: the yogas found by yogas.ts (empty list when none) */
  yogas: Yoga[];
  vimshottari: {
    birthLord: string;
    /** Years of the first mahadasha left at birth */
    balanceYears: number;
    mahadashas: Mahadasha[];
    current: {
      asOf: string;
      mahadasha: Period | null;
      antardasha: Period | null;
      nextAntardasha: Period | null;
    };
  };
}

// ---------- Names ----------

export const SIGNS = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
];
const SIGN_LORDS = [
  "Mars", "Venus", "Mercury", "Moon", "Sun", "Mercury",
  "Venus", "Mars", "Jupiter", "Saturn", "Saturn", "Jupiter",
];
export const NAKSHATRAS = [
  "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha",
  "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha",
  "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada",
  "Uttara Bhadrapada", "Revati",
];
/** Vimshottari order, starting from Ashwini's lord. Years add up to 120. */
const DASHA = [
  { lord: "Ketu", years: 7 }, { lord: "Venus", years: 20 }, { lord: "Sun", years: 6 },
  { lord: "Moon", years: 10 }, { lord: "Mars", years: 7 }, { lord: "Rahu", years: 18 },
  { lord: "Jupiter", years: 16 }, { lord: "Saturn", years: 19 }, { lord: "Mercury", years: 17 },
];
const PLANETS = [
  { name: "Sun", id: swe.SE_SUN }, { name: "Moon", id: swe.SE_MOON }, { name: "Mars", id: swe.SE_MARS },
  { name: "Mercury", id: swe.SE_MERCURY }, { name: "Jupiter", id: swe.SE_JUPITER },
  { name: "Venus", id: swe.SE_VENUS }, { name: "Saturn", id: swe.SE_SATURN },
];
/** Extra Parashari aspects besides the 7th, counted from the planet's own house */
const SPECIAL_ASPECTS: Record<string, number[]> = { Mars: [4, 8], Jupiter: [5, 9], Saturn: [3, 10] };

/** The 9 mahadashas of the birth cycle + the first of the next cycle (1.3.0). */
export const MAHADASHA_COUNT = 10;
const NAK_SPAN = 360 / 27; // 13°20'
const SIDEREAL_YEAR_DAYS = 365.256363; // only a first guess; the Sun's real position decides
const DAY_MS = 86_400_000;
const JD_UNIX_EPOCH = 2440587.5;

// ---------- Swiss Ephemeris setup ----------

swe.swe_set_sid_mode(swe.SE_SIDM_LAHIRI_1940, 0, 0);
/** Flags for every sidereal position (also used by sky.ts and panchang.ts). */
export const FLAGS = swe.SEFLG_SIDEREAL | swe.SEFLG_MOSEPH | swe.SEFLG_SPEED | swe.SEFLG_TRUEPOS;

// ---------- Helpers ----------

const norm = (x: number) => ((x % 360) + 360) % 360;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const jdToIso = (jd: number) => new Date(Math.round((jd - JD_UNIX_EPOCH) * DAY_MS)).toISOString();

/**
 * Degrees, minutes and seconds inside the sign. Seconds are cut, not rounded (1.3.0), so the last second of a
 * sign shows 29°59'59" and never "30°00'00"". The tiny extra keeps an exact value from falling back by rounding.
 */
export function dms(longitude: number): string {
  const totalSec = Math.floor((norm(longitude) % 30) * 3600 + 1e-6);
  const d = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${d}°${String(m).padStart(2, "0")}'${String(s).padStart(2, "0")}"`;
}

function position(longitude: number): Position {
  const lon = norm(longitude);
  const signIndex = Math.floor(lon / 30);
  const nakshatraIndex = Math.floor(lon / NAK_SPAN);
  return {
    longitude: lon,
    sign: SIGNS[signIndex],
    signIndex,
    degreeInSign: lon - signIndex * 30,
    dms: dms(lon),
    nakshatra: NAKSHATRAS[nakshatraIndex],
    nakshatraIndex,
    nakshatraLord: DASHA[nakshatraIndex % 9].lord,
    pada: Math.floor((lon % NAK_SPAN) / (NAK_SPAN / 4)) + 1,
  };
}

/**
 * Navamsa (D9) sign of a sidereal longitude: the zodiac is split into 108 parts of 3°20', counted on
 * from Aries (so Aries starts in Aries, Taurus in Capricorn, Gemini in Libra, Cancer in Cancer, …).
 * The same as the nakshatra pada: part number = nakshatra × 4 + (pada − 1).
 * The tiny extra keeps a longitude exactly on a boundary (e.g. 3°20') from falling back by rounding.
 */
export function navamsaSignIndex(longitude: number): number {
  return Math.floor((norm(longitude) * 9) / 30 + 1e-9) % 12;
}

function navamsa(lagnaLongitude: number, planets: PlanetPosition[]): Navamsa {
  const lagnaIndex = navamsaSignIndex(lagnaLongitude);
  return {
    lagna: { sign: SIGNS[lagnaIndex], signIndex: lagnaIndex },
    planets: planets.map((p) => {
      const signIndex = navamsaSignIndex(p.longitude);
      return { planet: p.planet, sign: SIGNS[signIndex], signIndex, house: ((signIndex - lagnaIndex + 12) % 12) + 1 };
    }),
  };
}

/** The 12 houses (whole signs) with their lords and the planets in them. */
export function housesFor(lagnaSignIndex: number, planets: { planet: string; house: number }[]): House[] {
  return Array.from({ length: 12 }, (_, i) => {
    const signIndex = (lagnaSignIndex + i) % 12;
    return {
      house: i + 1,
      sign: SIGNS[signIndex],
      signIndex,
      lord: SIGN_LORDS[signIndex],
      planets: planets.filter((p) => p.house === i + 1).map((p) => p.planet),
    };
  });
}

/** Parashari aspects (graha drishti), counted in whole houses; Rahu and Ketu have none here. */
export function aspectsFor(planets: { planet: string; house: number }[]): Aspect[] {
  return planets
    .filter((p) => p.planet !== "Rahu" && p.planet !== "Ketu")
    .map((p) => {
      const offsets = [7, ...(SPECIAL_ASPECTS[p.planet] ?? [])].sort((a, b) => a - b);
      const aspectsHouses = offsets.map((o) => ((p.house - 1 + o - 1) % 12) + 1);
      const aspectsPlanets = planets
        .filter((q) => q.planet !== p.planet && aspectsHouses.includes(q.house))
        .map((q) => q.planet);
      return { planet: p.planet, fromHouse: p.house, aspectsHouses, aspectsPlanets };
    });
}

export function julianDayUt(utcMs: number): number {
  const d = new Date(utcMs);
  const hours = d.getUTCHours() + d.getUTCMinutes() / 60 + (d.getUTCSeconds() + d.getUTCMilliseconds() / 1000) / 3600;
  return swe.swe_julday(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), hours, swe.SE_GREG_CAL);
}

function moonFacts(longitude: number): MoonFacts {
  const lon = norm(longitude);
  const signIndex = Math.floor(lon / 30);
  return { signIndex, nakshatraIndex: Math.floor(lon / NAK_SPAN), degreeInSign: lon - signIndex * 30 };
}

/** The Moon every hour of the local birth day (00:00 … 23:00) and at 23:59 (moved here from match.ts in 1.4.0). */
export function moonThroughDay(birth: BirthInput): MoonFacts[] {
  const times = [...Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`), "23:59"];
  return times.map((time) => {
    const utc = localToUtc(birth.date, time, birth.timezone, birth.utcOffsetMinutes);
    return moonFacts(swe.swe_calc_ut(julianDayUt(utc.utcMs), swe.SE_MOON, FLAGS).longitude);
  });
}

/** Summary of the Moon samples of a day: every sign and nakshatra seen, in order, and whether each stayed the same. */
export function moonDayOf(samples: MoonFacts[]): MoonDay {
  const signs: string[] = [];
  const nakshatras: string[] = [];
  for (const s of samples) {
    if (!signs.includes(SIGNS[s.signIndex])) signs.push(SIGNS[s.signIndex]);
    if (!nakshatras.includes(NAKSHATRAS[s.nakshatraIndex])) nakshatras.push(NAKSHATRAS[s.nakshatraIndex]);
  }
  return { signs, nakshatras, signStable: signs.length === 1, nakshatraStable: nakshatras.length === 1 };
}

/** True obliquity of the ecliptic (falls back to the mean formula). */
function obliquity(jd: number): number {
  try {
    const r = swe.swe_calc_ut(jd, swe.SE_ECL_NUT, 0);
    if (r && typeof r.longitude === "number" && r.longitude > 20) return r.longitude;
  } catch { /* use fallback */ }
  const T = (jd - 2451545.0) / 36525;
  return 23.4392911 - 0.0130042 * T;
}

/** Sidereal ascendant: Asc = atan2(cos RAMC, -(sin RAMC·cos ε + tan φ·sin ε)), minus ayanamsa. */
function lagnaLongitude(jd: number, lat: number, lon: number): number {
  const ramc = norm(swe.swe_sidtime(jd) * 15 + lon);
  const eps = obliquity(jd);
  const tropical = deg(Math.atan2(
    Math.cos(rad(ramc)),
    -(Math.sin(rad(ramc)) * Math.cos(rad(eps)) + Math.tan(rad(lat)) * Math.sin(rad(eps))),
  ));
  return norm(tropical - swe.swe_get_ayanamsa_ut(jd));
}

const sunLongitude = (jd: number) => swe.swe_calc_ut(jd, swe.SE_SUN, FLAGS).longitude;

/** The moment when `years` dasha-years have passed since birth (negative = before birth). */
function jdAfterYears(birthJd: number, sunAtBirth: number, years: number): number {
  const target = norm(sunAtBirth + (years - Math.floor(years)) * 360);
  let jd = birthJd + years * SIDEREAL_YEAR_DAYS;
  for (let i = 0; i < 6; i++) {
    const diff = ((target - sunLongitude(jd) + 540) % 360) - 180; // shortest way round
    jd += diff / 0.9856; // the Sun moves about 0.9856° per day
  }
  return jd;
}

function vimshottari(moonLongitude: number, birthJd: number, todayJd: number, todayIso: string) {
  const nakIndex = Math.floor(norm(moonLongitude) / NAK_SPAN);
  const startIdx = nakIndex % 9;
  const elapsedFrac = (norm(moonLongitude) % NAK_SPAN) / NAK_SPAN;
  const first = DASHA[startIdx];
  const sunAtBirth = sunLongitude(birthJd);
  const at = (y: number) => jdAfterYears(birthJd, sunAtBirth, y);

  const mahadashas: Mahadasha[] = [];
  let current: { mahadasha: Period | null; antardasha: Period | null; nextAntardasha: Period | null } = {
    mahadasha: null,
    antardasha: null,
    nextAntardasha: null,
  };

  // The first mahadasha really started before birth; count from there. 9 mahadashas = one 120-year cycle, which
  // can end as early as about age 100. A 10th (the first of the next cycle, 1.3.0) makes the list always reach at
  // least 120 years after birth.
  let y = -elapsedFrac * first.years;
  for (let k = 0; k < MAHADASHA_COUNT; k++) {
    const md = DASHA[(startIdx + k) % 9];
    const mdStartJd = at(y);
    const mdEndJd = at(y + md.years);
    const antardashas: Period[] = [];
    let a = y;
    for (let j = 0; j < 9; j++) {
      const ad = DASHA[(startIdx + k + j) % 9];
      const aEnd = a + (md.years * ad.years) / 120;
      antardashas.push({ lord: ad.lord, start: jdToIso(at(a)), end: jdToIso(at(aEnd)) });
      a = aEnd;
    }
    const mdPeriod: Mahadasha = { lord: md.lord, start: jdToIso(mdStartJd), end: jdToIso(mdEndJd), antardashas };
    mahadashas.push(mdPeriod);

    if (current.mahadasha === null && todayJd >= mdStartJd && todayJd < mdEndJd) {
      const idx = antardashas.findIndex((p) => todayIso >= p.start && todayIso < p.end);
      const { antardashas: _omit, ...mdOnly } = mdPeriod;
      current = {
        mahadasha: mdOnly,
        antardasha: idx >= 0 ? antardashas[idx] : null,
        nextAntardasha: idx >= 0 && idx < 8 ? antardashas[idx + 1] : null,
      };
    }
    y += md.years;
  }
  // If the current antardasha is the last one, the next one is the first of the next mahadasha
  if (current.mahadasha && current.antardasha && current.nextAntardasha === null) {
    const mdIdx = mahadashas.findIndex((m) => m.start === current.mahadasha!.start);
    if (mdIdx >= 0 && mdIdx < mahadashas.length - 1) {
      current.nextAntardasha = mahadashas[mdIdx + 1].antardashas[0];
    }
  }

  return {
    birthLord: first.lord,
    balanceYears: (1 - elapsedFrac) * first.years,
    mahadashas,
    current: { asOf: todayIso, ...current },
  };
}

// ---------- Main calculation ----------

export function calculateChart(input: BirthInput): ChartResult {
  const utc = localToUtc(input.date, input.time, input.timezone, input.utcOffsetMinutes);
  const jd = julianDayUt(utc.utcMs);
  const ayanamsa = swe.swe_get_ayanamsa_ut(jd);

  const lagna = position(lagnaLongitude(jd, input.latitude, input.longitude));
  const houseOf = (signIndex: number) => ((signIndex - lagna.signIndex + 12) % 12) + 1;

  const planets: PlanetPosition[] = PLANETS.map((p) => {
    const r = swe.swe_calc_ut(jd, p.id, FLAGS);
    const pos = position(r.longitude);
    return { planet: p.name, ...pos, house: houseOf(pos.signIndex), retrograde: r.speed_long < 0, speed: r.speed_long };
  });
  const rahu = swe.swe_calc_ut(jd, swe.SE_MEAN_NODE, FLAGS);
  for (const [name, lon] of [["Rahu", rahu.longitude], ["Ketu", rahu.longitude + 180]] as const) {
    const pos = position(lon);
    planets.push({ planet: name, ...pos, house: houseOf(pos.signIndex), retrograde: null, speed: rahu.speed_long });
  }

  const houses = housesFor(lagna.signIndex, planets);
  const aspects = aspectsFor(planets);

  const todayIso = input.today ? `${input.today}T00:00:00.000Z` : new Date().toISOString();
  const todayJd = julianDayUt(Date.parse(todayIso));
  const moon = planets.find((p) => p.planet === "Moon")!;

  const year = Number(input.date.slice(0, 4));
  const needsTimeConfirmation = input.timezone === "Asia/Kolkata" && year < 1956 &&
    input.utcOffsetMinutes === undefined;

  return {
    engine: {
      name: "sitaro-engine",
      version: ENGINE_VERSION,
      ephemeris: "Swiss Ephemeris (Moshier)",
      ayanamsa: "Lahiri (SE_SIDM_LAHIRI_1940)",
      positions: "true geometric (SEFLG_TRUEPOS)",
      nodes: "mean",
      houses: "whole sign",
      aspects: "Parashari graha drishti (Rahu/Ketu not included)",
      dasha: "Vimshottari, true sidereal solar years (the 9 mahadashas + the first of the next cycle)",
      navamsa: "D9, Parashari (3°20' parts)",
      moonDay: "Moon every hour of the local birth day + 23:59",
      yogas: "Gajakesari, Budhaditya, Chandra-Mangal, Pancha Mahapurusha, Parashari Raj yoga + yogakaraka (basic rules)",
    },
    birth: {
      localDate: input.date,
      localTime: input.time,
      timezone: input.timezone,
      utcOffsetMinutes: utc.offsetMinutes,
      offsetSource: utc.offsetSource,
      utc: new Date(utc.utcMs).toISOString(),
      latitude: input.latitude,
      longitude: input.longitude,
      needsTimeConfirmation,
    },
    julianDayUt: jd,
    ayanamsaDegrees: ayanamsa,
    lagna,
    planets,
    houses,
    aspects,
    navamsa: navamsa(lagna.longitude, planets),
    moonDay: moonDayOf(moonThroughDay(input)),
    yogas: findYogas(planets, houses, aspects),
    vimshottari: vimshottari(moon.longitude, jd, todayJd, todayIso),
  };
}
