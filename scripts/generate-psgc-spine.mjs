import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildLocationSlug, slugifyLocationPart } from "./lib/slug.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const DEFAULT_ROSTER_PATH = process.env.ROSTER_PATH || "";
const DEFAULT_CROSSWALK_PATH = process.env.CROSSWALK_PATH || "";

/**
 * HUC and special city province mappings matching maybagyoba/supabase/functions/seed-locations/index.ts,
 * updated for PSA Q2 2026 (including NIR 18302 -> Negros Occidental).
 */
export const HUC_PROVINCE_MAP = {
  // NCR HUCs -> Metropolitan Manila (PAGASA bulletin terminology)
  "13801": "Metropolitan Manila", // City of Caloocan
  "13802": "Metropolitan Manila", // City of Las Piñas
  "13803": "Metropolitan Manila", // City of Makati
  "13804": "Metropolitan Manila", // City of Malabon
  "13805": "Metropolitan Manila", // City of Mandaluyong
  "13806": "Metropolitan Manila", // City of Manila
  "13807": "Metropolitan Manila", // City of Marikina
  "13808": "Metropolitan Manila", // City of Muntinlupa
  "13809": "Metropolitan Manila", // City of Navotas
  "13810": "Metropolitan Manila", // City of Parañaque
  "13811": "Metropolitan Manila", // Pasay City
  "13812": "Metropolitan Manila", // City of Pasig
  "13813": "Metropolitan Manila", // Quezon City
  "13814": "Metropolitan Manila", // City of San Juan
  "13815": "Metropolitan Manila", // City of Taguig
  "13816": "Metropolitan Manila", // City of Valenzuela
  // Non-NCR HUCs & Special Cities
  "14303": "Benguet", // City of Baguio
  "17315": "Palawan", // City of Puerto Princesa
  "03301": "Pampanga", // City of Angeles
  "03314": "Zambales", // City of Olongapo
  "04312": "Quezon", // City of Lucena
  "09901": "Basilan", // City of Isabela
  "09317": "Zamboanga del Sur", // City of Zamboanga
  "06302": "Negros Occidental", // Legacy PSGC prefix for Bacolod
  "18302": "Negros Occidental", // PSA Q2 2026 NIR prefix for City of Bacolod
  "06310": "Iloilo", // City of Iloilo
  "07306": "Cebu", // City of Cebu
  "07311": "Cebu", // City of Lapu-Lapu
  "07313": "Cebu", // City of Mandaue
  "08316": "Leyte", // City of Tacloban
  "10305": "Misamis Oriental", // City of Cagayan De Oro
  "10309": "Lanao del Norte", // City of Iligan
  "11307": "Davao del Sur", // City of Davao
  "12308": "South Cotabato", // City of General Santos
  "16304": "Agusan del Norte", // City of Butuan
};

const BARMM_SGA_FALLBACK_SHARD = "1908800000"; // Maguindanao del Sur shard houses BARMM SGA municipalities with skipProvinceFallback: true
const NCR_REGION_PSGC = "1300000000";

const CURATED_ALIASES = {
  "1381300000": ["qc", "quezon city"],
  "1381500000": ["taguig", "bgc", "bonifacio global city"],
  "1380600000": ["manila", "maynila"],
  "1380300000": ["makati", "makati cbd"],
  "1381200000": ["pasig", "ortigas"],
  "1380800000": ["muntinlupa", "alabang"],
  "1381400000": ["san juan", "greenhills"],
  "1381100000": ["pasay", "naia"],
  "1030500000": ["cdo", "cagayan de oro"],
  "1130700000": ["davao", "davao-city"],
  "0730600000": ["cebu city"],
  "0631000000": ["iloilo city"],
  "1230800000": ["gensan", "gen san", "general santos"],
  "1430300000": ["baguio"],
  "1830200000": ["bacolod"],
  "0831600000": ["tacloban"],
  "0330100000": ["angeles", "clark"],
  "0331400000": ["olongapo", "subic"],
};

function getManilaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function roundCoord(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? Number(value.toFixed(6))
    : null;
}

/**
 * Generate clean, deduplicated colloquial search & slug aliases for a location.
 *
 * @param {{ psgc: string, name: string, type: string, province: string | null, region: string, regionPsgc: string, slug: string }} loc
 * @returns {string[]}
 */
export function buildLocationAliases(loc) {
  const candidates = [];
  const areaSlug =
    slugifyLocationPart(loc.province || "") || slugifyLocationPart(loc.region || "");
  const nameSlug = slugifyLocationPart(loc.name);

  if (loc.name.startsWith("City of ")) {
    const shortName = loc.name.slice("City of ".length);
    if (shortName === "Manila") {
      candidates.push("Manila");
      if (areaSlug) candidates.push(`manila--${areaSlug}`);
    } else {
      candidates.push(`${shortName} City`);
      const cityFirstSlug = slugifyLocationPart(`${shortName} City`);
      if (areaSlug) candidates.push(`${cityFirstSlug}--${areaSlug}`);
    }
  }

  if (loc.regionPsgc === NCR_REGION_PSGC && loc.type !== "province") {
    candidates.push(`${nameSlug}--metro-manila`);
    if (loc.name.startsWith("City of ")) {
      const shortName = loc.name.slice("City of ".length);
      const shortSlug = slugifyLocationPart(shortName);
      if (shortName !== "Manila") {
        candidates.push(`${shortSlug}-city--metro-manila`);
      }
      candidates.push(`${shortSlug}--metro-manila`);
    } else if (loc.name.endsWith(" City")) {
      const baseSlug = slugifyLocationPart(loc.name.slice(0, -" City".length));
      candidates.push(`${baseSlug}--metro-manila`);
    }
    if (loc.psgc === "1381701000") {
      candidates.push("pateros--ncr");
    }
  }

  if (CURATED_ALIASES[loc.psgc]) {
    candidates.push(...CURATED_ALIASES[loc.psgc]);
  }

  const seen = new Set([loc.name.toLowerCase(), loc.slug.toLowerCase()]);
  const result = [];
  for (const raw of candidates) {
    const cleaned = String(raw).trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function generatePsgcSpine({
  rosterPath = DEFAULT_ROSTER_PATH,
  crosswalkPath = DEFAULT_CROSSWALK_PATH,
  dataDir = path.join(REPO_ROOT, "data"),
  today = getManilaToday(),
} = {}) {
  if (!rosterPath || !crosswalkPath) {
    throw new Error(
      "ROSTER_PATH and CROSSWALK_PATH environment variables are required to regenerate the PSA PSGC spine."
    );
  }
  const roster = JSON.parse(fs.readFileSync(rosterPath, "utf8"));
  const crosswalk = JSON.parse(fs.readFileSync(crosswalkPath, "utf8"));

  const regionsByCode = new Map(roster.regions.map((r) => [r.psgcCode, r.name]));
  const provinces = roster.locations.filter((l) => l.geographicLevel === "province");
  const provinceByCode = new Map(provinces.map((p) => [p.psgcCode, p]));
  const provinceByName = new Map(provinces.map((p) => [p.name, p]));

  const coordByPsgc = new Map(
    crosswalk.rows.map((row) => [
      row.location.psgcCode,
      {
        lat: roundCoord(row.selectedCoordinate?.latitude),
        lon: roundCoord(row.selectedCoordinate?.longitude),
      },
    ])
  );

  const spineLocations = [];
  for (const raw of roster.locations) {
    const psgc = raw.psgcCode;
    const regionPsgc = raw.regionCode;
    const region = regionsByCode.get(regionPsgc);
    if (!region) {
      throw new Error(`Missing region ${regionPsgc} for ${psgc} (${raw.name})`);
    }

    const type = raw.internalType;
    const isHuc = type === "huc";
    const prefix5 = psgc.slice(0, 5);
    const mappedProvinceName = HUC_PROVINCE_MAP[prefix5] || null;

    let province = null;
    let shardId = null;
    let skipProvinceFallback = false;

    if (type === "province") {
      province = null;
      shardId = psgc;
      skipProvinceFallback = false;
    } else if (raw.provinceCode) {
      const provObj = provinceByCode.get(raw.provinceCode);
      if (!provObj) {
        throw new Error(`Unknown provinceCode ${raw.provinceCode} for ${psgc}`);
      }
      province = provObj.name;
      shardId = provObj.psgcCode;
      skipProvinceFallback = false;
    } else if (regionPsgc === NCR_REGION_PSGC) {
      // NCR: 16 HUCs use "Metropolitan Manila"; Pateros uses province: null (region fallback)
      province = mappedProvinceName;
      shardId = NCR_REGION_PSGC;
      skipProvinceFallback = true;
    } else if (mappedProvinceName) {
      const provObj = provinceByName.get(mappedProvinceName);
      if (!provObj) {
        throw new Error(
          `Mapped province "${mappedProvinceName}" for ${psgc} not found in roster`
        );
      }
      province = mappedProvinceName;
      shardId = provObj.psgcCode;
      skipProvinceFallback = true;
    } else if (psgc.startsWith("19999")) {
      // BARMM Special Geographic Area (SGA) municipalities
      province = null;
      shardId = BARMM_SGA_FALLBACK_SHARD;
      skipProvinceFallback = true;
    } else {
      throw new Error(`Cannot determine shardId for ${psgc} (${raw.name})`);
    }

    const slug = buildLocationSlug({ name: raw.name, type, province, region });
    const coords = coordByPsgc.get(psgc) || { lat: null, lon: null };
    const aliases = buildLocationAliases({
      psgc,
      name: raw.name,
      type,
      province,
      region,
      regionPsgc,
      slug,
    });

    spineLocations.push({
      psgc,
      name: raw.name,
      type,
      province,
      region,
      regionPsgc,
      shardId,
      slug,
      aliases,
      lat: coords.lat,
      lon: coords.lon,
      isHuc,
      skipProvinceFallback,
    });
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const provincesDir = path.join(dataDir, "provinces");
  fs.mkdirSync(provincesDir, { recursive: true });

  // 1. Write data/locations.psgc.json
  const spineDoc = {
    schemaVersion: 1,
    source: {
      roster: roster.source?.name || "PSA PSGC Q2 2026",
      publicationPeriod: roster.source?.publicationPeriod || "2026-Q2",
      rosterSha256: roster.rosterSha256 || null,
    },
    counts: {
      regions: roster.regions.length,
      provinces: spineLocations.filter((l) => l.type === "province").length,
      cities: spineLocations.filter((l) => l.type === "city" || l.type === "huc").length,
      hucs: spineLocations.filter((l) => l.isHuc).length,
      municipalities: spineLocations.filter((l) => l.type === "municipality").length,
      locations: spineLocations.length,
    },
    regions: roster.regions.map((r) => ({
      psgc: r.psgcCode,
      name: r.name,
    })),
    locations: spineLocations,
  };
  fs.writeFileSync(
    path.join(dataDir, "locations.psgc.json"),
    `${JSON.stringify(spineDoc, null, 2)}\n`,
    "utf8"
  );

  // 2. Scaffold data/regions.json without clobbering existing contacts
  const regionsPath = path.join(dataDir, "regions.json");
  const existingRegions = readJsonIfExists(regionsPath);
  const regionsMap = {};
  for (const reg of roster.regions) {
    const prev = existingRegions?.regions?.[reg.psgcCode];
    const entry = {
      psgc: reg.psgcCode,
      name: reg.name,
      contacts: Array.isArray(prev?.contacts) ? prev.contacts : [],
    };
    if (prev?.updated_at) entry.updated_at = prev.updated_at;
    regionsMap[reg.psgcCode] = entry;
  }
  const regionsDoc = {
    $schema: "../schemas/hotlines.schema.json",
    updated_at: existingRegions?.updated_at || today,
    regions: regionsMap,
  };
  fs.writeFileSync(regionsPath, `${JSON.stringify(regionsDoc, null, 2)}\n`, "utf8");

  // Group locations by shardId
  const byShard = new Map();
  for (const loc of spineLocations) {
    if (!byShard.has(loc.shardId)) byShard.set(loc.shardId, []);
    byShard.get(loc.shardId).push(loc);
  }

  function writeShardFile(filePath, schemaRel, shardMeta, shardLocations) {
    const existing = readJsonIfExists(filePath);
    const locationsMap = {};
    for (const loc of shardLocations) {
      const prevLoc = existing?.locations?.[loc.psgc];
      locationsMap[loc.psgc] = {
        psgc: loc.psgc,
        name: loc.name,
        type: loc.type,
        slug: loc.slug,
        ...(loc.skipProvinceFallback ? { skipProvinceFallback: true } : {}),
        contacts: Array.isArray(prevLoc?.contacts) ? prevLoc.contacts : [],
      };
    }
    const doc = {
      $schema: schemaRel,
      shardId: shardMeta.shardId,
      provinceName: shardMeta.provinceName,
      regionPsgc: shardMeta.regionPsgc,
      regionName: shardMeta.regionName,
      updated_at: existing?.updated_at || today,
      locations: locationsMap,
    };
    fs.writeFileSync(filePath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  }

  // 3. Scaffold data/ncr.json without clobbering existing contacts
  const ncrLocations = byShard.get(NCR_REGION_PSGC) || [];
  writeShardFile(
    path.join(dataDir, "ncr.json"),
    "../schemas/hotlines.schema.json",
    {
      shardId: NCR_REGION_PSGC,
      provinceName: "National Capital Region (NCR)",
      regionPsgc: NCR_REGION_PSGC,
      regionName: regionsByCode.get(NCR_REGION_PSGC),
    },
    ncrLocations
  );

  // 4. Scaffold all 82 data/provinces/<psgc10>.json files without clobbering existing contacts
  for (const prov of provinces) {
    const shardLocations = byShard.get(prov.psgcCode) || [];
    writeShardFile(
      path.join(provincesDir, `${prov.psgcCode}.json`),
      "../../schemas/hotlines.schema.json",
      {
        shardId: prov.psgcCode,
        provinceName: prov.name,
        regionPsgc: prov.regionCode,
        regionName: regionsByCode.get(prov.regionCode),
      },
      shardLocations
    );
  }

  return {
    locationsCount: spineLocations.length,
    regionsCount: roster.regions.length,
    provinceFilesCount: provinces.length,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = generatePsgcSpine();
  console.log(
    `Generated PSGC spine: ${result.locationsCount} locations, ${result.regionsCount} regions, ${result.provinceFilesCount} province shards + NCR.`
  );
}
