import assert from "node:assert/strict";
import test from "node:test";
import { checkFacebookSource, indexPages } from "../scripts/lib/lgu-pages.mjs";

const psgc = "0331400000";
const other = "1381300000";
const spine = new Set([psgc, other]);
const page = {
  agency: "Example city",
  page_url: "https://www.facebook.com/ExampleCity",
  evidence_url: "https://example.gov.ph/contact",
  checked_at: "2026-12-20",
};

function check(records) {
  const errors = [];
  const owners = indexPages(records, spine, "2026-12-21", errors);
  return { errors, owners };
}

test("requires government evidence, a known place and valid check date", () => {
  for (const change of [
    { evidence_url: "https://example.gov.ph.fake.test" }, { evidence_url: page.page_url },
    { page_url: page.page_url + "/posts/123" }, { page_url: "https://www.facebook.com/groups" },
    { checked_at: "2026-12-22" }, { checked_at: "2026-02-30" }, { phone: "private" },
  ]) assert.ok(check({ [psgc]: [{ ...page, ...change }] }).errors.length);
  for (const invalid of [null, [], { unknown: [page] }, { [psgc]: [] }]) assert.ok(check(invalid).errors.length);
});

test("disallows the same page across LGUs regardless of case or trailing slash", () => {
  const duplicate = { ...page, page_url: page.page_url.toLowerCase() + "/" };
  assert.match(check({ [psgc]: [page], [other]: [duplicate] }).errors[0], /duplicate/);
});

test("matches a post to the exact registered page and location", () => {
  const { errors, owners } = check({ [psgc]: [page] });
  assert.deepEqual(errors, []);
  const post = page.page_url + "/posts/pfbid012";
  assert.equal(checkFacebookSource(post, psgc, owners), undefined);
  assert.equal(checkFacebookSource(page.evidence_url, psgc, owners), undefined);
  assert.ok(checkFacebookSource(post, other, owners));
  for (const link of [page.page_url, post + "?tracking=1", post + "/comments", "https://fb.me/link",
    "https://www.facebook.com/ExampleCity2/posts/123", "https://www.facebook.com/share/p/123"]) {
    assert.ok(checkFacebookSource(link, psgc, owners));
  }
});

test("blocks non-page routes and noncanonical Facebook hosts", () => {
  for (const path of ["photo.php", "newsfeed", "story.php", "events", "login"]) {
    assert.ok(check({ [psgc]: [{ ...page, page_url: "https://www.facebook.com/" + path }] }).errors.length);
  }
  assert.ok(checkFacebookSource("https://www.facebook.com./Other/posts/123", psgc, new Map()));
});

test("both numeric page formats identify the same publisher", () => {
  const profiles = ["profile.php?id=123456", "p/Example-City-123456"].map(path => ({
    ...page, page_url: "https://www.facebook.com/" + path,
  }));
  for (const profile of profiles) {
    const { errors, owners } = check({ [psgc]: [profile] });
    assert.deepEqual(errors, []);
    assert.equal(checkFacebookSource("https://www.facebook.com/123456/posts/987", psgc, owners), undefined);
  }
  assert.ok(check({ [psgc]: profiles }).errors.length);
});

test("the reviewed Puerto Princesa domain is specific to that city", () => {
  const city = { ...page, evidence_url: "https://puertoprincesa.ph/" };
  assert.ok(check({ [psgc]: [city] }).errors.length);
  const errors = [];
  indexPages({ "1731500000": [city] }, new Set(["1731500000"]), "2026-12-21", errors);
  assert.deepEqual(errors, []);
});

test("dataset validation rejects Facebook posts for a different city", async () => {
  const { validateDataset } = await import("../scripts/validate.mjs");
  const { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(tmpdir() + "/registry-");
  try {
    cpSync("data", dir, { recursive: true });
    const file = dir + "/ncr.json";
    const ncr = JSON.parse(readFileSync(file));
    ncr.locations[other].contacts[0].numbers[0].source_url = "https://www.facebook.com/olongapopublicaffairs/posts/123";
    writeFileSync(file, JSON.stringify(ncr));
    const { errors } = validateDataset({ dataDir: dir });
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Facebook sources/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
