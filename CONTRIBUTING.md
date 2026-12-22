# Contributing to emergencyph-data

Thank you for helping keep Philippine emergency numbers accurate and easy to reach. Every number in this repository may be dialed by someone in an urgent situation, so verification quality matters more than volume.

## Golden Rules

1. **Never guess or copy unverified numbers.** Do not copy numbers from unverified blogs, SEO listicles, or outdated infographics.
2. **Always include a valid `source_url` and `verified_at` (`YYYY-MM-DD`).**
   - **Tier A (preferred):** Official `.gov.ph` portals, Philippine Red Cross (`redcross.org.ph`), or recognized official provincial/utility domains. (`http://` is permitted only for legacy `.gov.ph` sites without TLS.)
   - **Tier B:** Official LGU or DRRMO Facebook pages when no `.gov.ph` portal exists.
   - **Blocked:** URL shorteners (`bit.ly`, `tinyurl.com`, `t.co`, etc.), personal blogs, and third-party ad directories.
3. **Follow Philippine NTC dialing standards:**
   - **NCR `(02)` landlines:** Must be **8 digits** (`+632[3578]XXXXXXX`). Seven-digit `(02)` numbers are rejected automatically.
   - **Provincial landlines:** Valid 2-digit NTC area code (`32–38`, `42–49`, `52–56`, `62–65`, `72–78`, `82–88`) + 7-digit subscriber (`+63AAXXXXXXX`).
   - **Mobile numbers:** 11-digit local (`+639XXXXXXXXX` or DITO `+6389[5-8]XXXXXXX`). Set `carrier` when known; ported numbers under MNP (RA 11202) are allowed with a soft warning.
   - **Do not add Patrol `117`.** It has been replaced by National Unified `911`.

## How to Submit an Update

1. Locate the owning 10-digit PSGC file:
   - Metro Manila: `data/ncr.json`
   - Regional offices: `data/regions.json`
   - Provinces, component LGUs, and non-NCR HUCs: `data/provinces/<psgc10>.json` (look up the `shardId` in `data/locations.psgc.json`).
2. Add or update the agency under `locations["<psgc10>"].contacts` using one of the allowed categories:
   `drrmo`, `fire`, `police`, `medical`, `coast_guard`, `utilities`, `crisis`.
3. Update `verified_at` to the date you directly confirmed the number on the official source, and update the file's top-level `updated_at`.
4. Run checks locally before opening a PR:
   ```bash
   npm run validate
   npm test
   npm run build
   ```
5. Keep each PR scoped to one province or LGU where practical, and summarize what you verified in the PR description.

## Find coverage gaps

Run `npm run build` after data edits, then `npm run --silent coverage`.
The JSON report counts each location at its closest tier across all categories.
A province with its own contact counts as direct. An entry for one service,
such as fire, does not imply coverage for other services.

The report ranks provinces by how many cities and municipalities would gain
a closer fallback from a provincial contact. It excludes highly urbanized
cities and any location that skips provincial fallback.

## Review a public Facebook source

Look up the location by exact PSGC or slug, for example
`npm run --silent pages -- 0331400000`. Use `--missing` to find places
that still need an official page. The lookup also gives the owning data file.

1. Check a government website that names or links the office’s public page.
   Check the page itself for a change in ownership or service area.
   In `data/lgu-pages.json`, record the office, canonical page URL, government
   evidence URL and date of the identity check under the matching PSGC.
   Preserve distinct offices at the same LGU. Use a public page, never a personal account.
2. For each number, prefer the exact government directory listing. If only Facebook
   supplies the number, cite its public `/{page}/posts/{post-id}` permalink.
   Check the date and purpose of the notice and look for later corrections.
   Avoid temporary storm notices, staff numbers and contradictory listings.
   A registry entry alone does not authorize a hotline. Do not place test calls.
3. Review the proposed dial digits, area, service and channel against the source.
   Record the date of the number check in `verified_at`. Keep the identity check
   separate in `checked_at`. Exclude submitter details, private reports and screenshots
   from the public change. Ask a maintainer to review the evidence before merging.

The registry stays out of the web bundle. Validation checks the PSGC and page
for Facebook posts. It cannot verify current page ownership or working phone lines.
