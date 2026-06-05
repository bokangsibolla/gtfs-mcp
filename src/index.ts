#!/usr/bin/env node
/**
 * gtfs-mcp: an MCP server over the worldwide catalog of open GTFS transit feeds.
 *
 * stdout is reserved for the MCP protocol. All logging goes to stderr.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  summarizeFeed,
  findStops,
  listRoutes,
  nextDepartures,
  gtfsTimeToSeconds,
} from "gtfs-ts";
import { loadCatalog, searchCatalog } from "./catalog.js";
import { loadFeed } from "./feed.js";

const server = new McpServer({ name: "gtfs-mcp", version: "0.1.0" });

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

server.tool(
  "search_feeds",
  "Search the MobilityData Mobility Database for GTFS public-transit feeds by free text (city, agency, region) and/or ISO country code. Returns feed sources, each with a `feed_url` to pass to the other tools.",
  {
    query: z
      .string()
      .optional()
      .describe("Free text: city, agency, or region, e.g. 'Cape Town' or 'BART'"),
    country_code: z
      .string()
      .optional()
      .describe("ISO 3166-1 alpha-2 country code, e.g. 'ZA', 'US', 'JP'"),
    include_inactive: z
      .boolean()
      .optional()
      .describe("Include feeds marked inactive/deprecated (default false)"),
    limit: z.number().optional().describe("Max results (default 15)"),
  },
  async ({ query, country_code, include_inactive, limit }) => {
    try {
      const sources = await loadCatalog();
      const hits = searchCatalog(sources, {
        query,
        countryCode: country_code,
        includeInactive: include_inactive,
        limit,
      });
      if (hits.length === 0) {
        return json({
          message: "No matching feeds found.",
          hint: "Try a broader query, or pass a country_code like 'US'.",
        });
      }
      return json(
        hits.map((h) => ({
          id: h.id,
          provider: h.provider,
          name: h.name,
          location: [h.municipality, h.subdivision, h.country_code]
            .filter(Boolean)
            .join(", "),
          status: h.status || "unknown",
          feed_url: h.latest_url || h.direct_download,
          license: h.license,
          needs_api_key: h.auth_type === "1" || h.auth_type === "2",
        }))
      );
    } catch (e) {
      return fail(`search_feeds failed: ${(e as Error).message}`);
    }
  }
);

server.tool(
  "summarize_feed",
  "Download a GTFS feed and summarize it: agencies, counts of routes/stops/trips, transit modes, and the service date range. Pass a feed_url from search_feeds, or any direct GTFS .zip URL.",
  {
    feed_url: z
      .string()
      .describe("URL of a GTFS .zip feed (use the feed_url from search_feeds)"),
  },
  async ({ feed_url }) => {
    try {
      const feed = await loadFeed(feed_url);
      return json({ ...summarizeFeed(feed), sample_routes: listRoutes(feed, 10) });
    } catch (e) {
      return fail(`summarize_feed failed: ${(e as Error).message}`);
    }
  }
);

server.tool(
  "find_stops",
  "Search stops/stations by name within a GTFS feed. Returns stop_id (needed for next_departures), name, and coordinates.",
  {
    feed_url: z.string().describe("URL of a GTFS .zip feed"),
    query: z
      .string()
      .describe("Stop name to search for (case-insensitive substring)"),
    limit: z.number().optional().describe("Max results (default 20)"),
  },
  async ({ feed_url, query, limit }) => {
    try {
      const feed = await loadFeed(feed_url);
      return json(findStops(feed, query, limit ?? 20));
    } catch (e) {
      return fail(`find_stops failed: ${(e as Error).message}`);
    }
  }
);

server.tool(
  "list_routes",
  "List the routes (lines) in a GTFS feed, with their transit mode.",
  {
    feed_url: z.string().describe("URL of a GTFS .zip feed"),
    limit: z.number().optional().describe("Max results (default 50)"),
  },
  async ({ feed_url, limit }) => {
    try {
      const feed = await loadFeed(feed_url);
      return json(listRoutes(feed, limit ?? 50));
    } catch (e) {
      return fail(`list_routes failed: ${(e as Error).message}`);
    }
  }
);

server.tool(
  "next_departures",
  "Get upcoming scheduled departures from a stop, from the feed's static timetable. Provide a stop_id (from find_stops) or a stop_query (name). Optionally filter to a service date (YYYYMMDD) and a start time (HH:MM).",
  {
    feed_url: z.string().describe("URL of a GTFS .zip feed"),
    stop_id: z
      .string()
      .optional()
      .describe("Stop id from find_stops. Either this or stop_query is required."),
    stop_query: z
      .string()
      .optional()
      .describe("Stop name to resolve to the first match, if you have no stop_id."),
    date: z
      .string()
      .optional()
      .describe("Service date as YYYYMMDD, to filter to that day's running services."),
    time: z
      .string()
      .optional()
      .describe("Only show departures at/after this time (HH:MM or HH:MM:SS; >24h ok)."),
    limit: z.number().optional().describe("Max departures (default 10)"),
  },
  async ({ feed_url, stop_id, stop_query, date, time, limit }) => {
    try {
      const feed = await loadFeed(feed_url);
      let resolvedId = stop_id;
      if (!resolvedId && stop_query) {
        const matches = findStops(feed, stop_query, 1);
        if (matches.length) resolvedId = matches[0].stop_id;
      }
      if (!resolvedId) {
        return fail("Provide stop_id, or a stop_query that matches a stop.");
      }
      const afterSeconds = time
        ? gtfsTimeToSeconds(time.length === 5 ? `${time}:00` : time) ?? undefined
        : undefined;
      const deps = nextDepartures(feed, {
        stopId: resolvedId,
        date,
        afterSeconds,
        limit: limit ?? 10,
      });
      return json({
        stop_id: resolvedId,
        count: deps.length,
        departures: deps.map((d) => ({
          time: d.departure_time,
          route: d.route,
          headsign: d.headsign,
        })),
      });
    } catch (e) {
      return fail(`next_departures failed: ${(e as Error).message}`);
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("gtfs-mcp running on stdio");
