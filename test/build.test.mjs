import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildShards } from "../scripts/build-shards.mjs";
import { summarize } from "../scripts/coverage.mjs";
import { validateDataset } from "../scripts/validate.mjs";

test("repository dataset passes full validation with zero errors", () => {
  const res = validateDataset();
  assert.deepEqual(res.errors, []);
  assert.equal(res.totalLocations, 1724);
  assert.equal(res.shardCount, 83);
});

test("buildShards produces exact shared wire contract and valid SHA-256 hashes", () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), "eph-dist-"));
  try {
    const { manifest } = buildShards({
      distDataDir: tmpOut,
      generatedAt: "2026-12-11T00:00:00.000Z",
    });

    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.dataVersion, "0.1.0");
    assert.equal(manifest.counts.locations, 1724);
    assert.equal(manifest.counts.provinces, 82);
    assert.equal(manifest.counts.shards, 83);
    assert.ok(manifest.counts.verifiedLocations >= 11);
    assert.equal(Object.keys(manifest.shards).length, 83);

    // Verify SHA-256 of every shard matches manifest
    for (const [shardId, entry] of Object.entries(manifest.shards)) {
      const shardPath = path.join(tmpOut, entry.file);
      assert.ok(fs.existsSync(shardPath), `Missing shard file ${entry.file}`);
      const content = fs.readFileSync(shardPath);
      const actualSha = crypto.createHash("sha256").update(content).digest("hex");
      assert.equal(actualSha, entry.sha256, `SHA mismatch on ${shardId}`);
    }

    // Verify search-index.json shape & hasLocal
    const searchIndex = JSON.parse(
      fs.readFileSync(path.join(tmpOut, "search-index.json"), "utf8")
    );
    assert.equal(searchIndex.length, 1724);
    assert.equal(
      searchIndex.filter((x) => x.hasLocal).length,
      manifest.counts.verifiedLocations
    );
    const qc = searchIndex.find((x) => x.psgc === "1381300000");
    assert.equal(qc.hasLocal, true);
    assert.equal(qc.shardId, "1300000000");
    assert.equal(qc.slug, "quezon-city--metropolitan-manila");

    const alcoy = searchIndex.find((x) => x.slug === "alcoy--cebu");
    assert.ok(alcoy);
    assert.equal(alcoy.shardId, "0702200000");
    const cebuSource = JSON.parse(
      fs.readFileSync(new URL("../data/provinces/0702200000.json", import.meta.url), "utf8")
    );
    for (const place of searchIndex.filter((row) => row.shardId === alcoy.shardId)) {
      assert.equal(place.hasLocal, cebuSource.locations[place.psgc].contacts.length > 0, place.slug);
    }

    // Verify national.json
    const national = JSON.parse(
      fs.readFileSync(path.join(tmpOut, "national.json"), "utf8")
    );
    assert.equal(national.psgc, "0000000000");
    assert.equal(national.name, "Philippines");
    assert.equal(national.contacts.length, 7);

    // Verify NCR shard inlines MMDA regionalContacts and has empty provinceContacts
    const ncrShard = JSON.parse(
      fs.readFileSync(path.join(tmpOut, "provinces/1300000000.json"), "utf8")
    );
    assert.equal(ncrShard.provinceContacts.length, 0);
    assert.ok(ncrShard.regionalContacts.some((c) => c.id === "reg-1300-mmda"));
    assert.equal(Object.keys(ncrShard.locations).length, 17);
    assert.equal(ncrShard.locations["1381701000"].skipProvinceFallback, true);

    // Verify Albay province shard inlines provinceContacts
    const albayShard = JSON.parse(
      fs.readFileSync(path.join(tmpOut, "provinces/0500500000.json"), "utf8")
    );
    assert.ok(
      albayShard.provinceContacts.some((c) => c.id === "prov-05005-apsemo")
    );

    // Verify Cebu shard HUC skipProvinceFallback
    const cebuShard = JSON.parse(
      fs.readFileSync(path.join(tmpOut, "provinces/0702200000.json"), "utf8")
    );
    assert.equal(cebuShard.locations["0730600000"].skipProvinceFallback, true);
    assert.equal(cebuShard.locations[alcoy.psgc].skipProvinceFallback, undefined);

    const readSource = (file) => JSON.parse(fs.readFileSync(new URL(`../data/${file}`, import.meta.url), "utf8"));
    const spine = new Map(readSource("locations.psgc.json").locations.map((loc) => [loc.psgc, loc]));
    const regions = readSource("regions.json").regions;
    let overrides = 0;
    let checked = 0;
    for (const entry of Object.values(manifest.shards)) {
      const shard = JSON.parse(fs.readFileSync(path.join(tmpOut, entry.file), "utf8"));
      const source = readSource(shard.shardId === "1300000000" ? "ncr.json" : `provinces/${shard.shardId}.json`);
      assert.equal(shard.regionPsgc, source.regionPsgc);
      assert.deepEqual(shard.regionalContacts, regions[source.regionPsgc].contacts);
      assert.deepEqual(shard.provinceContacts, source.shardId === "1300000000" ? [] : source.locations[source.shardId]?.contacts ?? []);
      for (const [psgc, loc] of Object.entries(shard.locations)) {
        const original = source.locations[psgc];
        const regionPsgc = spine.get(psgc).regionPsgc;
        assert.deepEqual(loc.contacts, original.contacts ?? []);
        assert.equal(loc.skipProvinceFallback, original.skipProvinceFallback || undefined);
        if (regionPsgc !== source.regionPsgc) {
          overrides++;
          assert.deepEqual(loc.regionalOverride, { regionPsgc, contacts: regions[regionPsgc].contacts });
        } else {
          assert.equal(loc.regionalOverride, undefined);
        }
        checked++;
      }
    }
    assert.equal(checked, 1724);
    assert.equal(overrides, 1);
    const basilan = JSON.parse(fs.readFileSync(path.join(tmpOut, "provinces/1900700000.json"), "utf8"));
    assert.equal(basilan.locations["0990101000"].regionalOverride.regionPsgc, "0900000000");
    assert.equal(basilan.locations["0990101000"].skipProvinceFallback, true);
    assert.equal(basilan.locations["1900702000"].regionalOverride, undefined);
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});

test("rejects a missing region for a location override", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eph-region-"));
  try {
    const dataDir = path.join(tmp, "data");
    fs.cpSync(new URL("../data", import.meta.url), dataDir, { recursive: true });
    const regionsPath = path.join(dataDir, "regions.json");
    const regions = JSON.parse(fs.readFileSync(regionsPath, "utf8"));
    delete regions.regions["0900000000"];
    fs.writeFileSync(regionsPath, JSON.stringify(regions));
    assert.throws(
      () => buildShards({ dataDir, distDataDir: path.join(tmp, "compiled") }),
      /Missing regional contacts for 0990101000: 0900000000/,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("coverage uses the location regional override, including an empty one", () => {
  const shard = {
    shardId: "1900700000", provinceName: "Basilan", provinceContacts: [],
    regionalContacts: [{ id: "region-xix" }],
    locations: {
      a: { type: "city", contacts: [], skipProvinceFallback: true, regionalOverride: { contacts: [] } },
      b: { type: "municipality", contacts: [] },
    },
  };
  const result = summarize([shard]);
  assert.equal(result.regional, 1);
  assert.equal(result.national, 1);
});
