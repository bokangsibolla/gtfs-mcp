/**
 * GTFS parsing core.
 *
 * Pure functions (parseFeed, search/query helpers) have no I/O so they can be
 * unit-tested offline and, later, extracted into a standalone gtfs-ts library.
 * The only I/O lives in downloadFeedFiles / loadFeed.
 */
import { parse } from "csv-parse/sync";
import { unzipSync } from "fflate";

export interface Agency {
  agency_id?: string;
  agency_name: string;
  agency_url?: string;
  agency_timezone?: string;
}

export interface Stop {
  stop_id: string;
  stop_name?: string;
  stop_lat?: number;
  stop_lon?: number;
}

export interface Route {
  route_id: string;
  route_short_name?: string;
  route_long_name?: string;
  route_type?: number;
}

export interface Trip {
  trip_id: string;
  route_id: string;
  service_id: string;
  trip_headsign?: string;
}

export interface StopTime {
  trip_id: string;
  stop_id: string;
  arrival_time?: string;
  departure_time?: string;
  stop_sequence: number;
}

/** days[0] = Sunday .. days[6] = Saturday, matching JS Date.getUTCDay(). */
export interface CalendarEntry {
  service_id: string;
  days: boolean[];
  start_date: string;
  end_date: string;
}

export interface CalendarException {
  service_id: string;
  date: string;
  exception_type: number; // 1 = service added, 2 = service removed
}

export interface Feed {
  agencies: Agency[];
  stops: Stop[];
  routes: Route[];
  trips: Trip[];
  stopTimes: StopTime[];
  calendar: CalendarEntry[];
  calendarDates: CalendarException[];
  stopById: Map<string, Stop>;
  routeById: Map<string, Route>;
  tripById: Map<string, Trip>;
}

const GTFS_FILES = [
  "agency",
  "stops",
  "routes",
  "trips",
  "stop_times",
  "calendar",
  "calendar_dates",
] as const;

function rows(content: string | undefined): Record<string, string>[] {
  if (!content) return [];
  return parse(content, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  }) as Record<string, string>[];
}

function num(v: string | undefined): number | undefined {
  if (v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

/** Parse a map of GTFS file name (without extension) -> CSV text into a Feed. */
export function parseFeed(files: Record<string, string>): Feed {
  const agencies: Agency[] = rows(files["agency"]).map((r) => ({
    agency_id: r.agency_id || undefined,
    agency_name: r.agency_name,
    agency_url: r.agency_url || undefined,
    agency_timezone: r.agency_timezone || undefined,
  }));

  const stops: Stop[] = rows(files["stops"]).map((r) => ({
    stop_id: r.stop_id,
    stop_name: r.stop_name || undefined,
    stop_lat: num(r.stop_lat),
    stop_lon: num(r.stop_lon),
  }));

  const routes: Route[] = rows(files["routes"]).map((r) => ({
    route_id: r.route_id,
    route_short_name: r.route_short_name || undefined,
    route_long_name: r.route_long_name || undefined,
    route_type: num(r.route_type),
  }));

  const trips: Trip[] = rows(files["trips"]).map((r) => ({
    trip_id: r.trip_id,
    route_id: r.route_id,
    service_id: r.service_id,
    trip_headsign: r.trip_headsign || undefined,
  }));

  const stopTimes: StopTime[] = rows(files["stop_times"]).map((r) => ({
    trip_id: r.trip_id,
    stop_id: r.stop_id,
    arrival_time: r.arrival_time || undefined,
    departure_time: r.departure_time || undefined,
    stop_sequence: num(r.stop_sequence) ?? 0,
  }));

  const calendar: CalendarEntry[] = rows(files["calendar"]).map((r) => ({
    service_id: r.service_id,
    days: [
      r.sunday === "1",
      r.monday === "1",
      r.tuesday === "1",
      r.wednesday === "1",
      r.thursday === "1",
      r.friday === "1",
      r.saturday === "1",
    ],
    start_date: r.start_date,
    end_date: r.end_date,
  }));

  const calendarDates: CalendarException[] = rows(files["calendar_dates"]).map(
    (r) => ({
      service_id: r.service_id,
      date: r.date,
      exception_type: num(r.exception_type) ?? 0,
    })
  );

  return {
    agencies,
    stops,
    routes,
    trips,
    stopTimes,
    calendar,
    calendarDates,
    stopById: new Map(stops.map((s) => [s.stop_id, s])),
    routeById: new Map(routes.map((r) => [r.route_id, r])),
    tripById: new Map(trips.map((t) => [t.trip_id, t])),
  };
}

/** Day of week for a YYYYMMDD date string, 0 = Sunday .. 6 = Saturday. */
export function dayOfWeek(date: string): number {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(4, 6));
  const d = Number(date.slice(6, 8));
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Resolve the set of service_ids running on a given YYYYMMDD date. */
export function activeServiceIds(feed: Feed, date: string): Set<string> {
  const dow = dayOfWeek(date);
  const active = new Set<string>();
  for (const c of feed.calendar) {
    if (date >= c.start_date && date <= c.end_date && c.days[dow]) {
      active.add(c.service_id);
    }
  }
  for (const e of feed.calendarDates) {
    if (e.date !== date) continue;
    if (e.exception_type === 1) active.add(e.service_id);
    else if (e.exception_type === 2) active.delete(e.service_id);
  }
  return active;
}

/** Convert a GTFS time (HH:MM:SS, where HH may be >= 24) to seconds past midnight. */
export function gtfsTimeToSeconds(t: string | undefined): number | null {
  if (!t) return null;
  const parts = t.split(":");
  if (parts.length !== 3) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  const s = Number(parts[2]);
  if (![h, m, s].every(Number.isFinite)) return null;
  return h * 3600 + m * 60 + s;
}

export function routeTypeLabel(t?: number): string {
  if (t === undefined) return "unknown";
  const map: Record<number, string> = {
    0: "tram",
    1: "subway",
    2: "rail",
    3: "bus",
    4: "ferry",
    5: "cable tram",
    6: "aerial lift",
    7: "funicular",
    11: "trolleybus",
    12: "monorail",
  };
  return map[t] ?? `type ${t}`;
}

export function findStops(feed: Feed, query: string, limit = 20) {
  const q = query.toLowerCase().trim();
  const out: { stop_id: string; stop_name?: string; lat?: number; lon?: number }[] =
    [];
  for (const s of feed.stops) {
    if ((s.stop_name ?? "").toLowerCase().includes(q)) {
      out.push({
        stop_id: s.stop_id,
        stop_name: s.stop_name,
        lat: s.stop_lat,
        lon: s.stop_lon,
      });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function listRoutes(feed: Feed, limit = 50) {
  return feed.routes.slice(0, limit).map((r) => ({
    route_id: r.route_id,
    short_name: r.route_short_name,
    long_name: r.route_long_name,
    mode: routeTypeLabel(r.route_type),
  }));
}

export interface Departure {
  departure_time: string;
  seconds: number;
  route?: string;
  headsign?: string;
  trip_id: string;
}

export function nextDepartures(
  feed: Feed,
  opts: { stopId: string; date?: string; afterSeconds?: number; limit?: number }
): Departure[] {
  const limit = opts.limit ?? 10;
  const serviceIds = opts.date ? activeServiceIds(feed, opts.date) : null;
  const out: Departure[] = [];
  for (const st of feed.stopTimes) {
    if (st.stop_id !== opts.stopId) continue;
    const dep = st.departure_time ?? st.arrival_time;
    const secs = gtfsTimeToSeconds(dep);
    if (secs === null) continue;
    if (opts.afterSeconds !== undefined && secs < opts.afterSeconds) continue;
    const trip = feed.tripById.get(st.trip_id);
    if (!trip) continue;
    if (serviceIds && !serviceIds.has(trip.service_id)) continue;
    const route = feed.routeById.get(trip.route_id);
    out.push({
      departure_time: dep as string,
      seconds: secs,
      route: route
        ? route.route_short_name || route.route_long_name || route.route_id
        : trip.route_id,
      headsign: trip.trip_headsign,
      trip_id: st.trip_id,
    });
  }
  out.sort((a, b) => a.seconds - b.seconds);
  return out.slice(0, limit);
}

export function summarizeFeed(feed: Feed) {
  const modes: Record<string, number> = {};
  for (const r of feed.routes) {
    const label = routeTypeLabel(r.route_type);
    modes[label] = (modes[label] ?? 0) + 1;
  }
  const dates = [
    ...feed.calendar.flatMap((c) => [c.start_date, c.end_date]),
    ...feed.calendarDates.map((d) => d.date),
  ]
    .filter(Boolean)
    .sort();
  return {
    agencies: feed.agencies.map((a) => a.agency_name),
    counts: {
      routes: feed.routes.length,
      stops: feed.stops.length,
      trips: feed.trips.length,
      stop_times: feed.stopTimes.length,
    },
    modes,
    service_range: dates.length
      ? { start: dates[0], end: dates[dates.length - 1] }
      : null,
    sample_routes: feed.routes.slice(0, 10).map((r) => ({
      id: r.route_id,
      short_name: r.route_short_name,
      long_name: r.route_long_name,
      mode: routeTypeLabel(r.route_type),
    })),
  };
}

// --- I/O boundary -----------------------------------------------------------

const NEEDED = new Set(GTFS_FILES.map((f) => `${f}.txt`));

function basename(p: string): string {
  const i = p.lastIndexOf("/");
  return i >= 0 ? p.slice(i + 1) : p;
}

/** Download a GTFS .zip and return a map of file name (no extension) -> CSV text. */
export async function downloadFeedFiles(
  url: string
): Promise<Record<string, string>> {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(
      `Failed to download feed (${res.status} ${res.statusText}) from ${url}`
    );
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(buf, { filter: (f) => NEEDED.has(basename(f.name)) });
  } catch (e) {
    throw new Error(`Not a readable GTFS zip from ${url}: ${(e as Error).message}`);
  }
  const dec = new TextDecoder("utf-8");
  const out: Record<string, string> = {};
  for (const [name, data] of Object.entries(entries)) {
    const key = basename(name).replace(/\.txt$/i, "");
    out[key] = dec.decode(data);
  }
  if (Object.keys(out).length === 0) {
    throw new Error(
      `No GTFS files found in archive from ${url} (is it a valid GTFS feed?)`
    );
  }
  return out;
}

const feedCache = new Map<string, Feed>();
const FEED_CACHE_MAX = 4;

/** Download + parse a feed, with a small in-memory cache keyed by URL. */
export async function loadFeed(url: string): Promise<Feed> {
  const cached = feedCache.get(url);
  if (cached) return cached;
  const files = await downloadFeedFiles(url);
  const feed = parseFeed(files);
  feedCache.set(url, feed);
  if (feedCache.size > FEED_CACHE_MAX) {
    const oldest = feedCache.keys().next().value;
    if (oldest !== undefined) feedCache.delete(oldest);
  }
  return feed;
}
