# sitaro-engine

[![Tests](https://github.com/007wary/sitaro-engine/actions/workflows/test.yml/badge.svg)](https://github.com/007wary/sitaro-engine/actions/workflows/test.yml)

The open-source astrology calculation engine behind **Sitaro: AI Kundli & Astrology** (Android, by Wary Digital).
It runs as Supabase Edge Functions: `chart` turns birth details into a Vedic (sidereal) birth chart, `sky` gives the day's planet positions for the daily horoscope, `panchang` gives the day's Panchang for a place, and `match` gives Kundli matching (Ashtakoota) for two people.

This repository is public because it uses the [Swiss Ephemeris](https://www.astro.com/swisseph/), which is licensed under the GNU Affero General Public License v3. The engine is published under the same licence (see `LICENSE`). The Sitaro app itself, its AI prompts and its other server functions are separate programs that only call this engine over the network.

## What it calculates

| Item | Method |
|---|---|
| Planet positions | Swiss Ephemeris, built-in Moshier ephemeris, true geometric positions |
| Ayanamsa | Lahiri (`SE_SIDM_LAHIRI_1940`) |
| Rahu / Ketu | Mean nodes |
| Lagna (ascendant) | Standard formula from local sidereal time and true obliquity |
| Houses | Whole-sign houses, with house lords |
| Nakshatra | Nakshatra, pada and nakshatra lord for the Lagna and every planet |
| Aspects | Parashari graha drishti (7th for all; Mars 4/8, Jupiter 5/9, Saturn 3/10). Rahu/Ketu aspects not included. |
| Dasha | Vimshottari: all 9 mahadashas with antardashas, plus the first mahadasha of the next cycle (since 1.3.0, so the list always reaches at least 120 years after birth), using true sidereal solar years; current and next period |
| Navamsa (D9) | Parashari: each sign split into nine 3°20' parts, counted on from Aries (the same as the nakshatra pada); sign of the Lagna and every planet, houses counted from the D9 Lagna (since 1.1.0) |
| Moon through the birth day | `moonDay`: the Moon every hour of the local birth day (00:00 … 23:00) and at 23:59 – every sign and nakshatra seen, and whether each stayed the same all day. Always included; useful when the birth time is unknown (since 1.4.0) |
| Yogas | `yogas`: five classical yogas with their basic rules (see below), since 1.4.0 |
| Time zones | IANA time zone database (includes India's 1941–45 war time). For births in India before 1956 the result is flagged `needsTimeConfirmation`, and the caller may send its own `utcOffsetMinutes`. |

These settings were chosen to match the free reference software Jagannatha Hora. On the test chart in `tests/` every planet and the Lagna agree within 5 arc-seconds, and the dasha dates fall on the same day.

## Request and response

`POST /functions/v1/chart` with a JSON body:

```json
{
  "date": "1975-11-05",
  "time": "22:15:19",
  "latitude": 26.1444,
  "longitude": 91.7361,
  "timezone": "Asia/Kolkata",
  "utcOffsetMinutes": 330,
  "today": "2026-11-20"
}
```

`utcOffsetMinutes` and `today` are optional. The response is described by `ChartResult` in `supabase/functions/_shared/engine.ts`.

The function stores nothing and never logs birth details.

## Daily functions

### `sky`

`POST /functions/v1/sky` with `{ "date": "2026-12-02" }` returns the 9 planets (sidereal sign, nakshatra, retrograde) at **06:00 India time** on that date, and every planet that moves into another sign before 06:00 the next day, to the minute. Same settings as `chart`. Described by `SkyResult` in `supabase/functions/_shared/sky.ts`.

Since 1.3.0 it also returns `slowPlanets`: Jupiter, Saturn, Rahu and Ketu, each with the India date it entered its present sign (looking back up to 3 years) and every sign change in the next 3 years, found to the minute. A retrograde Jupiter or Saturn can leave a sign and enter it again; every crossing is listed.

### `panchang`

`POST /functions/v1/panchang` with `{ "date": "2026-12-10", "latitude": 28.61, "longitude": 77.21, "timezone": "Asia/Kolkata" }` returns:

| Item | Method |
|---|---|
| Sunrise, sunset, next sunrise | Own calculation (this Swiss Ephemeris build has no rise/set function): the Sun's centre 0.8333° below the horizon, from its apparent right ascension and declination and local sidereal time |
| Tithi (with paksha) | Moon − Sun in 12° steps |
| Nakshatra | The Moon's nakshatra |
| Yoga | Sun + Moon in 13°20' steps |
| Karana | Half tithis (Kimstughna, Bava…Vishti ×8, Shakuni, Chatushpada, Naga) |
| Vara | Weekday of the date |
| Rahu Kaal | Daytime split into 8 parts, part by weekday |
| Abhijit muhurat | 8th of 15 parts of the daytime; none on Wednesday (tradition) |

Tithi, nakshatra, yoga and karana are listed from sunrise to the next sunrise, each with its end time (local time, its own date, and UTC). The Panchang uses standard Lahiri (`SE_SIDM_LAHIRI`) with apparent positions, as India's Rashtriya Panchang and Drik Panchang do; `chart` keeps `SE_SIDM_LAHIRI_1940` with true positions to match Jagannatha Hora. Compared with Drik Panchang for three dates and three cities (`tests/daily_test.ts`), every time is within 2 minutes (most within 1). Described by `PanchangResult` in `supabase/functions/_shared/panchang.ts`. Places beyond 60° latitude are not supported.

Neither function stores anything or logs the request.

## Kundli matching: `match` (since 1.2.0)

`POST /functions/v1/match` with two people, each in the same format as `chart` plus `timeKnown`:

```json
{
  "bride": { "date": "1986-12-03", "time": "12:00", "latitude": 28.6139, "longitude": 77.209, "timezone": "Asia/Kolkata", "timeKnown": true },
  "groom": { "date": "1987-12-24", "latitude": 28.6139, "longitude": 77.209, "timezone": "Asia/Kolkata", "timeKnown": false }
}
```

| Item | Method |
|---|---|
| System | Ashtakoota (North Indian guna milan), 36 points, from each person's Moon sign and nakshatra |
| Kootas | Varna 1, Vashya 2 (Sagittarius and Capricorn split at 15°), Tara 3 (counted both ways; remainders 3, 5, 7 give 0), Yoni 4 (14 animals), Graha Maitri 5 (sign lords), Gana 6, Bhakoot 7 (2/12, 5/9, 6/8 give 0), Nadi 8 |
| Mangal check | Mars in house 1, 2, 4, 7, 8 or 12, counted from the Lagna and from the Moon; reported as facts only, not added to the score. No cancellation rules |
| Unknown birth time | The Moon is checked every hour of the birth day and at 23:59; the result lists every Moon sign + nakshatra seen and the lowest and highest possible total. No Mangal check from the Lagna |

The tables are the standard North Indian ones as used by Drik Panchang's Kundali Milan: every koota matches it on 6 test pairs in `tests/match_test.ts` (Drik Panchang leaves the half point out of its total; `total` here is the real sum). PyJHora (an open-source port of Jagannatha Hora) was the starting point; it reads the Gana table the other way round and differs in two Yoni cells. Described by `MatchResult` in `supabase/functions/_shared/match.ts`. The function stores nothing and never logs birth details.

## Yogas (since 1.4.0)

Only five well-known yogas, each with its basic classical rule and no extra cancelling conditions, so anyone can check
them by hand. Rahu and Ketu never take part. Houses are whole-sign houses, as in the chart.

| Yoga | Rule | `basis` |
|---|---|---|
| Gajakesari | Jupiter in house 1, 4, 7 or 10 counted from the Moon's sign | `moon` |
| Budhaditya | Sun and Mercury in the same sign | `none` |
| Chandra-Mangal | Moon and Mars in the same sign or in opposite signs (mutual 7th) | `moon` |
| Pancha Mahapurusha | Mars (Ruchaka), Mercury (Bhadra), Jupiter (Hamsa), Venus (Malavya) or Saturn (Shasha) in its own or exalted sign and in house 1, 4, 7 or 10 from the Lagna | `lagna` |
| Raj yoga (Parashari) | Two different planets, one ruling a kendra (house 1, 4, 7, 10), the other a trikona (house 1, 5, 9), linked by sitting in the same sign, by aspecting each other, or by sign exchange | `lagna` |
| Yogakaraka | One planet (not the Lagna lord) that alone rules a kendra (4, 7, 10) and a trikona (5, 9) | `lagna` |

`basis` says what a yoga depends on: `lagna` needs a known birth time; `moon` needs the Moon's sign, so with an unknown
birth time it holds only when `moonDay.signStable` is true; `none` uses planet signs only. Budhaditya and Raj yoga by
these rules are found in many charts. Described by `Yoga` in `supabase/functions/_shared/yogas.ts`.

## Run the tests

Requires [Deno](https://deno.com/):

```
deno task test
```

## How Swiss Ephemeris is loaded

The WebAssembly build comes from [`@fusionstrings/swisseph-wasm`](https://jsr.io/@fusionstrings/swisseph-wasm) 0.1.5. Supabase's bundler cannot import `.wasm` files, so the original `.wasm` is stored as base64 text in `supabase/functions/_shared/swisseph/swisseph_wasm.b64.ts` (its SHA-256 is recorded there) and loaded by `swe.ts`. The package's generated glue code (`swisseph_wasm.internal.js`) and constants are included unchanged.

## Licence

GNU Affero General Public License v3.0 – see `LICENSE`.
Swiss Ephemeris © Astrodienst AG. `@fusionstrings/swisseph-wasm` © its authors.
