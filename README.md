# gtfs-mcp

An MCP server that lets AI agents query public-transit schedules from 6,000+ GTFS feeds across 99 countries, using open data from the MobilityData Mobility Database.

> **MCP** (Model Context Protocol) is the open standard that lets an AI assistant call external tools and data through a small local server.
> **GTFS** (General Transit Feed Specification) is the open format most public-transport agencies publish their routes, stops, and timetables in.

<!-- demo: drop an ~8s GIF here of an agent answering a transit question -->

## What it does

Most travel and transit MCP servers are locked to a single city. Transit data is global and standardised, so this one is not. It gives an agent five tools over the worldwide catalog of open transit feeds:

| Tool | Answers |
|------|---------|
| `search_feeds` | "Which transit feeds exist for Cape Town, or Japan, or this agency?" |
| `summarize_feed` | "What is in this feed: how many routes and stops, which modes, what dates?" |
| `find_stops` | "What is the stop_id for North Station?" |
| `list_routes` | "What lines does this network run?" |
| `next_departures` | "What are the next departures from this stop on Tuesday after 08:00?" |

No API key and no account. It reads the public MobilityData catalog and the GTFS feeds directly.

## Quickstart

Requires Node 20 or newer.

```bash
git clone https://github.com/bokangsibolla/gtfs-mcp.git
cd gtfs-mcp
npm install
npm run build
```

Then point your MCP client at the built server. For Claude Desktop (`claude_desktop_config.json`) or Cursor:

```json
{
  "mcpServers": {
    "gtfs": {
      "command": "node",
      "args": ["/absolute/path/to/gtfs-mcp/dist/index.js"]
    }
  }
}
```

Now ask your agent things like:

- "Find the transit feed for Cape Town and tell me how many bus routes it has."
- "Using the BART feed, what are the next departures from Embarcadero after 5pm on a weekday?"

## How it works

`search_feeds` queries the [MobilityData Mobility Database](https://mobilitydatabase.org) catalog (which feeds exist, and where) and returns a stable `feed_url` for each match. The other four tools download that GTFS feed, parse the static timetable in memory (with a small cache so follow-up questions are fast), and answer from it. Service dates are resolved from `calendar.txt` and `calendar_dates.txt`, and after-midnight GTFS times such as `25:30:00` are handled correctly.

The GTFS parsing core in [`src/gtfs.ts`](src/gtfs.ts) is written as pure functions with the network I/O isolated at the edges, so it is straightforward to test offline and to extract into a standalone library later.

## Development

```bash
npm test          # unit tests (offline, deterministic)
npm run smoke     # live integration check against a real feed
npm run build && npm run mcp-smoke   # end-to-end MCP protocol check
```

## Roadmap

- Live arrivals from GTFS-Realtime where an agency publishes it
- Trip planning between two stops
- Extract the GTFS parser into a standalone `gtfs-ts` library
- Publish to npm so the server runs via `npx`

## Contributing

Issues labelled `good first issue` are a good place to start. Run `npm test` before opening a pull request.

## License

MIT © Bokang Sibolla

Built on the open data and specifications maintained by [MobilityData](https://github.com/MobilityData).
