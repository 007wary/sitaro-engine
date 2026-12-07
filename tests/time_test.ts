// Time zone checks for old Indian births (Sitaro algorithm audit D61, part 3). Run: deno task test
//
// What the time zone database (IANA tzdata, Asia/Kolkata) gives, and what these tests hold on to:
//   before 1906-01-01           +5:21:10  Madras (railway) time
//   1906-01-01 .. 1941-09-30    +5:30     IST
//   1941-10-01 .. 1942-05-14    +6:30     war time
//   1942-05-15 .. 1942-08-31    +5:30
//   1942-09-01 .. 1945-10-14    +6:30     war time
//   from 1945-10-15             +5:30
// War time started at local midnight (00:00 -> 01:00, so 00:00-00:59 did not exist that night) and ended at
// midnight war time (back to 23:00 of the day before, so 23:00-23:59 on 14 May 1942 and 14 Oct 1945 happened
// twice; the engine then uses the second one, standard time).
// Bombay Time (+4:51, until 1955) and Calcutta Time (+5:53:20, until 1948) are not in the database: the app
// asks how the time was written and sends the city's local time as an override (DECISIONS.md D6, D13).

import { assertAlmostEquals, assertEquals } from "@std/assert";
import { calculateChart } from "../supabase/functions/_shared/engine.ts";
import { localToUtc } from "../supabase/functions/_shared/time.ts";

const offset = (date: string, time: string) => localToUtc(date, time, "Asia/Kolkata").offsetMinutes;
const utc = (date: string, time: string, override?: number) =>
  new Date(localToUtc(date, time, "Asia/Kolkata", override).utcMs).toISOString();

Deno.test("Z1-Z7: offsets for old Indian births", () => {
  assertEquals(offset("1942-09-01", "12:00"), 390); // Z1 war time (New Delhi, 1 Sep 1942)
  assertEquals(offset("1945-10-14", "12:00"), 390); // Z2 last full day of war time
  assertEquals(offset("1945-10-15", "12:00"), 330); // Z2 war time over
  assertEquals(offset("1950-01-01", "12:00"), 330); // Z3 Mumbai, if the user picks standard time
  assertEquals(offset("1950-01-01", "12:00"), 330); // Z4 Kolkata after 1948
  assertEquals(offset("1947-01-01", "12:00"), 330); // Z5 Kolkata, if the user picks standard time
  assertAlmostEquals(offset("1900-01-01", "12:00"), 321 + 10 / 60, 1e-9); // Z6 before 1906: Madras time
  assertEquals(offset("1960-01-01", "12:00"), 330); // Z7
});

Deno.test("Edge days: IST from 1906 and both war-time periods", () => {
  assertAlmostEquals(offset("1905-12-31", "23:59"), 321 + 10 / 60, 1e-9);
  assertEquals(offset("1906-01-01", "00:00"), 330);
  assertEquals(offset("1941-09-30", "23:59"), 330);
  assertEquals(offset("1941-10-01", "01:00"), 390);
  assertEquals(offset("1942-05-14", "22:59"), 390);
  assertEquals(offset("1942-05-15", "00:00"), 330);
  assertEquals(offset("1942-08-31", "23:59"), 330);
  assertEquals(offset("1942-09-01", "01:00"), 390);
  assertEquals(offset("1945-10-14", "22:59"), 390);
  assertEquals(offset("1945-10-15", "00:00"), 330);
});

Deno.test("Edge hours: the hour that happened twice uses standard time", () => {
  // 14 Oct 1945, 23:30 happened at 17:00 UTC (war time) and again at 18:00 UTC (standard time)
  assertEquals(utc("1945-10-14", "23:30"), "1945-10-14T18:00:00.000Z");
  assertEquals(utc("1942-05-14", "23:30"), "1942-05-14T18:00:00.000Z");
  // the minute before the repeated hour is still war time
  assertEquals(utc("1945-10-14", "22:59"), "1945-10-14T16:29:00.000Z");
});

Deno.test("Old local time override: Bombay and Calcutta", () => {
  // the app sends round(longitude * 4) minutes: Mumbai 72.8777 E -> 292, Kolkata 88.3639 E -> 353
  assertEquals(utc("1950-01-01", "12:00", 292), "1950-01-01T07:08:00.000Z");
  assertEquals(utc("1947-01-01", "12:00", 353), "1947-01-01T06:07:00.000Z");
  // in war time the override still wins (city clocks are not in the database)
  assertEquals(utc("1943-01-10", "09:00", 292), "1943-01-10T04:08:00.000Z");
});

Deno.test("needsTimeConfirmation: India before 1956 without an override", () => {
  const base = { time: "12:00", latitude: 19.076, longitude: 72.8777, timezone: "Asia/Kolkata", today: "2026-12-07" };
  assertEquals(calculateChart({ ...base, date: "1955-12-31" }).birth.needsTimeConfirmation, true);
  assertEquals(calculateChart({ ...base, date: "1956-01-01" }).birth.needsTimeConfirmation, false);
  assertEquals(calculateChart({ ...base, date: "1950-01-01", utcOffsetMinutes: 292 }).birth.needsTimeConfirmation, false);
  assertEquals(
    calculateChart({ ...base, date: "1950-01-01", timezone: "Europe/London", latitude: 51.5, longitude: -0.12 })
      .birth.needsTimeConfirmation,
    false,
  );
});
