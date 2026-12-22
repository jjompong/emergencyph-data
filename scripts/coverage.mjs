import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function summarize(shards) {
  const summary = { direct: 0, provincial: 0, regional: 0, national: 0, gaps: [] };

  for (const shard of shards) {
    let gain = 0;
    for (const { type, contacts, skipProvinceFallback, regionalOverride } of Object.values(shard.locations)) {
      const eligible = !skipProvinceFallback && (type === "city" || type === "municipality");
      if (contacts.length) {
        summary.direct++;
      } else if (eligible && shard.provinceContacts.length) {
        summary.provincial++;
      } else {
        if ((regionalOverride?.contacts ?? shard.regionalContacts).length) summary.regional++;
        else summary.national++;
        if (eligible) gain++;
      }
    }
    if (gain) {
      summary.gaps.push({ shardId: shard.shardId, provinceName: shard.provinceName, gain });
    }
  }
  summary.gaps.sort((a, b) => b.gain - a.gain || a.shardId.localeCompare(b.shardId));
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = (file) => JSON.parse(readFileSync(new URL(`../dist/data/${file}`, import.meta.url), "utf8"));
  const manifest = read("manifest.json");
  const summary = summarize(Object.values(manifest.shards).map(({ file }) => read(file)));
  const total = summary.direct + summary.provincial + summary.regional + summary.national;
  assert.equal(total, manifest.counts.locations);
  assert.equal(summary.direct, manifest.counts.verifiedLocations);
  console.log(JSON.stringify(summary, null, 2));
}
