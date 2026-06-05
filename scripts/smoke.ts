/**
 * Live integration check (hits the network). Proves the whole pipeline works
 * against real data: catalog -> search -> download -> parse -> query.
 *
 *   npm run smoke
 */
import { loadCatalog, searchCatalog } from "../src/catalog.js";
import { loadFeed } from "../src/feed.js";
import { summarizeFeed, findStops, nextDepartures } from "gtfs-ts";

const sources = await loadCatalog();
console.log(`catalog: ${sources.length} feed sources loaded`);

// Casco Bay Lines is a tiny ferry feed; fast to download and parse.
const hits = searchCatalog(sources, {
  query: "Casco Bay",
  includeInactive: true,
  limit: 3,
});
console.log(
  "search 'Casco Bay':",
  hits.map((h) => `${h.provider} [${h.country_code}] ${h.latest_url ? "url" : "no-url"}`)
);

const url = hits.find((h) => h.latest_url)?.latest_url ?? hits[0]?.direct_download;
if (!url) {
  console.error("no usable feed url found; aborting");
  process.exit(1);
}

console.log("downloading + parsing:", url);
const feed = await loadFeed(url);
console.log("summary:", JSON.stringify(summarizeFeed(feed), null, 2));

const firstStop = feed.stops[0];
if (firstStop) {
  console.log(`find_stops sample (name fragment of "${firstStop.stop_name}"):`);
  const fragment = (firstStop.stop_name ?? "").slice(0, 3);
  console.log(findStops(feed, fragment, 3));

  console.log(`next_departures from ${firstStop.stop_id} (${firstStop.stop_name}):`);
  console.log(nextDepartures(feed, { stopId: firstStop.stop_id, limit: 3 }));
}

console.log("\nSMOKE OK");
