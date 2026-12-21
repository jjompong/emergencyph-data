# emergencyph-data

Open-source, structured Philippine emergency hotline dataset for [`emergencyph.org`](https://emergencyph.org).

## Overview

- **1,724 active PSA Q2 2026 locations**: 18 regions, 82 provinces, 149 cities (including 33 HUCs), and 1,493 municipalities.
- **1:1 `maybagyoba.site` slug compatibility**: Canonical slugs match `maybagyoba` so storm alerts deep-link straight to local emergency numbers.
- **Shard-based layout to prevent merge conflicts**: One file per province (`data/provinces/<psgc10>.json`) plus `data/ncr.json`, `data/regions.json`, and `data/national.json`.
- **Zero-dependency Node.js 22+ toolchain**: Uses built-in ESM, `node:test`, `node:crypto`, and `node:zlib`.

## Repository Layout

```text
schemas/
  hotlines.schema.json     # Draft 2020-12 JSON Schema
data/
  locations.psgc.json      # Canonical 1,724 PSA Q2 2026 locations + coordinates + aliases
  lgu-pages.json           # Official page identities by PSGC, separate from phone evidence
  national.json            # National Unified 911, Red Cross 143, NDRRMC, PNP, BFP, PCG, NCMH
  regions.json             # 18 PSA regions (including MMDA for NCR)
  ncr.json                 # 17 NCR LGUs (16 HUCs + Pateros)
  provinces/<psgc10>.json  # 82 provincial shards (PDRRMO + component cities/municipalities + HUCs)
scripts/
  generate-psgc-spine.mjs  # Non-clobbering PSGC spine & shard scaffolder
  validate.mjs             # PH telecom, PSGC, provenance & staleness validator
  build-shards.mjs         # Compiles dist/data/ static wire bundle + brotli metrics
test/                      # node --test unit & integration tests
dist/data/                 # Compiled static output (ignored in Git, consumed by emergencyph-web)
```

## Commands

Requires **Node.js 22+**.

```bash
npm run pages -- 0331400000   # Look up government links for an LGU
npm run pages -- --missing    # List places awaiting page research
npm run validate       # Validate schema, PH telecom rules, PSGC integrity, and source URLs
npm run build          # Compile dist/data/manifest.json, search-index.json, national.json, and 83 shards
npm test               # Run all unit & build tests
npm run generate:psgc  # Regenerate PSGC spine from PSA Q2 2026 roster without clobbering contacts
```

## Licensing

- **Dataset (`data/**`)**: Dedicated to the public domain under [CC0 1.0 Universal](./LICENSE-DATA).
- **Schemas, scripts, and tests (`schemas/**`, `scripts/**`, `test/**`)**: Licensed under the [MIT License](./LICENSE-CODE).

Please read [DISCLAIMER.md](./DISCLAIMER.md) before using or redistributing this dataset.
