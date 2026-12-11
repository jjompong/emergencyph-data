import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildLocationSlug, isValidLocationSlug } from "../scripts/lib/slug.mjs";

test("matches maybagyoba buildLocationSlug parity across provinces, HUCs, and Pateros", () => {
  assert.equal(
    buildLocationSlug({
      name: "Cebu",
      type: "province",
      province: null,
      region: "Region VII (Central Visayas)",
    }),
    "cebu"
  );

  assert.equal(
    buildLocationSlug({
      name: "Quezon City",
      type: "huc",
      province: "Metropolitan Manila",
      region: "National Capital Region (NCR)",
    }),
    "quezon-city--metropolitan-manila"
  );

  assert.equal(
    buildLocationSlug({
      name: "City of Parañaque",
      type: "huc",
      province: "Metropolitan Manila",
      region: "National Capital Region (NCR)",
    }),
    "city-of-paranaque--metropolitan-manila"
  );

  assert.equal(
    buildLocationSlug({
      name: "City of Cebu",
      type: "huc",
      province: "Cebu",
      region: "Region VII (Central Visayas)",
    }),
    "city-of-cebu--cebu"
  );

  assert.equal(
    buildLocationSlug({
      name: "Pateros",
      type: "municipality",
      province: null,
      region: "National Capital Region (NCR)",
    }),
    "pateros--national-capital-region-ncr"
  );

  assert.equal(
    buildLocationSlug({
      name: "Los Baños",
      type: "municipality",
      province: "Laguna",
      region: "Region IV-A (CALABARZON)",
    }),
    "los-banos--laguna"
  );
});

test("all 1,724 PSGC locations have unique valid slugs and expected colloquial aliases", () => {
  const spine = JSON.parse(
    fs.readFileSync(path.resolve("data/locations.psgc.json"), "utf8")
  );
  assert.equal(spine.locations.length, 1724);

  const slugs = new Set();
  for (const loc of spine.locations) {
    assert.ok(isValidLocationSlug(loc.slug), `Invalid slug: ${loc.slug}`);
    assert.ok(!slugs.has(loc.slug), `Duplicate slug: ${loc.slug}`);
    slugs.add(loc.slug);
  }

  const byPsgc = new Map(spine.locations.map((l) => [l.psgc, l]));
  assert.ok(byPsgc.get("1381300000").aliases.includes("qc"));
  assert.ok(
    byPsgc.get("1381300000").aliases.includes("quezon-city--metro-manila")
  );
  assert.ok(byPsgc.get("1381500000").aliases.includes("bgc"));
  assert.ok(byPsgc.get("0730600000").aliases.includes("cebu-city--cebu"));
  assert.ok(byPsgc.get("1030500000").aliases.includes("cdo"));
  assert.ok(byPsgc.get("1130700000").aliases.includes("davao-city"));
  assert.equal(byPsgc.get("1830200000").slug, "city-of-bacolod--negros-occidental");
});
