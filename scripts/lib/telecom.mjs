export const VALID_CATEGORIES = new Set([
  "drrmo",
  "fire",
  "police",
  "medical",
  "coast_guard",
  "utilities",
  "crisis",
]);

export const VALID_PHONE_TYPES = new Set([
  "landline",
  "mobile",
  "short_code",
  "toll_free",
]);

export const VALID_CARRIERS = new Set(["smart", "globe", "dito", "pldt", null]);
export const VALID_HOURS = new Set(["24/7", "office_hours", "unknown"]);
export const VALID_CHANNELS = new Set(["voice", "sms", "viber", "whatsapp"]);
const ALLOWED_PHONE_ENTRY_KEYS = new Set([
  "display",
  "dial",
  "type",
  "carrier",
  "hours",
  "channels",
  "notes",
  "verified_at",
  "source_url",
]);

// NTC official 8-digit NCR (02) landline: +632[3578]XXXXXXX
const NCR_LANDLINE_DIAL_RE = /^\+632[3578]\d{7}$/;
const STALE_NCR_LANDLINE_DIAL_RE = /^\+632\d{7}$/;

// NTC provincial 2-digit area codes (32-38, 42-49, 52-56, 62-65, 72-78, 82-88) + 7-digit subscriber
const PROVINCIAL_LANDLINE_DIAL_RE =
  /^\+63(?:3[2-8]|4[2-9]|5[2-6]|6[2-5]|7[2-8]|8[2-8])\d{7}$/;

// PH 11-digit mobile numbers: 09XX-XXX-XXXX or DITO 0895-0898-XXX-XXXX
const MOBILE_DIAL_RE = /^\+63(?:9\d{9}|89[5-8]\d{7})$/;

// Short codes (3-5 digits, or #XXXX / *XXXX carrier short codes)
const SHORT_CODE_DIAL_RE = /^(?:\d{3,5}|#[0-9]{3,6}|\*[0-9]{3,6})$/;

// Toll-free numbers (4-digit like 1553 or 1800-XX-XXXXXXX)
const TOLL_FREE_DIAL_RE = /^(?:1800\d{7,8}|\d{4})$/;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const BLOCKED_SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "rebrand.ly",
  "rb.gy",
  "shorturl.at",
  "cutt.ly",
  "tiny.cc",
  "s.id",
  "lnkd.in",
  "fb.me",
  "x.gd",
  "v.gd",
]);

const BLOCKED_HOST_PATTERNS = [
  /(?:^|\.)blogspot\.[a-z.]+$/i,
  /(?:^|\.)wordpress\.com$/i,
  /(?:^|\.)wixsite\.com$/i,
  /(?:^|\.)weebly\.com$/i,
  /^sites\.google\.com$/i,
  /(?:^|\.)tumblr\.com$/i,
  /(?:^|\.)linktr\.ee$/i,
  /(?:^|\.)carrd\.co$/i,
];

const TIER_A_EXACT_OR_SUFFIX = [
  ".gov.ph",
  "redcross.org.ph",
  "rizalprovince.ph",
  "meralco.com.ph",
  "manilawater.com",
  "mayniladwater.com.ph",
  "ngcp.ph",
];

// Common historical PH prefix assignments for soft-warning only (MNP RA 11202 allows porting)
const GLOBE_PREFIXES = new Set([
  "905", "906", "915", "916", "917", "926", "927", "935", "936", "937",
  "945", "953", "954", "955", "956", "965", "966", "967", "975", "976",
  "977", "978", "979", "995", "996", "997",
]);
const SMART_PREFIXES = new Set([
  "907", "908", "909", "910", "911", "912", "913", "914", "918", "919",
  "920", "921", "922", "923", "924", "925", "928", "929", "930", "931",
  "932", "933", "934", "938", "939", "940", "941", "942", "943", "944",
  "946", "947", "948", "949", "950", "951", "960", "961", "962", "963",
  "964", "968", "969", "970", "981", "989", "998", "999",
]);
const DITO_PREFIXES = new Set(["895", "896", "897", "898", "991", "992", "993", "994"]);

export function getManilaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(
    new Date()
  );
}

export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== "string" || !ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function daysBetweenIsoDates(fromIso, toIso) {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIso.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((t2 - t1) / 86400000);
}

export function classifyStaleness(verifiedAt, referenceDate = getManilaToday()) {
  const ageDays = daysBetweenIsoDates(verifiedAt, referenceDate);
  if (ageDays <= 180) return { bucket: "fresh", ageDays };
  if (ageDays <= 365) return { bucket: "aging", ageDays };
  if (ageDays <= 730) return { bucket: "stale", ageDays };
  return { bucket: "expired", ageDays };
}

export function inferExpectedMobileCarrier(dial) {
  if (!MOBILE_DIAL_RE.test(dial)) return null;
  const prefix3 = dial.slice(3, 6);
  if (DITO_PREFIXES.has(prefix3)) return "dito";
  if (GLOBE_PREFIXES.has(prefix3)) return "globe";
  if (SMART_PREFIXES.has(prefix3)) return "smart";
  return null;
}

function isIpLiteral(hostname) {
  return (
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) ||
    hostname.startsWith("[") ||
    hostname.includes(":")
  );
}

export function validateSourceUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { ok: false, error: "source_url must be a non-empty URL string" };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: `Invalid source_url: ${rawUrl}` };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === "localhost" || isIpLiteral(hostname)) {
    return { ok: false, error: `Disallowed host in source_url: ${rawUrl}` };
  }

  const isGovPh = hostname === "gov.ph" || hostname.endsWith(".gov.ph");
  if (parsed.protocol === "http:") {
    if (!isGovPh) {
      return {
        ok: false,
        error: `Non-HTTPS source_url only permitted for legacy .gov.ph domains: ${rawUrl}`,
      };
    }
  } else if (parsed.protocol !== "https:") {
    return { ok: false, error: `Unsupported source_url protocol: ${rawUrl}` };
  }

  for (const shortener of BLOCKED_SHORTENERS) {
    if (hostname === shortener || hostname.endsWith(`.${shortener}`)) {
      return { ok: false, error: `URL shorteners are blocked: ${rawUrl}` };
    }
  }

  for (const pattern of BLOCKED_HOST_PATTERNS) {
    if (pattern.test(hostname)) {
      return {
        ok: false,
        error: `Unofficial blog/site builder domain blocked: ${rawUrl}`,
      };
    }
  }

  const isTierA = TIER_A_EXACT_OR_SUFFIX.some((s) =>
    s.startsWith(".") ? hostname.endsWith(s) : hostname === s || hostname.endsWith(`.${s}`)
  );
  return {
    ok: true,
    tier: isTierA ? "tierA" : "tierB",
    hostname,
  };
}

export function checkDisplayDialParity(display, dial, type) {
  if (typeof display !== "string" || typeof dial !== "string") return false;
  if (type === "short_code" || type === "toll_free") {
    const cleanDisplay = display.replace(/[\s\-()]/g, "");
    return cleanDisplay === dial;
  }
  if (!dial.startsWith("+63")) return false;
  const dialSubscriber = dial.slice(3);
  const displayDigits = display.replace(/\D/g, "");
  return (
    displayDigits === `0${dialSubscriber}` ||
    displayDigits === `63${dialSubscriber}`
  );
}

/**
 * Validate a single PhoneEntry according to Philippine NTC telecom and provenance rules.
 *
 * @param {object} entry
 * @param {{ context?: string, referenceDate?: string }} [options]
 * @returns {{ errors: string[], warnings: string[], staleness?: { bucket: string, ageDays: number }, sourceTier?: string }}
 */
export function validatePhoneEntry(entry, options = {}) {
  const errors = [];
  const warnings = [];
  const ctx = options.context ? `${options.context}: ` : "";
  const referenceDate = options.referenceDate || getManilaToday();

  if (!entry || typeof entry !== "object") {
    return { errors: [`${ctx}PhoneEntry must be an object`], warnings };
  }

  for (const key of Object.keys(entry)) {
    if (!ALLOWED_PHONE_ENTRY_KEYS.has(key)) {
      errors.push(`${ctx}Unexpected property "${key}" on PhoneEntry`);
    }
  }

  for (const req of ["display", "dial", "type", "verified_at", "source_url"]) {
    if (typeof entry[req] !== "string" || entry[req].trim() === "") {
      errors.push(`${ctx}Missing required field "${req}"`);
    }
  }

  if (entry.type && !VALID_PHONE_TYPES.has(entry.type)) {
    errors.push(`${ctx}Invalid phone type "${entry.type}"`);
  }

  if (entry.carrier !== undefined && !VALID_CARRIERS.has(entry.carrier)) {
    errors.push(`${ctx}Invalid carrier "${entry.carrier}"`);
  }

  if (entry.hours !== undefined && !VALID_HOURS.has(entry.hours)) {
    errors.push(`${ctx}Invalid hours "${entry.hours}"`);
  }

  if (entry.channels !== undefined) {
    if (!Array.isArray(entry.channels) || entry.channels.length === 0) {
      errors.push(`${ctx}channels must be a non-empty array when present`);
    } else {
      for (const ch of entry.channels) {
        if (!VALID_CHANNELS.has(ch)) {
          errors.push(`${ctx}Invalid channel "${ch}"`);
        }
      }
    }
  }

  if (typeof entry.notes === "string" && entry.notes.length > 120) {
    errors.push(`${ctx}notes exceeds 120 characters`);
  }

  // Reject deprecated Patrol 117
  const strippedDigits = typeof entry.display === "string" ? entry.display.replace(/\D/g, "") : "";
  if (entry.dial === "117" || strippedDigits === "117") {
    errors.push(`${ctx}Deprecated Patrol 117 hotline is rejected (use Unified 911)`);
  }

  // Telecom format rules by type
  if (typeof entry.dial === "string" && VALID_PHONE_TYPES.has(entry.type)) {
    if (entry.type === "landline") {
      if (STALE_NCR_LANDLINE_DIAL_RE.test(entry.dial)) {
        errors.push(
          `${ctx}Stale 7-digit NCR landline "${entry.dial}" rejected (must use NTC 8-digit +632[3578]XXXXXXX)`
        );
      } else if (entry.dial.startsWith("+632")) {
        if (!NCR_LANDLINE_DIAL_RE.test(entry.dial)) {
          errors.push(
            `${ctx}Invalid NCR landline "${entry.dial}" (must match +632[3578]XXXXXXX)`
          );
        }
      } else if (!PROVINCIAL_LANDLINE_DIAL_RE.test(entry.dial)) {
        errors.push(
          `${ctx}Invalid provincial landline "${entry.dial}" (must use valid 2-digit NTC area code + 7 digits)`
        );
      }
    } else if (entry.type === "mobile") {
      if (!MOBILE_DIAL_RE.test(entry.dial)) {
        errors.push(
          `${ctx}Invalid PH mobile "${entry.dial}" (must match +639XXXXXXXXX or DITO +6389[5-8]XXXXXXX)`
        );
      } else if (entry.carrier) {
        const expected = inferExpectedMobileCarrier(entry.dial);
        if (expected && expected !== entry.carrier) {
          warnings.push(
            `${ctx}Carrier "${entry.carrier}" does not match historical prefix for ${entry.dial} (expected "${expected}"; may be ported under MNP RA 11202)`
          );
        }
      }
    } else if (entry.type === "short_code") {
      if (!SHORT_CODE_DIAL_RE.test(entry.dial)) {
        errors.push(`${ctx}Invalid short_code "${entry.dial}"`);
      }
    } else if (entry.type === "toll_free") {
      if (!TOLL_FREE_DIAL_RE.test(entry.dial)) {
        errors.push(`${ctx}Invalid toll_free "${entry.dial}"`);
      }
    }

    if (
      typeof entry.display === "string" &&
      !checkDisplayDialParity(entry.display, entry.dial, entry.type)
    ) {
      errors.push(
        `${ctx}display "${entry.display}" digits do not match dial "${entry.dial}"`
      );
    }
  }

  // Provenance: verified_at
  let staleness;
  if (typeof entry.verified_at === "string") {
    if (!isValidCalendarDate(entry.verified_at)) {
      errors.push(`${ctx}Invalid verified_at date "${entry.verified_at}"`);
    } else if (entry.verified_at > referenceDate) {
      errors.push(
        `${ctx}Future verified_at date "${entry.verified_at}" (reference today is ${referenceDate})`
      );
    } else {
      staleness = classifyStaleness(entry.verified_at, referenceDate);
    }
  }

  // Provenance: source_url
  let sourceTier;
  if (typeof entry.source_url === "string") {
    const urlCheck = validateSourceUrl(entry.source_url);
    if (!urlCheck.ok) {
      errors.push(`${ctx}${urlCheck.error}`);
    } else {
      sourceTier = urlCheck.tier;
    }
  }

  return { errors, warnings, staleness, sourceTier };
}
