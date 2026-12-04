// Supabase Edge Function "match": POST two people's birth details, get Kundli matching back
// (Ashtakoota / guna milan, North Indian 36-point system) and a Mangal check for each person.
//
// Request body: {
//   "bride": { "date": "1986-12-03", "time": "12:00", "latitude": 28.61, "longitude": 77.21,
//              "timezone": "Asia/Kolkata", "utcOffsetMinutes"?: 330, "timeKnown": true },
//   "groom": { ...same fields...; with "timeKnown": false the time may be left out }
// }
// Response: the MatchResult JSON described in ../_shared/match.ts
//
// Privacy: this function stores nothing and never logs birth details.

import { calculateMatch } from "../_shared/match.ts";
import { validateMatchInput } from "../_shared/validate.ts";

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Use POST with a JSON body." });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Body must be valid JSON." });
  }

  const checked = validateMatchInput(body);
  if (!checked.ok) return json(400, { error: checked.error });

  try {
    return json(200, calculateMatch(checked.input));
  } catch (e) {
    // Log only the error type, never the birth details
    console.error("match calculation failed:", (e as Error).name);
    return json(500, { error: "Match calculation failed." });
  }
});
