export const LOCATION_SLUG_MAX_LENGTH = 180;

const LOCATION_SLUG_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*(?:--[a-z0-9]+(?:-[a-z0-9]+)*)?$/;

/**
 * Normalize a location or area name into a URL-safe ASCII slug fragment.
 * Mirrors maybagyoba/shared/locationSlug.ts 1:1.
 *
 * @param {string} value
 * @returns {string}
 */
export function slugifyLocationPart(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Build the canonical shareable location slug matching maybagyoba's
 * buildLocationSlug() contract.
 *
 * @param {{ name: string, type: string, province?: string | null, region?: string | null }} location
 * @returns {string}
 */
export function buildLocationSlug(location) {
  const nameSlug = slugifyLocationPart(location.name);
  if (location.type === "province") return nameSlug;

  const areaSlug =
    slugifyLocationPart(location.province || "") ||
    slugifyLocationPart(location.region || "");
  return areaSlug ? `${nameSlug}--${areaSlug}` : nameSlug;
}

/**
 * Validate a canonical location slug.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidLocationSlug(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= LOCATION_SLUG_MAX_LENGTH &&
    LOCATION_SLUG_PATTERN.test(value) &&
    !value.startsWith("psgc-")
  );
}
