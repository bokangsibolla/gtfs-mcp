/**
 * Client for the MobilityData Mobility Database catalog: the list of which GTFS
 * feeds exist worldwide and where to download them.
 *
 * Source: https://mobilitydatabase.org (CSV export, no auth required).
 */
import { parse } from "csv-parse/sync";

const CATALOG_URL = "https://bit.ly/catalogs-csv";

export interface FeedSource {
  id: string;
  data_type: string;
  country_code?: string;
  subdivision?: string;
  municipality?: string;
  provider?: string;
  name?: string;
  status?: string;
  direct_download?: string;
  latest_url?: string;
  license?: string;
  auth_type?: string;
}

export function parseCatalog(csv: string): FeedSource[] {
  const records = parse(csv, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as Record<string, string>[];
  return records.map((r) => ({
    id: r["mdb_source_id"],
    data_type: r["data_type"],
    country_code: r["location.country_code"] || undefined,
    subdivision: r["location.subdivision_name"] || undefined,
    municipality: r["location.municipality"] || undefined,
    provider: r["provider"] || undefined,
    name: r["name"] || undefined,
    status: r["status"] || undefined,
    direct_download: r["urls.direct_download"] || undefined,
    latest_url: r["urls.latest"] || undefined,
    license: r["urls.license"] || undefined,
    auth_type: r["urls.authentication_type"] || undefined,
  }));
}

export interface SearchOpts {
  query?: string;
  countryCode?: string;
  includeInactive?: boolean;
  limit?: number;
}

function hasUrl(s: FeedSource): boolean {
  return Boolean(s.latest_url || s.direct_download);
}

export function searchCatalog(
  sources: FeedSource[],
  opts: SearchOpts
): FeedSource[] {
  const q = opts.query?.toLowerCase().trim();
  const cc = opts.countryCode?.toUpperCase().trim();
  const limit = opts.limit ?? 15;

  const matched = sources.filter((s) => {
    // Static GTFS schedules only (not gtfs-rt or gbfs).
    if (s.data_type !== "gtfs") return false;
    if (
      !opts.includeInactive &&
      s.status &&
      s.status !== "active"
    ) {
      return false;
    }
    if (cc && (s.country_code ?? "").toUpperCase() !== cc) return false;
    if (q) {
      const hay = [
        s.provider,
        s.name,
        s.municipality,
        s.subdivision,
        s.country_code,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Surface feeds that actually have a downloadable URL first.
  matched.sort((a, b) => Number(hasUrl(b)) - Number(hasUrl(a)));
  return matched.slice(0, limit);
}

let catalogCache: FeedSource[] | null = null;

/** Fetch + parse the catalog, cached for the process lifetime. */
export async function loadCatalog(force = false): Promise<FeedSource[]> {
  if (catalogCache && !force) return catalogCache;
  const res = await fetch(CATALOG_URL, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(
      `Failed to fetch the Mobility Database catalog (${res.status} ${res.statusText})`
    );
  }
  const csv = await res.text();
  catalogCache = parseCatalog(csv);
  return catalogCache;
}
