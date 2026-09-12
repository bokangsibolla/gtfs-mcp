# gtfs-mcp

> An MCP (Model Context Protocol) server that lets AI agents query public-transit schedules from 6,000+ GTFS (General Transit Feed Specification) feeds across 99 countries, using the open MobilityData catalog. No API key.

## Status

active-dev · open source on GitHub (bokangsibolla/gtfs-mcp), npm package `gtfs-mcp` v0.1.0, MIT · runs locally as a stdio MCP server · last meaningful update 2026-06-05

## Stack

Node (>= 20) + TypeScript MCP server. Key deps: `@modelcontextprotocol/sdk`, `gtfs-ts` (companion GTFS parser, pulled from `github:bokangsibolla/gtfs-ts`), `zod` for tool schemas, `csv-parse`. Tests via vitest. Build via `tsc`.

## Structure

- `src/index.ts` — MCP server entry, registers the 5 tools (`search_feeds`, `summarize_feed`, `find_stops`, `list_routes`, `next_departures`) over stdio
- `src/catalog.ts` — queries the MobilityData Mobility Database catalog to resolve a feed and its `feed_url`
- `src/feed.ts` — downloads and parses a GTFS feed in memory (small cache), resolves service dates from `calendar.txt` / `calendar_dates.txt`, handles after-midnight times like `25:30:00`
- `scripts/smoke.ts` — live integration check against a real feed
- `scripts/mcp-smoke.ts` — end-to-end MCP protocol check
- `test/catalog.test.ts` — offline deterministic unit tests
- `dist/` — compiled output (gitignored; `bin` and npm `main` point at `dist/index.js`)

## Commands

```bash
# dev (run server from TS source)
npm run dev

# build
npm run build          # tsc -> dist/

# run built server (stdio MCP)
npm start              # node dist/index.js

# tests + smoke checks
npm test               # offline unit tests (vitest)
npm run smoke          # live check against a real feed
npm run build && npm run mcp-smoke   # end-to-end MCP protocol check

# publish to npm (runs build first via prepublishOnly)
npm publish
```

There is no hosted deploy. Distribution is npm + GitHub. MCP clients (Claude Desktop, Cursor) point at the built `dist/index.js` over stdio. The roadmap includes publishing so the server can run via `npx`.

## Verification

Run before claiming a change is done, and show the passing output:

```bash
npm run build   # tsc -> dist/, catches type and compile errors
npm test        # offline unit tests (vitest), no network needed
```

The smoke checks (`npm run smoke`, `npm run mcp-smoke`) make live network calls and are not part of the gate; run them only when verifying real-feed behaviour.

## Conventions

- ESM only (`"type": "module"`, tsconfig `module`/`moduleResolution` NodeNext). Use `.js` extensions in relative imports.
- Tool inputs are validated with zod schemas; keep tool descriptions agent-readable (they are the prompt surface).
- No fabricated transit data: everything is read live from the public MobilityData catalog and the real GTFS feeds.
- README and any public copy obey Bokang's voice rules: no em-dashes (use commas, colons, periods, parentheses), define acronyms on first use (MCP, GTFS).

## Gotchas

- `gtfs-ts` is a GitHub dependency, not a published npm package, so `npm install` needs network access to GitHub and the lockfile pins the git ref. Bumping the parser means updating that ref.
- No API key and no account by design, but the server makes live network calls to the MobilityData catalog and to feed URLs, so smoke tests and real queries fail offline.
- `tsconfig` excludes `test` and `scripts` from the build; only `src/` compiles to `dist/`.
- After-midnight GTFS times (`24:00:00`+) are valid in the spec; do not naively parse them as wall-clock. Service dates come from both `calendar.txt` and `calendar_dates.txt`.

## Related

- Memory: [[project_github_oss_strategy]] (one of 3 shipped public OSS repos: gtfs-mcp, gtfs-ts, duffel-mcp)
- Companion library: https://github.com/bokangsibolla/gtfs-ts
- Data source: MobilityData Mobility Database (https://mobilitydatabase.org)
