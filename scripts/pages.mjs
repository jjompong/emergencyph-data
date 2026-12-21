import { readFileSync } from "node:fs";

const read = name => JSON.parse(readFileSync(new URL("../data/" + name + ".json", import.meta.url)));
const registry = read("lgu-pages");
const { locations } = read("locations.psgc");
const query = process.argv[2]?.toLowerCase();
const rows = locations.filter(({ psgc, slug }) =>
  !query ? registry[psgc] : query === "--missing" ? !registry[psgc] : psgc === query || slug === query
).map(({ psgc, slug, name, shardId }) => ({
  psgc, name, slug, file: shardId === "1300000000" ? "data/ncr.json" : "data/provinces/" + shardId + ".json",
  pages: registry[psgc] ?? [],
}));

if (!rows.length && query && query !== "--missing") {
  console.error("No match. Enter the exact ten-digit PSGC or location slug.");
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({
    totalLocations: locations.length, locationsWithPages: Object.keys(registry).length,
    pages: Object.values(registry).flat().length, results: rows,
  }, null, 2));
}
