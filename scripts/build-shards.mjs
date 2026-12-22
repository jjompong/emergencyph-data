import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function sha256Hex(bufferOrString) {
  return crypto.createHash("sha256").update(bufferOrString).digest("hex");
}

function brotliSize(bufferOrString) {
  return zlib.brotliCompressSync(bufferOrString).length;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function buildShards({
  dataDir = path.join(REPO_ROOT, "data"),
  distDataDir = path.join(REPO_ROOT, "dist", "data"),
  dataVersion = "0.1.0",
  generatedAt = new Date().toISOString(),
} = {}) {
  const spine = JSON.parse(
    fs.readFileSync(path.join(dataDir, "locations.psgc.json"), "utf8")
  );
  const nationalSrc = JSON.parse(
    fs.readFileSync(path.join(dataDir, "national.json"), "utf8")
  );
  const regionsSrc = JSON.parse(
    fs.readFileSync(path.join(dataDir, "regions.json"), "utf8")
  );
  const spineByPsgc = new Map(spine.locations.map((location) => [location.psgc, location]));

  // Clean and recreate dist/data/
  fs.rmSync(distDataDir, { recursive: true, force: true });
  const distProvincesDir = path.join(distDataDir, "provinces");
  fs.mkdirSync(distProvincesDir, { recursive: true });

  // 1. Build dist/data/national.json
  const nationalOut = {
    psgc: nationalSrc.psgc,
    name: nationalSrc.name,
    updated_at: nationalSrc.updated_at,
    contacts: nationalSrc.contacts,
  };
  const nationalJson = JSON.stringify(nationalOut);
  fs.writeFileSync(path.join(distDataDir, "national.json"), nationalJson, "utf8");

  // 2. Build 83 province/NCR shards (dist/data/provinces/<shardId>.json)
  const shardInputs = [path.join(dataDir, "ncr.json")];
  const provincesDir = path.join(dataDir, "provinces");
  for (const fileName of fs.readdirSync(provincesDir).sort()) {
    if (fileName.endsWith(".json")) {
      shardInputs.push(path.join(provincesDir, fileName));
    }
  }

  const localHasData = new Set();
  const manifestShards = {};
  const shardStats = [];

  for (const inputPath of shardInputs) {
    const src = JSON.parse(fs.readFileSync(inputPath, "utf8"));
    const regionalContacts = regionsSrc.regions?.[src.regionPsgc]?.contacts || [];
    const provinceContacts =
      src.shardId !== "1300000000"
        ? src.locations?.[src.shardId]?.contacts || []
        : [];

    const outLocations = {};
    for (const [psgc, loc] of Object.entries(src.locations)) {
      const spineLocation = spineByPsgc.get(psgc);
      if (!spineLocation) throw new Error(`Location ${psgc} is missing from the geographic spine`);
      let regionalOverride;
      if (spineLocation.regionPsgc !== src.regionPsgc) {
        const region = regionsSrc.regions?.[spineLocation.regionPsgc];
        if (!region || !Array.isArray(region.contacts)) {
          throw new Error(`Missing regional contacts for ${psgc}: ${spineLocation.regionPsgc}`);
        }
        regionalOverride = { regionPsgc: spineLocation.regionPsgc, contacts: region.contacts };
      }
      const contacts = Array.isArray(loc.contacts) ? loc.contacts : [];
      if (contacts.length > 0) {
        localHasData.add(psgc);
      }
      outLocations[psgc] = {
        psgc: loc.psgc,
        name: loc.name,
        type: loc.type,
        slug: loc.slug,
        ...(loc.skipProvinceFallback ? { skipProvinceFallback: true } : {}),
        contacts,
        ...(regionalOverride ? { regionalOverride } : {}),
      };
    }

    const shardOut = {
      shardId: src.shardId,
      provinceName: src.provinceName,
      regionPsgc: src.regionPsgc,
      regionName: src.regionName,
      updated_at: src.updated_at,
      regionalContacts,
      provinceContacts,
      locations: outLocations,
    };

    const shardJson = JSON.stringify(shardOut);
    const relFile = `provinces/${src.shardId}.json`;
    fs.writeFileSync(path.join(distDataDir, relFile), shardJson, "utf8");

    manifestShards[src.shardId] = {
      file: relFile,
      sha256: sha256Hex(shardJson),
    };
    shardStats.push({
      shardId: src.shardId,
      raw: Buffer.byteLength(shardJson, "utf8"),
      brotli: brotliSize(shardJson),
    });
  }

  // 3. Build dist/data/search-index.json
  const searchIndex = spine.locations.map((loc) => ({
    psgc: loc.psgc,
    name: loc.name,
    type: loc.type,
    province: loc.province,
    region: loc.region,
    regionPsgc: loc.regionPsgc,
    shardId: loc.shardId,
    slug: loc.slug,
    aliases: loc.aliases,
    lat: loc.lat,
    lon: loc.lon,
    hasLocal: localHasData.has(loc.psgc),
  }));
  const searchIndexJson = JSON.stringify(searchIndex);
  fs.writeFileSync(
    path.join(distDataDir, "search-index.json"),
    searchIndexJson,
    "utf8"
  );

  // 4. Build dist/data/manifest.json
  const manifestOut = {
    schemaVersion: 1,
    generatedAt,
    dataVersion,
    counts: {
      locations: spine.locations.length,
      provinces: spine.counts.provinces,
      shards: shardInputs.length,
      verifiedLocations: localHasData.size,
    },
    shards: manifestShards,
  };
  const manifestJson = JSON.stringify(manifestOut, null, 2);
  fs.writeFileSync(path.join(distDataDir, "manifest.json"), `${manifestJson}\n`, "utf8");

  const searchRaw = Buffer.byteLength(searchIndexJson, "utf8");
  const searchBr = brotliSize(searchIndexJson);
  const nationalRaw = Buffer.byteLength(nationalJson, "utf8");
  const nationalBr = brotliSize(nationalJson);
  const manifestRaw = Buffer.byteLength(`${manifestJson}\n`, "utf8");
  const manifestBr = brotliSize(`${manifestJson}\n`);
  const medianShardRaw = median(shardStats.map((s) => s.raw));
  const medianShardBr = median(shardStats.map((s) => s.brotli));
  const totalShardsRaw = shardStats.reduce((sum, s) => sum + s.raw, 0);
  const totalShardsBr = shardStats.reduce((sum, s) => sum + s.brotli, 0);

  return {
    manifest: manifestOut,
    metrics: {
      searchIndex: { raw: searchRaw, brotli: searchBr },
      national: { raw: nationalRaw, brotli: nationalBr },
      manifest: { raw: manifestRaw, brotli: manifestBr },
      medianShard: { raw: medianShardRaw, brotli: medianShardBr },
      totalBundle: {
        raw: searchRaw + nationalRaw + manifestRaw + totalShardsRaw,
        brotli: searchBr + nationalBr + manifestBr + totalShardsBr,
      },
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { manifest, metrics } = buildShards();
  const fmt = (bytes) => `${bytes.toLocaleString("en-US")} B (${(bytes / 1024).toFixed(2)} KB)`;
  console.log(
    `Built ${manifest.counts.shards} shards (${manifest.counts.locations} locations, ${manifest.counts.verifiedLocations} with local contacts).`
  );
  console.log(`  search-index.json : raw ${fmt(metrics.searchIndex.raw)} | brotli ${fmt(metrics.searchIndex.brotli)}`);
  console.log(`  national.json     : raw ${fmt(metrics.national.raw)} | brotli ${fmt(metrics.national.brotli)}`);
  console.log(`  median shard      : raw ${fmt(metrics.medianShard.raw)} | brotli ${fmt(metrics.medianShard.brotli)}`);
  console.log(`  total bundle      : raw ${fmt(metrics.totalBundle.raw)} | brotli ${fmt(metrics.totalBundle.brotli)}`);
}
