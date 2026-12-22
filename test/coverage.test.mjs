import assert from "node:assert/strict";
import test from "node:test";
import { summarize } from "../scripts/coverage.mjs";

function shard(shardId, provinceContacts = [], regionalContacts = []) {
  return {
    shardId,
    provinceName: "Test " + shardId,
    provinceContacts,
    regionalContacts,
    locations: {
      province: { type: "province", contacts: provinceContacts },
      city: { type: "city", contacts: [] },
      town: { type: "municipality", contacts: [] },
      direct: { type: "city", contacts: [{}] },
      huc: { type: "huc", contacts: [] },
      skipped: { type: "municipality", skipProvinceFallback: true, contacts: [] },
    },
  };
}

test("counts each location once and skips province fallback for HUCs and Pateros", () => {
  assert.deepEqual(summarize([shard("01", [{}], [{}])]), {
    direct: 2, provincial: 2, regional: 2, national: 0, gaps: [],
  });
});

test("ranks only eligible cities and towns with no closer contact", () => {
  const small = shard("01");
  small.locations.city.contacts.push({});
  assert.deepEqual(summarize([small, shard("03"), shard("02", [], [{}])]), {
    direct: 4, provincial: 0, regional: 5, national: 9,
    gaps: [
      { shardId: "02", provinceName: "Test 02", gain: 2 },
      { shardId: "03", provinceName: "Test 03", gain: 2 },
      { shardId: "01", provinceName: "Test 01", gain: 1 },
    ],
  });
});
