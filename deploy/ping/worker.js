// Receives the usage ping of UptimeHMI servers (backend/station/server/usage_ping.py) on Cloudflare.
// It stores the random ID, the version and the minutes per day. The sender's address is only used
// to limit how often somebody can send, and is not stored.

const MAX_BYTES = 8192;
const MAX_DAYS = 90;
const KEPT_DAYS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayAt = (ms) => new Date(ms).toISOString().slice(0, 10);

/** The ping, or null when it does not look like one. Days that cannot be right are left out. */
export function readPing(text, now = Date.now()) {
  let ping;
  try {
    ping = JSON.parse(text);
  } catch {
    return null;
  }
  const { id, version, days } = ping ?? {};
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) return null;
  if (typeof version !== "string" || !/^[0-9a-z.+-]{1,30}$/.test(version)) return null;
  if (!Array.isArray(days) || days.length > MAX_DAYS) return null;
  // A day ahead is fine: clocks differ.
  const first = dayAt(now - KEPT_DAYS * DAY_MS);
  const last = dayAt(now + DAY_MS);
  const good = days.filter(
    (entry) =>
      /^\d{4}-\d\d-\d\d$/.test(entry?.day) &&
      entry.day >= first &&
      entry.day <= last &&
      Number.isInteger(entry.minutes) &&
      entry.minutes >= 0 &&
      entry.minutes <= 1500,
  );
  return { id, version, days: good.map(({ day, minutes }) => ({ day, minutes })) };
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/v1") return new Response("Not found", { status: 404 });
    if (request.method !== "POST") return new Response("Send a POST", { status: 405 });
    const address = request.headers.get("CF-Connecting-IP") ?? "";
    if (!(await env.LIMIT.limit({ key: address })).success)
      return new Response("Too many pings", { status: 429 });
    if (!(Number(request.headers.get("Content-Length")) <= MAX_BYTES))
      return new Response("Too large", { status: 413 });
    const text = await request.text();
    const ping = text.length <= MAX_BYTES ? readPing(text) : null;
    if (!ping) return new Response("Not a ping", { status: 400 });
    // The same day can arrive more than once. The longest time counts.
    await env.DB.prepare(
      `INSERT INTO days (id, day, version, minutes)
       SELECT ?1, value ->> 'day', ?2, value ->> 'minutes' FROM json_each(?3) WHERE true
       ON CONFLICT (id, day) DO UPDATE SET
         version = excluded.version, minutes = max(minutes, excluded.minutes)`,
    )
      .bind(ping.id, ping.version, JSON.stringify(ping.days))
      .run();
    return new Response(null, { status: 204 });
  },

  /** Once a day: forget what is older than 400 days. */
  async scheduled(_event, env) {
    await env.DB.prepare("DELETE FROM days WHERE day < ?1")
      .bind(dayAt(Date.now() - KEPT_DAYS * DAY_MS))
      .run();
  },
};
