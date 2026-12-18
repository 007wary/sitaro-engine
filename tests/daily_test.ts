// Tests for the daily functions "sky" and "panchang". Run: deno task test
//
// Panchang reference: Drik Panchang day pages (fetched 2026-11-22) for New Delhi, Guwahati and Mumbai.
// Our times must be within 2 minutes (sunrise/sunset, Rahu Kaal, Abhijit, nakshatra and yoga are mostly
// within 1 minute; tithi and karana come out about 1.5 minutes later than Drik).

import { assert, assertEquals } from "@std/assert";
import { calculatePanchang } from "../supabase/functions/_shared/panchang.ts";
import { calculateSky } from "../supabase/functions/_shared/sky.ts";
import { calculateChart } from "../supabase/functions/_shared/engine.ts";
import { validatePanchangInput, validateSkyInput } from "../supabase/functions/_shared/validate_daily.ts";

const PLACES = {
  Delhi: { latitude: 28.6139, longitude: 77.209 },
  Guwahati: { latitude: 26.1445, longitude: 91.7362 },
  Mumbai: { latitude: 19.076, longitude: 72.8777 },
};
const panchang = (date: string, city: keyof typeof PLACES) =>
  calculatePanchang({ date, ...PLACES[city], timezone: "Asia/Kolkata" });

/** Minutes between our moment (UTC ISO) and a Drik "HH:MM" India time on the same India date. */
function minutesOff(utc: string, drikHHMM: string): number {
  const ours = (Date.parse(utc) / 60_000 + 330) % 1440;
  const [h, m] = drikHHMM.split(":").map(Number);
  let diff = ours - (h * 60 + m);
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return Math.abs(diff);
}
function near(utc: string, drik: string, label: string, max = 2) {
  const off = minutesOff(utc, drik);
  assert(off <= max, `${label}: ${off.toFixed(1)} min from Drik Panchang (${drik})`);
}

// ---------- Panchang vs Drik Panchang ----------
Deno.test("Panchang Delhi 25 Nov 2026 matches Drik Panchang", () => {
  const p = panchang("2026-11-25", "Delhi");
  assertEquals(p.weekday.name, "Wednesday");
  near(p.sunrise.utc, "06:52", "sunrise");
  near(p.sunset.utc, "17:24", "sunset");
  assertEquals([p.tithi[0].paksha, p.tithi[0].name, p.tithi[1].name], ["Krishna", "Pratipada", "Dwitiya"]);
  near(p.tithi[0].ends.utc, "16:50", "tithi");
  assertEquals([p.nakshatra[0].name, p.nakshatra[1].name], ["Rohini", "Mrigashira"]);
  near(p.nakshatra[0].ends.utc, "20:36", "nakshatra");
  assertEquals([p.yoga[0].name, p.yoga[1].name], ["Shiva", "Siddha"]);
  near(p.yoga[0].ends.utc, "12:00", "yoga");
  assertEquals(p.karana.map((k) => k.name), ["Kaulava", "Taitila", "Garaja"]);
  near(p.karana[0].ends.utc, "16:50", "karana 1");
  near(p.karana[1].ends.utc, "03:02", "karana 2");
  near(p.rahuKaal.start.utc, "12:08", "Rahu Kaal start");
  near(p.rahuKaal.end.utc, "13:27", "Rahu Kaal end");
  assertEquals(p.abhijit, null); // Wednesday
});

Deno.test("Panchang Delhi 2 Dec 2026 matches Drik Panchang", () => {
  const p = panchang("2026-12-02", "Delhi");
  near(p.sunrise.utc, "06:57", "sunrise");
  near(p.sunset.utc, "17:24", "sunset");
  assertEquals([p.tithi[0].name, p.tithi[1].name], ["Navami", "Dashami"]);
  near(p.tithi[0].ends.utc, "22:51", "tithi");
  assertEquals(p.nakshatra[0].name, "Purva Phalguni");
  near(p.nakshatra[0].ends.utc, "08:55", "nakshatra");
  assertEquals(p.yoga[0].name, "Vishkambha");
  near(p.yoga[0].ends.utc, "10:32", "yoga");
  assertEquals(p.karana.map((k) => k.name), ["Taitila", "Garaja", "Vanija"]);
  near(p.karana[0].ends.utc, "10:58", "karana 1");
  near(p.karana[1].ends.utc, "22:51", "karana 2");
  near(p.rahuKaal.start.utc, "12:10", "Rahu Kaal start");
  near(p.rahuKaal.end.utc, "13:29", "Rahu Kaal end");
});

Deno.test("Panchang 10 Dec 2026 (Thursday) matches Drik Panchang in Delhi, Guwahati and Mumbai", () => {
  const drik = {
    Delhi: { rise: "07:03", set: "17:25", rahu: ["13:32", "14:49"], abhijit: ["11:53", "12:35"] },
    Guwahati: { rise: "06:00", set: "16:32", rahu: ["12:35", "13:54"], abhijit: ["10:55", "11:37"] },
    Mumbai: { rise: "07:01", set: "18:02", rahu: ["13:54", "15:16"], abhijit: ["12:09", "12:53"] },
  };
  for (const city of ["Delhi", "Guwahati", "Mumbai"] as const) {
    const p = panchang("2026-12-10", city);
    const d = drik[city];
    assertEquals(p.weekday.name, "Thursday");
    near(p.sunrise.utc, d.rise, `${city} sunrise`);
    near(p.sunset.utc, d.set, `${city} sunset`);
    near(p.rahuKaal.start.utc, d.rahu[0], `${city} Rahu Kaal start`);
    near(p.rahuKaal.end.utc, d.rahu[1], `${city} Rahu Kaal end`);
    near(p.abhijit!.start.utc, d.abhijit[0], `${city} Abhijit start`);
    near(p.abhijit!.end.utc, d.abhijit[1], `${city} Abhijit end`);
    // These do not depend on the place
    assertEquals([p.tithi[0].paksha, p.tithi[0].name], ["Shukla", "Pratipada"]);
    near(p.tithi[0].ends.utc, "08:45", `${city} tithi`);
    assertEquals(p.nakshatra[0].name, "Mula");
    near(p.nakshatra[0].ends.utc, "23:58", `${city} nakshatra`);
    assertEquals(p.yoga[0].name, "Shula");
    near(p.yoga[0].ends.utc, "09:24", `${city} yoga`);
    assertEquals(p.karana.map((k) => k.name), ["Bava", "Balava", "Kaulava"]);
    near(p.karana[1].ends.utc, "22:03", `${city} karana 2`);
  }
});

// ---------- Algorithm audit (Sitaro D61, 2026-12-08): six more days read from Drik Panchang ----------
const BHUJ = { latitude: 23.254, longitude: 69.6693 };

Deno.test("Audit P1: Guwahati 21 Jun 2026 (far east, earliest sunrise)", () => {
  const p = panchang("2026-06-21", "Guwahati");
  near(p.sunrise.utc, "04:31", "sunrise");
  near(p.sunset.utc, "18:18", "sunset");
  assertEquals([p.tithi[0].paksha, p.tithi[0].name], ["Shukla", "Saptami"]);
  near(p.tithi[0].ends.utc, "15:20", "tithi");
  assertEquals(p.nakshatra[0].name, "Purva Phalguni");
  near(p.nakshatra[0].ends.utc, "09:31", "nakshatra");
  assertEquals(p.yoga[0].name, "Siddhi");
  near(p.yoga[0].ends.utc, "11:21", "yoga");
  assertEquals(p.karana[0].name, "Vanija");
  near(p.karana[0].ends.utc, "15:20", "karana");
  near(p.rahuKaal.start.utc, "16:35", "Rahu Kaal start");
  near(p.rahuKaal.end.utc, "18:18", "Rahu Kaal end");
  near(p.abhijit!.start.utc, "10:57", "Abhijit start");
  near(p.abhijit!.end.utc, "11:52", "Abhijit end");
});

Deno.test("Audit P2: Bhuj 21 Dec 2026 (far west, latest sunrise)", () => {
  const p = calculatePanchang({ date: "2026-12-21", ...BHUJ, timezone: "Asia/Kolkata" });
  near(p.sunrise.utc, "07:28", "sunrise");
  near(p.sunset.utc, "18:11", "sunset");
  assertEquals([p.tithi[0].paksha, p.tithi[0].name, p.tithi[1].name], ["Shukla", "Dwadashi", "Trayodashi"]);
  near(p.tithi[0].ends.utc, "17:36", "tithi");
  assertEquals([p.nakshatra[0].name, p.nakshatra[1].name], ["Bharani", "Krittika"]);
  near(p.nakshatra[0].ends.utc, "13:08", "nakshatra");
  assertEquals(p.yoga[0].name, "Siddha");
  near(p.yoga[0].ends.utc, "01:32", "yoga (next day)");
  assertEquals(p.karana[0].name, "Balava");
  near(p.karana[0].ends.utc, "17:36", "karana");
  near(p.rahuKaal.start.utc, "08:49", "Rahu Kaal start");
  near(p.rahuKaal.end.utc, "10:09", "Rahu Kaal end");
  near(p.abhijit!.start.utc, "12:28", "Abhijit start");
  near(p.abhijit!.end.utc, "13:11", "Abhijit end");
});

Deno.test("Audit P3: Delhi 2 Sep 2026 – two tithis end between sunrises (skipped tithi), Wednesday", () => {
  const p = panchang("2026-09-02", "Delhi");
  near(p.sunrise.utc, "05:59", "sunrise");
  near(p.sunset.utc, "18:42", "sunset");
  assertEquals(p.tithi.map((t) => `${t.paksha} ${t.name}`), ["Krishna Panchami", "Krishna Shashthi", "Krishna Saptami"]);
  near(p.tithi[0].ends.utc, "06:12", "Panchami ends");
  near(p.tithi[1].ends.utc, "04:25", "Shashthi ends (next day)");
  assertEquals(p.nakshatra[0].name, "Bharani");
  near(p.nakshatra[0].ends.utc, "01:43", "nakshatra (next day)");
  assertEquals(p.yoga[0].name, "Dhruva");
  near(p.yoga[0].ends.utc, "21:12", "yoga");
  near(p.rahuKaal.start.utc, "12:21", "Rahu Kaal start");
  near(p.rahuKaal.end.utc, "13:56", "Rahu Kaal end");
  assertEquals(p.abhijit, null);
});

Deno.test("Audit P4: Delhi 17–18 Oct 2026 – Shukla Saptami at both sunrises (repeated tithi)", () => {
  const a = panchang("2026-10-17", "Delhi");
  near(a.sunrise.utc, "06:23", "17 Oct sunrise");
  near(a.sunset.utc, "17:50", "17 Oct sunset");
  assertEquals(a.tithi.map((t) => `${t.paksha} ${t.name}`), ["Shukla Saptami"]); // "upto full night"
  assertEquals(a.tithi[0].ends.date, "2026-10-18");
  assertEquals([a.nakshatra[0].name, a.nakshatra[1].name], ["Mula", "Purva Ashadha"]);
  near(a.nakshatra[0].ends.utc, "09:47", "17 Oct nakshatra");
  assertEquals(a.yoga[0].name, "Atiganda");
  near(a.yoga[0].ends.utc, "23:03", "17 Oct yoga");
  assertEquals(a.karana[0].name, "Garaja");
  near(a.karana[0].ends.utc, "19:11", "17 Oct karana");
  near(a.rahuKaal.start.utc, "09:15", "17 Oct Rahu Kaal start");
  near(a.rahuKaal.end.utc, "10:40", "17 Oct Rahu Kaal end");
  near(a.abhijit!.start.utc, "11:43", "17 Oct Abhijit start");
  near(a.abhijit!.end.utc, "12:29", "17 Oct Abhijit end");

  const b = panchang("2026-10-18", "Delhi");
  near(b.sunrise.utc, "06:24", "18 Oct sunrise");
  near(b.sunset.utc, "17:49", "18 Oct sunset");
  assertEquals([b.tithi[0].name, b.tithi[1].name], ["Saptami", "Ashtami"]);
  near(b.tithi[0].ends.utc, "08:27", "18 Oct Saptami ends");
  assertEquals(b.tithi[0].ends.utc, a.tithi[0].ends.utc); // the same tithi seen from both days
  assertEquals(b.nakshatra[0].name, "Purva Ashadha");
  near(b.nakshatra[0].ends.utc, "12:49", "18 Oct nakshatra");
  assertEquals(b.yoga[0].name, "Sukarma");
  near(b.yoga[0].ends.utc, "23:56", "18 Oct yoga");
});

Deno.test("Audit P5: Delhi Amavasya 11 Sep 2026 and Purnima 26 Sep 2026 – the paksha changes", () => {
  const a = panchang("2026-09-11", "Delhi");
  near(a.sunrise.utc, "06:04", "11 Sep sunrise");
  near(a.sunset.utc, "18:31", "11 Sep sunset");
  assertEquals(a.tithi.slice(0, 2).map((t) => `${t.paksha} ${t.name}`), ["Krishna Amavasya", "Shukla Pratipada"]);
  near(a.tithi[0].ends.utc, "08:56", "Amavasya ends");
  assertEquals(a.karana.slice(0, 3).map((k) => k.name), ["Naga", "Kimstughna", "Bava"]);
  near(a.karana[0].ends.utc, "08:56", "Naga ends");
  near(a.karana[1].ends.utc, "20:17", "Kimstughna ends");
  assertEquals(a.nakshatra[0].name, "Purva Phalguni");
  near(a.nakshatra[0].ends.utc, "13:16", "11 Sep nakshatra");
  assertEquals(a.yoga[0].name, "Sadhya");
  near(a.yoga[0].ends.utc, "17:02", "11 Sep yoga");
  near(a.rahuKaal.start.utc, "10:44", "11 Sep Rahu Kaal start");
  near(a.rahuKaal.end.utc, "12:18", "11 Sep Rahu Kaal end");

  const b = panchang("2026-09-26", "Delhi");
  near(b.sunrise.utc, "06:11", "26 Sep sunrise");
  near(b.sunset.utc, "18:13", "26 Sep sunset");
  assertEquals(b.tithi.slice(0, 2).map((t) => `${t.paksha} ${t.name}`), ["Shukla Purnima", "Krishna Pratipada"]);
  near(b.tithi[0].ends.utc, "22:18", "Purnima ends");
  assertEquals(b.karana.slice(0, 3).map((k) => k.name), ["Vishti", "Bava", "Balava"]);
  near(b.karana[0].ends.utc, "10:46", "Vishti ends");
  near(b.karana[1].ends.utc, "22:18", "Bava ends");
  assertEquals(b.nakshatra[0].name, "Purva Bhadrapada");
  near(b.nakshatra[0].ends.utc, "11:32", "26 Sep nakshatra");
  assertEquals(b.yoga[0].name, "Ganda");
  near(b.yoga[0].ends.utc, "13:17", "26 Sep yoga");
  near(b.rahuKaal.start.utc, "09:12", "26 Sep Rahu Kaal start");
  near(b.rahuKaal.end.utc, "10:42", "26 Sep Rahu Kaal end");
});

Deno.test("Audit P6: Delhi 9 Dec 2026 – one tithi all day, Wednesday", () => {
  const p = panchang("2026-12-09", "Delhi");
  near(p.sunrise.utc, "07:02", "sunrise");
  near(p.sunset.utc, "17:25", "sunset");
  assertEquals(p.tithi.map((t) => `${t.paksha} ${t.name}`), ["Shukla Pratipada"]); // "upto full night"
  assertEquals([p.nakshatra[0].name, p.nakshatra[1].name], ["Jyeshtha", "Mula"]);
  near(p.nakshatra[0].ends.utc, "21:00", "nakshatra");
  assertEquals([p.yoga[0].name, p.yoga[1].name], ["Dhriti", "Shula"]);
  near(p.yoga[0].ends.utc, "08:40", "yoga");
  assertEquals(p.karana.map((k) => k.name), ["Kimstughna", "Bava"]);
  near(p.karana[0].ends.utc, "19:31", "karana");
  near(p.rahuKaal.start.utc, "12:13", "Rahu Kaal start");
  near(p.rahuKaal.end.utc, "13:31", "Rahu Kaal end");
  assertEquals(p.abhijit, null);
});

Deno.test("Panchang: end times carry their own date; segments run in order up to the next sunrise", () => {
  const p = panchang("2026-12-10", "Delhi");
  assertEquals(p.nakshatra[1].name, "Purva Ashadha");
  assertEquals(p.nakshatra[1].ends.date, "2026-12-12"); // ends two days later
  for (const list of [p.tithi, p.nakshatra, p.yoga, p.karana]) {
    for (let i = 1; i < list.length; i++) assert(list[i].ends.utc > list[i - 1].ends.utc);
    assert(list[list.length - 1].ends.utc >= p.nextSunrise.utc);
    if (list.length > 1) assert(list[list.length - 2].ends.utc < p.nextSunrise.utc);
  }
  assert(p.sunrise.utc < p.sunset.utc && p.sunset.utc < p.nextSunrise.utc);
});

Deno.test("Panchang leaves the birth-chart ayanamsa unchanged (T4 still matches Jagannatha Hora)", () => {
  panchang("2026-12-10", "Delhi");
  const t4 = calculateChart({
    date: "1975-11-05", time: "22:15:19", latitude: 26 + 8 / 60 + 40 / 3600, longitude: 91 + 44 / 60 + 10 / 3600,
    timezone: "Asia/Kolkata", today: "2026-11-20",
  });
  const moon = t4.planets.find((p) => p.planet === "Moon")!;
  const jhMoon = (7 * 30 + 18) * 3600 + 6 * 60 + 31.63;
  assert(Math.abs(moon.longitude * 3600 - jhMoon) < 5, "Moon moved: the ayanamsa was not switched back");
});

// ---------- Sky ----------
Deno.test("Sky 2 Dec 2026: Moon into Virgo at 14:58, Mercury into Scorpio at 17:03, Saturn retrograde", () => {
  const s = calculateSky("2026-12-02");
  assertEquals(s.planets.map((p) => p.planet), ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"]);
  assertEquals(s.planets.find((p) => p.planet === "Moon")!.sign, "Leo");
  assertEquals(s.planets.find((p) => p.planet === "Saturn")!.retrograde, true);
  assertEquals(s.planets.find((p) => p.planet === "Rahu")!.retrograde, null);
  assertEquals(s.signChanges.map((c) => `${c.planet}>${c.toSign}@${c.at}`), ["Moon>Virgo@14:58", "Mercury>Scorpio@17:03"]);
});

Deno.test("Sky 5 Dec 2026: Rahu and Ketu change sign after midnight", () => {
  const s = calculateSky("2026-12-05");
  const rahu = s.signChanges.find((c) => c.planet === "Rahu")!;
  assertEquals([rahu.toSign, rahu.afterMidnight], ["Capricorn", true]);
  const sky = calculateSky("2026-11-25");
  assertEquals(sky.signChanges.length, 0);
});

// ---------- Input checks ----------
Deno.test("Daily input checks", () => {
  assert(validateSkyInput({ date: "2026-12-02" }).ok);
  assert(!validateSkyInput({ date: "2026-02-30" }).ok);
  assert(!validateSkyInput({}).ok);
  const ok = { date: "2026-12-10", latitude: 28.6, longitude: 77.2, timezone: "Asia/Kolkata" };
  assert(validatePanchangInput(ok).ok);
  assert(!validatePanchangInput({ ...ok, latitude: 70 }).ok);
  assert(!validatePanchangInput({ ...ok, longitude: "77" }).ok);
  assert(!validatePanchangInput({ ...ok, timezone: "India/Delhi" }).ok);
});

// ---------- Choghadiya, Hora, special days (R3) ----------
// Weekday tables as printed in every Panchang (day and night start, Sunday..Saturday).
const CHOG_DAY_START = ["Udveg", "Amrit", "Rog", "Labh", "Shubh", "Char", "Kaal"];
const CHOG_NIGHT_START = ["Shubh", "Char", "Kaal", "Udveg", "Amrit", "Rog", "Labh"];
const HORA_FIRST = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"];

Deno.test("Choghadiya: weekday starts, full Sunday rows, 8 joined parts from sunrise to the next sunrise", () => {
  // 13–19 Dec 2026 = Sunday..Saturday
  for (let d = 0; d < 7; d++) {
    const p = panchang(`2026-12-${13 + d}`, "Delhi");
    assertEquals(p.weekday.index, d);
    const { day, night } = p.choghadiya;
    assertEquals([day.length, night.length], [8, 8]);
    assertEquals(day[0].name, CHOG_DAY_START[d]);
    assertEquals(day[7].name, CHOG_DAY_START[d]); // the 8th = the 1st
    assertEquals(night[0].name, CHOG_NIGHT_START[d]);
    assertEquals(night[7].name, CHOG_NIGHT_START[d]);
    assertEquals(day[0].start.utc, p.sunrise.utc);
    assertEquals(day[7].end.utc, p.sunset.utc);
    assertEquals(night[0].start.utc, p.sunset.utc);
    assertEquals(night[7].end.utc, p.nextSunrise.utc);
    for (const part of [...day, ...night]) {
      const want = ["Amrit", "Shubh", "Labh"].includes(part.name) ? "good" : part.name === "Char" ? "neutral" : "avoid";
      assertEquals(part.quality, want, part.name);
    }
  }
  const sun = panchang("2026-12-13", "Delhi").choghadiya;
  assertEquals(sun.day.map((c) => c.name), ["Udveg", "Char", "Labh", "Amrit", "Kaal", "Shubh", "Rog", "Udveg"]);
  assertEquals(sun.night.map((c) => c.name), ["Shubh", "Amrit", "Char", "Rog", "Kaal", "Labh", "Udveg", "Shubh"]);
});

Deno.test("Hora: 24 parts, first = weekday lord, planetary order, night continues the day", () => {
  const order = ["Sun", "Venus", "Mercury", "Moon", "Saturn", "Jupiter", "Mars"];
  for (let d = 0; d < 7; d++) {
    const p = panchang(`2026-12-${13 + d}`, "Guwahati");
    assertEquals(p.hora.length, 24);
    assertEquals(p.hora[0].planet, HORA_FIRST[d]);
    for (let i = 1; i < 24; i++) {
      assertEquals(order.indexOf(p.hora[i].planet), (order.indexOf(p.hora[i - 1].planet) + 1) % 7);
      assertEquals(p.hora[i].start.utc, p.hora[i - 1].end.utc);
    }
    assertEquals(p.hora[0].start.utc, p.sunrise.utc);
    assertEquals(p.hora[12].start.utc, p.sunset.utc);
    assertEquals(p.hora[23].end.utc, p.nextSunrise.utc);
  }
});

Deno.test("Special days: Delhi Amavasya 11 Sep and Purnima 26 Sep 2026 (audit P5) at sunrise", () => {
  const p = panchang("2026-09-01", "Delhi");
  const list = p.specialDays.map((s) => `${s.date} ${s.kind} ${s.paksha} ${s.atSunrise}`);
  assert(list.includes("2026-09-11 amavasya Krishna true"), list.join(", "));
  assert(list.includes("2026-09-26 purnima Shukla true"), list.join(", "));
  assertEquals(p.specialDays.filter((s) => s.kind === "ekadashi").length, 2);
  for (const s of p.specialDays) assert(s.date >= "2026-09-01" && s.date <= "2026-09-30");
});

Deno.test("Special days: a Purnima that covers no sunrise is listed on the day it falls in (Delhi, Dec 2026)", () => {
  const delhi = panchang("2026-12-17", "Delhi").specialDays;
  const guwahati = panchang("2026-12-17", "Guwahati").specialDays;
  const pd = delhi.find((s) => s.kind === "purnima")!;
  const pg = guwahati.find((s) => s.kind === "purnima")!;
  // Ends 06:58 IST on 24 Dec: after Guwahati's sunrise, before Delhi's
  assertEquals([pd.date, pd.atSunrise], ["2026-12-23", false]);
  assertEquals([pg.date, pg.atSunrise], ["2026-12-24", true]);
  assertEquals(pd.ends.local, pg.ends.local); // same moment (to the minute; seconds differ by the search)
  // The same Ekadashi everywhere
  assertEquals(delhi.find((s) => s.kind === "ekadashi")!.date, "2026-12-20");
  // Sorted by date, none twice
  const keys = delhi.map((s) => s.date + s.kind);
  assertEquals(keys, [...keys].sort());
  assertEquals(new Set(keys).size, keys.length);
});

// ---------- R3 readings from Drik Panchang (the user, 17 Dec 2026) ----------
const DRIK_CHOG: Record<string, { day: string[]; night: string[] }> = {
  "Delhi 2026-12-19": {
    day: ["07:09", "08:26", "09:43", "11:01", "12:18", "13:36", "14:53", "16:10"],
    night: ["17:28", "19:10", "20:53", "22:36", "00:18", "02:01", "03:44", "05:26"],
  },
  "Guwahati 2026-12-19": {
    day: ["06:05", "07:24", "08:43", "10:01", "11:20", "12:39", "13:58", "15:16"],
    night: ["16:35", "18:16", "19:58", "21:39", "23:20", "01:02", "02:43", "04:24"],
  },
  "Guwahati 2026-12-20": {
    day: ["06:06", "07:24", "08:43", "10:02", "11:21", "12:39", "13:58", "15:17"],
    night: ["16:36", "18:17", "19:58", "21:40", "23:21", "01:02", "02:43", "04:25"],
  },
  "Guwahati 2026-12-21": {
    day: ["06:06", "07:25", "08:44", "10:02", "11:21", "12:40", "13:59", "15:17"],
    night: ["16:36", "18:17", "19:59", "21:40", "23:21", "01:03", "02:44", "04:25"],
  },
};

Deno.test("R3 Drik: Choghadiya start times in Delhi and Guwahati, 19–21 Dec 2026 (within 2 min)", () => {
  for (const [key, want] of Object.entries(DRIK_CHOG)) {
    const [city, date] = key.split(" ") as [keyof typeof PLACES, string];
    const { day, night } = panchang(date, city).choghadiya;
    day.forEach((c, i) => near(c.start.utc, want.day[i], `${key} day ${i + 1} ${c.name}`));
    night.forEach((c, i) => near(c.start.utc, want.night[i], `${key} night ${i + 1} ${c.name}`));
  }
});

Deno.test("R3 Drik: Hora Guwahati 19 Dec 2026 – planets and start times (within 2 min)", () => {
  const drik = [
    ["Saturn", "06:05"], ["Jupiter", "06:58"], ["Mars", "07:50"], ["Sun", "08:43"], ["Venus", "09:35"],
    ["Mercury", "10:28"], ["Moon", "11:20"], ["Saturn", "12:13"], ["Jupiter", "13:05"], ["Mars", "13:58"],
    ["Sun", "14:50"], ["Venus", "15:43"], ["Mercury", "16:35"], ["Moon", "17:43"], ["Saturn", "18:50"],
    ["Jupiter", "19:58"], ["Mars", "21:05"], ["Sun", "22:13"], ["Venus", "23:20"], ["Mercury", "00:28"],
    ["Moon", "01:35"], ["Saturn", "02:43"], ["Jupiter", "03:50"], ["Mars", "04:58"],
  ];
  const hora = panchang("2026-12-19", "Guwahati").hora;
  hora.forEach((h, i) => {
    assertEquals(h.planet, drik[i][0], `hora ${i + 1}`);
    near(h.start.utc, drik[i][1], `hora ${i + 1} ${h.planet}`);
  });
});

Deno.test("R3 Drik: Ekadashi, Purnima, Amavasya dates and end times (Dec 2026 – Apr 2027)", () => {
  const find = (from: string, city: keyof typeof PLACES, kind: string, date: string) => {
    const s = panchang(from, city).specialDays.find((d) => d.kind === kind && d.date === date);
    assert(s, `${city} ${kind} ${date} not listed`);
    return s!;
  };
  // Drik: Mokshada Ekadashi 20 Dec, ends 20:14
  near(find("2026-12-17", "Guwahati", "ekadashi", "2026-12-20").ends.utc, "20:14", "Ekadashi 20 Dec");
  // Drik: Margashirsha Purnima 23 Dec in Delhi, 24 Dec in Guwahati; ends 06:57 on 24 Dec
  const pd = find("2026-12-17", "Delhi", "purnima", "2026-12-23");
  const pg = find("2026-12-17", "Guwahati", "purnima", "2026-12-24");
  assertEquals([pd.atSunrise, pg.atSunrise], [false, true]);
  near(pd.ends.utc, "06:57", "Purnima end");
  // Drik: Saphala Ekadashi 3 Jan 2027, ends 16:08; Pausha Amavasya 7 Jan, ends 01:53 on 8 Jan
  near(find("2026-12-20", "Guwahati", "ekadashi", "2027-01-03").ends.utc, "16:08", "Ekadashi 3 Jan");
  near(find("2026-12-20", "Guwahati", "amavasya", "2027-01-07").ends.utc, "01:53", "Amavasya 7 Jan");
  // Drik (Guwahati): Chaitra Amavasya 7 Apr 2027, ends 05:20 – just after sunrise, so 7 Apr (not 6 Apr)
  near(find("2027-03-25", "Guwahati", "amavasya", "2027-04-07").ends.utc, "05:20", "Amavasya 7 Apr");
});
