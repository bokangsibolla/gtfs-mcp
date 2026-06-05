import { downloadGtfs, parseGtfs, type Feed } from "gtfs-ts";

/**
 * Download + parse a GTFS feed via the gtfs-ts library, with a small in-memory
 * cache keyed by URL so repeated tool calls against the same feed are fast.
 */
const cache = new Map<string, Feed>();
const MAX = 4;

export async function loadFeed(url: string): Promise<Feed> {
  const cached = cache.get(url);
  if (cached) return cached;
  const feed = parseGtfs(await downloadGtfs(url));
  cache.set(url, feed);
  if (cache.size > MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return feed;
}
