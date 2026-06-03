import { describe, it, expect } from "vitest";
import {
  parseFeed,
  findStops,
  listRoutes,
  summarizeFeed,
  activeServiceIds,
  nextDepartures,
  gtfsTimeToSeconds,
  dayOfWeek,
} from "../src/gtfs";

// A tiny but valid GTFS feed, built inline so the test is offline + deterministic.
const files: Record<string, string> = {
  agency: `agency_id,agency_name,agency_url,agency_timezone
DEMO,Demo Transit,https://example.com,America/New_York`,
  stops: `stop_id,stop_name,stop_lat,stop_lon
S1,Central Station,40.0,-74.0
S2,North Square,40.1,-74.0
S3,South Market,39.9,-74.0`,
  routes: `route_id,agency_id,route_short_name,route_long_name,route_type
R1,DEMO,1,Central to North,3
R2,DEMO,2,Central to South,3`,
  trips: `route_id,service_id,trip_id,trip_headsign
R1,WKDY,T1,North Square
R1,WKDY,T2,North Square
R2,WKDY,T3,South Market
R1,SAT,T4,North Square`,
  stop_times: `trip_id,arrival_time,departure_time,stop_id,stop_sequence
T1,08:00:00,08:00:00,S1,1
T1,08:10:00,08:10:00,S2,2
T2,09:00:00,09:00:00,S1,1
T2,09:10:00,09:10:00,S2,2
T3,08:30:00,08:30:00,S1,1
T3,08:45:00,08:45:00,S3,2
T4,10:00:00,10:00:00,S1,1
T4,10:10:00,10:10:00,S2,2`,
  calendar: `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date
WKDY,1,1,1,1,1,0,0,20260101,20261231
SAT,0,0,0,0,0,1,0,20260101,20261231`,
  calendar_dates: `service_id,date,exception_type
WKDY,20260101,2`,
};

const feed = parseFeed(files);

describe("parseFeed", () => {
  it("parses every file into the right counts", () => {
    expect(feed.agencies).toHaveLength(1);
    expect(feed.stops).toHaveLength(3);
    expect(feed.routes).toHaveLength(2);
    expect(feed.trips).toHaveLength(4);
    expect(feed.stopTimes).toHaveLength(8);
    expect(feed.calendar).toHaveLength(2);
    expect(feed.calendarDates).toHaveLength(1);
  });

  it("coerces numeric fields", () => {
    expect(feed.stopById.get("S1")?.stop_lat).toBe(40.0);
    expect(feed.routeById.get("R1")?.route_type).toBe(3);
  });
});

describe("findStops", () => {
  it("matches stop names case-insensitively", () => {
    const hits = findStops(feed, "square");
    expect(hits).toHaveLength(1);
    expect(hits[0].stop_id).toBe("S2");
  });

  it("respects the limit", () => {
    expect(findStops(feed, "s", 1)).toHaveLength(1);
  });
});

describe("listRoutes", () => {
  it("labels the transit mode", () => {
    const routes = listRoutes(feed);
    expect(routes).toHaveLength(2);
    expect(routes[0].mode).toBe("bus");
  });
});

describe("summarizeFeed", () => {
  it("reports counts, modes, and the service range", () => {
    const s = summarizeFeed(feed);
    expect(s.counts.routes).toBe(2);
    expect(s.counts.stops).toBe(3);
    expect(s.modes).toEqual({ bus: 2 });
    expect(s.service_range).toEqual({ start: "20260101", end: "20261231" });
    expect(s.agencies).toEqual(["Demo Transit"]);
  });
});

describe("dayOfWeek", () => {
  it("computes the weekday (0=Sun..6=Sat)", () => {
    expect(dayOfWeek("20260101")).toBe(4); // Thursday
    expect(dayOfWeek("20260103")).toBe(6); // Saturday
    expect(dayOfWeek("20260106")).toBe(2); // Tuesday
  });
});

describe("activeServiceIds", () => {
  it("runs weekday service on a Tuesday", () => {
    const ids = activeServiceIds(feed, "20260106");
    expect(ids.has("WKDY")).toBe(true);
    expect(ids.has("SAT")).toBe(false);
  });

  it("runs Saturday service on a Saturday", () => {
    const ids = activeServiceIds(feed, "20260103");
    expect(ids.has("SAT")).toBe(true);
    expect(ids.has("WKDY")).toBe(false);
  });

  it("applies calendar_dates removals", () => {
    // 20260101 is a Thursday (normally WKDY) but is removed by exception_type 2.
    const ids = activeServiceIds(feed, "20260101");
    expect(ids.has("WKDY")).toBe(false);
  });
});

describe("gtfsTimeToSeconds", () => {
  it("handles normal and after-midnight times", () => {
    expect(gtfsTimeToSeconds("08:00:00")).toBe(28800);
    expect(gtfsTimeToSeconds("25:30:00")).toBe(91800);
    expect(gtfsTimeToSeconds(undefined)).toBeNull();
    expect(gtfsTimeToSeconds("bad")).toBeNull();
  });
});

describe("nextDepartures", () => {
  it("returns weekday departures from a stop, sorted by time", () => {
    const deps = nextDepartures(feed, { stopId: "S1", date: "20260106" });
    // T4 is Saturday service, so it is excluded on a Tuesday.
    expect(deps.map((d) => d.departure_time)).toEqual([
      "08:00:00",
      "08:30:00",
      "09:00:00",
    ]);
    expect(deps[0].route).toBe("1");
    expect(deps[1].route).toBe("2");
  });

  it("filters by start time", () => {
    const deps = nextDepartures(feed, {
      stopId: "S1",
      date: "20260106",
      afterSeconds: gtfsTimeToSeconds("08:15:00")!,
    });
    expect(deps[0].departure_time).toBe("08:30:00");
  });

  it("ignores service filtering when no date is given", () => {
    const deps = nextDepartures(feed, { stopId: "S1" });
    // All four trips depart S1 (T1, T2, T3 weekday + T4 saturday).
    expect(deps).toHaveLength(4);
  });
});
