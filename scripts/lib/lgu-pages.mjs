import { isValidCalendarDate } from "./telecom.mjs";

// An LGU's page identity is separate from its hotline evidence. Names, dates
// and URLs still require review against the government publisher.
const host = /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i;
const article = /^\/([^/]+)\/posts\/(?:pfbid[A-Za-z0-9]+|\d+)\/?$/;
const fields = ["agency", "checked_at", "evidence_url", "page_url"];

function pageKey(url) {
  if (url.origin !== "https://www.facebook.com" || url.username || url.password || url.hash) return;
  if (url.pathname === "/profile.php" && /^\?id=\d+$/.test(url.search)) return url.searchParams.get("id");
  if (url.search) return;
  const numeric = url.pathname.match(/^\/p\/[^/]+-(\d+)\/?$/);
  if (numeric) return numeric[1];
  const handle = url.pathname.match(/^\/([a-z0-9.]+)\/?$/i)?.[1]?.toLowerCase();
  const reserved = ["groups", "posts", "share", "watch", "login", "reel", "pages", "help", "newsfeed", "photo", "photos", "marketplace", "events", "permalink", "story"];
  if (handle && !handle.endsWith(".php") && !reserved.includes(handle)) return handle;
}

function safeUrl(value) {
  if (typeof value !== "string" || /\s/.test(value) || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol === "https:" && !url.username && !url.password && !url.port) return url;
}

export function indexPages(records, spine, today, errors) {
  const owners = new Map();
  if (!records || typeof records !== "object" || Array.isArray(records)) {
    errors.push("lgu-pages.json must contain a PSGC object");
    return owners;
  }
  for (const [psgc, pages] of Object.entries(records)) {
    const ctx = "lgu-pages.json[" + psgc + "]";
    if (!spine.has(psgc)) errors.push(ctx + ": unknown PSGC");
    if (!Array.isArray(pages) || !pages.length) {
      errors.push(ctx + ": expected a non-empty array");
      continue;
    }
    for (const row of pages) {
      if (!row || Object.keys(row).sort().join() !== fields.join() ||
          typeof row.agency !== "string" || row.agency.trim().length < 2) {
        errors.push(ctx + ": expected named agency and exact registry fields");
        continue;
      }
      const proof = safeUrl(row.evidence_url);
      // Puerto Princesa uses its own city domain, also cited by DOT.
      const citySite = psgc === "1731500000" && proof?.hostname === "puertoprincesa.ph";
      if (!proof?.hostname.endsWith(".gov.ph") && !citySite) errors.push(ctx + ": require a government evidence URL");
      if (!isValidCalendarDate(row.checked_at) || row.checked_at > today) errors.push(ctx + ": invalid or future check date");
      const page = safeUrl(row.page_url);
      const key = page && pageKey(page);
      if (!key) errors.push(ctx + ": expected a canonical public Facebook page");
      else if (owners.has(key)) errors.push(ctx + ": duplicate Facebook page");
      else owners.set(key, psgc);
    }
  }
  return owners;
}

export function checkFacebookSource(value, psgc, owners) {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const url = new URL(value);
  if (!host.test(url.hostname.replace(/\.+$/, ""))) return;
  const match = article.exec(url.pathname);
  if (!match || !psgc || url.origin !== "https://www.facebook.com" || url.username || url.password ||
      url.search || url.hash || owners?.get(match[1].toLowerCase()) !== psgc) {
    return "Facebook sources require the exact public post from a page registered to this LGU";
  }
}
