import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  VALID_CATEGORIES,
  getManilaToday,
  isValidCalendarDate,
  validatePhoneEntry,
} from "./lib/telecom.mjs";
import { indexPages, checkFacebookSource } from "./lib/lgu-pages.mjs";
import { isValidLocationSlug } from "./lib/slug.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const PSGC_RE = /^\d{10}$/;
const AGENCY_ID_RE = /^[a-z0-9][a-z0-9-]{1,80}$/;
const ALLOWED_AGENCY_KEYS = new Set([
  "id",
  "agency",
  "category",
  "coverage_note",
  "numbers",
]);

function validateContactsArray(contacts, ctx, state) {
  const { errors, warnings, stalenessCounts, tierCounts, referenceDate, seenWithinScope } =
    state;
  if (!Array.isArray(contacts)) {
    errors.push(`${ctx}: contacts must be an array`);
    return;
  }

  const seenAgencyIds = new Set();
  for (const [idx, agency] of contacts.entries()) {
    const agencyCtx = `${ctx}.contacts[${idx}]`;
    if (!agency || typeof agency !== "object") {
      errors.push(`${agencyCtx}: must be an object`);
      continue;
    }
    for (const key of Object.keys(agency)) {
      if (!ALLOWED_AGENCY_KEYS.has(key)) {
        errors.push(`${agencyCtx}: unexpected property "${key}"`);
      }
    }
    if (typeof agency.id !== "string" || !AGENCY_ID_RE.test(agency.id)) {
      errors.push(`${agencyCtx}: invalid id "${agency.id}"`);
    } else if (seenAgencyIds.has(agency.id)) {
      errors.push(`${agencyCtx}: duplicate agency id "${agency.id}"`);
    } else {
      seenAgencyIds.add(agency.id);
    }

    if (typeof agency.agency !== "string" || agency.agency.trim().length < 2) {
      errors.push(`${agencyCtx}: agency name must be at least 2 chars`);
    }
    if (!VALID_CATEGORIES.has(agency.category)) {
      errors.push(`${agencyCtx}: invalid category "${agency.category}"`);
    }
    if (agency.coverage_note !== undefined && typeof agency.coverage_note !== "string") {
      errors.push(`${agencyCtx}: coverage_note must be a string`);
    }
    if (!Array.isArray(agency.numbers) || agency.numbers.length === 0) {
      errors.push(`${agencyCtx}: numbers must be a non-empty array`);
      continue;
    }

    for (const [nIdx, num] of agency.numbers.entries()) {
      const numCtx = `${agencyCtx}.numbers[${nIdx}]`;
      const res = validatePhoneEntry(num, { context: numCtx, referenceDate });
      errors.push(...res.errors);
      const pageError = checkFacebookSource(num?.source_url, state.psgc, state.pageOwners);
      if (pageError) errors.push(numCtx + ": " + pageError);
      warnings.push(...res.warnings);
      if (res.staleness) {
        stalenessCounts[res.staleness.bucket]++;
      }
      if (res.sourceTier) {
        tierCounts[res.sourceTier]++;
      }
      if (typeof num?.dial === "string") {
        if (seenWithinScope.has(num.dial)) {
          errors.push(`${numCtx}: duplicate dial "${num.dial}" within ${ctx}`);
        } else {
          seenWithinScope.add(num.dial);
        }
      }
    }
  }
}

export function validateDataset({
  dataDir = path.join(REPO_ROOT, "data"),
  referenceDate = getManilaToday(),
} = {}) {
  const errors = [];
  const warnings = [];
  const stalenessCounts = { fresh: 0, aging: 0, stale: 0, expired: 0 };
  const tierCounts = { tierA: 0, tierB: 0 };

  const spinePath = path.join(dataDir, "locations.psgc.json");
  if (!fs.existsSync(spinePath)) {
    return {
      ok: false,
      errors: [`Missing ${spinePath}. Run npm run generate:psgc first.`],
      warnings,
      stalenessCounts,
      tierCounts,
    };
  }

  const spine = JSON.parse(fs.readFileSync(spinePath, "utf8"));
  const spineByPsgc = new Map(spine.locations.map((l) => [l.psgc, l]));
  const regionByPsgc = new Map(spine.regions.map((r) => [r.psgc, r]));

  const pageFile = path.join(dataDir, "lgu-pages.json");
  const pages = fs.existsSync(pageFile) ? JSON.parse(fs.readFileSync(pageFile, "utf8")) : null;
  const pageOwners = indexPages(pages, spineByPsgc, referenceDate, errors);

  // Track landline/mobile dials across distinct LGU PSGC codes to flag duplicates
  const globalLguDials = new Map();

  // 1. Validate data/national.json
  const nationalPath = path.join(dataDir, "national.json");
  if (!fs.existsSync(nationalPath)) {
    errors.push("Missing data/national.json");
  } else {
    const national = JSON.parse(fs.readFileSync(nationalPath, "utf8"));
    if (national.psgc !== "0000000000") {
      errors.push(`national.json: psgc must be "0000000000"`);
    }
    if (national.name !== "Philippines") {
      errors.push(`national.json: name must be "Philippines"`);
    }
    if (!isValidCalendarDate(national.updated_at) || national.updated_at > referenceDate) {
      errors.push(`national.json: invalid or future updated_at "${national.updated_at}"`);
    }
    if (!Array.isArray(national.contacts) || national.contacts.length === 0) {
      errors.push("national.json: contacts must be non-empty");
    } else {
      validateContactsArray(national.contacts, "national.json", {
        errors,
        warnings,
        stalenessCounts,
        tierCounts,
        referenceDate,
        seenWithinScope: new Set(),
      });
    }
  }

  // 2. Validate data/regions.json
  const regionsPath = path.join(dataDir, "regions.json");
  if (!fs.existsSync(regionsPath)) {
    errors.push("Missing data/regions.json");
  } else {
    const regionsDoc = JSON.parse(fs.readFileSync(regionsPath, "utf8"));
    if (
      !isValidCalendarDate(regionsDoc.updated_at) ||
      regionsDoc.updated_at > referenceDate
    ) {
      errors.push(`regions.json: invalid or future updated_at "${regionsDoc.updated_at}"`);
    }
    const regionEntries = regionsDoc.regions || {};
    for (const reg of spine.regions) {
      if (!regionEntries[reg.psgc]) {
        errors.push(`regions.json: missing region ${reg.psgc} (${reg.name})`);
      }
    }
    for (const [psgcKey, reg] of Object.entries(regionEntries)) {
      if (!PSGC_RE.test(psgcKey) || !regionByPsgc.has(psgcKey)) {
        errors.push(`regions.json: unknown region PSGC "${psgcKey}"`);
        continue;
      }
      if (reg.psgc !== psgcKey) {
        errors.push(`regions.json[${psgcKey}]: psgc mismatch "${reg.psgc}"`);
      }
      if (
        reg.updated_at !== undefined &&
        (!isValidCalendarDate(reg.updated_at) || reg.updated_at > referenceDate)
      ) {
        errors.push(`regions.json[${psgcKey}]: invalid or future updated_at`);
      }
      validateContactsArray(reg.contacts, `regions.json[${psgcKey}]`, {
        errors,
        warnings,
        stalenessCounts,
        tierCounts,
        referenceDate,
        seenWithinScope: new Set(),
      });
    }
  }

  // 3. Validate data/ncr.json + data/provinces/*.json
  const seenLocationsInShards = new Set();
  const shardFiles = [
    { filePath: path.join(dataDir, "ncr.json"), expectedShardId: "1300000000" },
  ];

  const provincesDir = path.join(dataDir, "provinces");
  if (!fs.existsSync(provincesDir)) {
    errors.push("Missing data/provinces/ directory");
  } else {
    for (const fileName of fs.readdirSync(provincesDir).sort()) {
      if (!fileName.endsWith(".json")) continue;
      shardFiles.push({
        filePath: path.join(provincesDir, fileName),
        expectedShardId: fileName.slice(0, -5),
      });
    }
  }

  for (const { filePath, expectedShardId } of shardFiles) {
    const rel = path.relative(dataDir, filePath);
    if (!fs.existsSync(filePath)) {
      errors.push(`Missing shard file ${rel}`);
      continue;
    }
    const doc = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (doc.shardId !== expectedShardId) {
      errors.push(`${rel}: shardId "${doc.shardId}" does not match "${expectedShardId}"`);
    }
    if (!isValidCalendarDate(doc.updated_at) || doc.updated_at > referenceDate) {
      errors.push(`${rel}: invalid or future updated_at "${doc.updated_at}"`);
    }
    if (!doc.locations || typeof doc.locations !== "object") {
      errors.push(`${rel}: missing locations object`);
      continue;
    }

    for (const [psgcKey, loc] of Object.entries(doc.locations)) {
      const locCtx = `${rel}[${psgcKey}]`;
      if (!PSGC_RE.test(psgcKey)) {
        errors.push(`${locCtx}: invalid 10-digit PSGC key`);
        continue;
      }
      const canonical = spineByPsgc.get(psgcKey);
      if (!canonical) {
        errors.push(`${locCtx}: PSGC "${psgcKey}" not found in locations.psgc.json`);
        continue;
      }
      if (canonical.shardId !== doc.shardId) {
        errors.push(
          `${locCtx}: PSGC belongs to shard "${canonical.shardId}", not "${doc.shardId}"`
        );
      }
      if (loc.psgc !== psgcKey) {
        errors.push(`${locCtx}: loc.psgc "${loc.psgc}" mismatch`);
      }
      if (!isValidLocationSlug(loc.slug) || loc.slug !== canonical.slug) {
        errors.push(
          `${locCtx}: slug "${loc.slug}" must match canonical "${canonical.slug}"`
        );
      }
      if (seenLocationsInShards.has(psgcKey)) {
        errors.push(`${locCtx}: duplicate location across shards`);
      } else {
        seenLocationsInShards.add(psgcKey);
      }

      validateContactsArray(loc.contacts, locCtx, {
        psgc: psgcKey,
        pageOwners,
        errors,
        warnings,
        stalenessCounts,
        tierCounts,
        referenceDate,
        seenWithinScope: new Set(),
      });

      // Track landline & mobile duplicates across unrelated LGUs
      if (Array.isArray(loc.contacts)) {
        for (const agency of loc.contacts) {
          for (const num of agency.numbers || []) {
            if (num.type === "landline" || num.type === "mobile") {
              const prev = globalLguDials.get(num.dial);
              if (prev && prev.psgc !== psgcKey) {
                warnings.push(
                  `${locCtx}: number ${num.dial} also appears in ${prev.psgc} (${prev.name})`
                );
              } else if (!prev) {
                globalLguDials.set(num.dial, { psgc: psgcKey, name: loc.name });
              }
            }
          }
        }
      }
    }
  }

  for (const loc of spine.locations) {
    if (!seenLocationsInShards.has(loc.psgc)) {
      errors.push(
        `Missing location ${loc.psgc} (${loc.name}) from shard ${loc.shardId}`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stalenessCounts,
    tierCounts,
    pageCount: pageOwners.size,
    pageLocations: new Set(pageOwners.values()).size,
    totalLocations: spine.locations.length,
    shardCount: shardFiles.length,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = validateDataset();
  console.log(
    `Validated ${result.totalLocations ?? 0} locations across ${result.shardCount ?? 0} shards.`
  );
  console.log(
    `Staleness summary: fresh=${result.stalenessCounts.fresh}, aging=${result.stalenessCounts.aging}, stale=${result.stalenessCounts.stale}, expired=${result.stalenessCounts.expired}`
  );
  console.log(
    `Source tiers: Tier A=${result.tierCounts.tierA}, Tier B=${result.tierCounts.tierB}`
  );
  console.log("Registered Facebook pages:", result.pageCount, "across", result.pageLocations, "locations.");
  if (result.warnings.length > 0) {
    console.warn(`\nWarnings (${result.warnings.length}):`);
    for (const w of result.warnings) console.warn(`  - ${w}`);
  }
  if (!result.ok) {
    console.error(`\nValidation FAILED with ${result.errors.length} error(s):`);
    for (const e of result.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("Validation passed cleanly (0 errors).");
}
