import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildShards } from "../scripts/build-shards.mjs";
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
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
