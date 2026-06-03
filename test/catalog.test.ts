import { describe, it, expect } from "vitest";
import { parseCatalog, searchCatalog } from "../src/catalog";

// A small slice of the real catalog schema (same column names as the live CSV).
const csv = `mdb_source_id,data_type,location.country_code,location.subdivision_name,location.municipality,provider,name,urls.direct_download,urls.authentication_type,urls.latest,urls.license,status
1,gtfs,US,California,San Francisco,Bay Area Rapid Transit,,http://example.com/bart.zip,,https://example.com/bart-latest.zip,,active
2,gtfs,ZA,Western Cape,Cape Town,MyCiTi,,http://example.com/myciti.zip,,https://example.com/myciti-latest.zip,,
3,gtfs-rt,US,California,San Francisco,Bay Area Rapid Transit,,http://example.com/bart-rt.pb,,,,active
4,gtfs,US,Maine,Casco Bay,Casco Bay Lines,,http://example.com/casco.zip,,https://example.com/casco-latest.zip,,inactive`;

const sources = parseCatalog(csv);

describe("parseCatalog", () => {
  it("maps the dotted column names", () => {
    expect(sources).toHaveLength(4);
    const bart = sources[0];
    expect(bart.country_code).toBe("US");
    expect(bart.municipality).toBe("San Francisco");
    expect(bart.provider).toBe("Bay Area Rapid Transit");
    expect(bart.latest_url).toBe("https://example.com/bart-latest.zip");
  });
});

describe("searchCatalog", () => {
  it("filters by free-text query across provider/location", () => {
    const hits = searchCatalog(sources, { query: "cape town" });
    expect(hits).toHaveLength(1);
    expect(hits[0].provider).toBe("MyCiTi");
  });

  it("filters by country code", () => {
    const hits = searchCatalog(sources, { countryCode: "us" });
    // BART gtfs only (gtfs-rt excluded, Casco inactive excluded by default).
    expect(hits.map((h) => h.provider)).toEqual(["Bay Area Rapid Transit"]);
  });

  it("excludes non-gtfs data types", () => {
    // Both the gtfs and gtfs-rt BART rows share this provider name; only the
    // static gtfs one should come back.
    const hits = searchCatalog(sources, { query: "rapid" });
    expect(hits.every((h) => h.data_type === "gtfs")).toBe(true);
    expect(hits).toHaveLength(1);
  });

  it("excludes inactive feeds unless asked", () => {
    expect(searchCatalog(sources, { query: "casco" })).toHaveLength(0);
    expect(
      searchCatalog(sources, { query: "casco", includeInactive: true })
    ).toHaveLength(1);
  });

  it("respects the limit", () => {
    expect(searchCatalog(sources, { limit: 1 })).toHaveLength(1);
  });
});
