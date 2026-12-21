import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { classifyStaleness, validatePhoneEntry } from "../scripts/lib/telecom.mjs";
import { validateDataset } from "../scripts/validate.mjs";

const REF_DATE = "2026-12-11";

function makeEntry(overrides = {}) {
  return {
    display: "(02) 8790-2300",
    dial: "+63287902300",
    type: "landline",
    verified_at: "2026-12-11",
    source_url: "https://redcross.org.ph/",
    ...overrides,
  };
}

test("accepts valid NTC 8-digit NCR landlines", () => {
  for (const [display, dial] of [
    ["(02) 8790-2300", "+63287902300"],
    ["(02) 7989-8727", "+63279898727"],
    ["(02) 3123-4567", "+63231234567"],
    ["(02) 5123-4567", "+63251234567"],
  ]) {
    const res = validatePhoneEntry(makeEntry({ display, dial }), {
      referenceDate: REF_DATE,
    });
    assert.deepEqual(res.errors, [], `Expected no errors for ${dial}`);
  }
});

test("rejects stale 7-digit NCR landline", () => {
  const res = validatePhoneEntry(
    makeEntry({ display: "(02) 790-2300", dial: "+6327902300" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(res.errors.some((e) => e.includes("7-digit NCR")));
});

test("rejects invalid NCR 8-digit exchange prefix", () => {
  const res = validatePhoneEntry(
    makeEntry({ display: "(02) 4123-4567", dial: "+63241234567" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(res.errors.some((e) => e.includes("Invalid NCR landline")));
});

test("accepts valid provincial NTC area codes and rejects invalid ones", () => {
  const valid = validatePhoneEntry(
    makeEntry({
      display: "(032) 262-1424",
      dial: "+63322621424",
      source_url: "https://www.cebucity.gov.ph/",
    }),
    { referenceDate: REF_DATE }
  );
  assert.deepEqual(valid.errors, []);

  const invalid = validatePhoneEntry(
    makeEntry({
      display: "(099) 262-1424",
      dial: "+63992621424",
      source_url: "https://www.cebucity.gov.ph/",
    }),
    { referenceDate: REF_DATE }
  );
  assert.ok(invalid.errors.some((e) => e.includes("Invalid provincial landline")));
});

test("validates 11-digit mobiles including DITO 0895-0898 and soft-warns on MNP mismatch", () => {
  const dito = validatePhoneEntry(
    makeEntry({
      display: "0895-123-4567",
      dial: "+638951234567",
      type: "mobile",
      carrier: "dito",
    }),
    { referenceDate: REF_DATE }
  );
  assert.deepEqual(dito.errors, []);
  assert.deepEqual(dito.warnings, []);

  const badDito = validatePhoneEntry(
    makeEntry({
      display: "0894-123-4567",
      dial: "+638941234567",
      type: "mobile",
      carrier: "dito",
    }),
    { referenceDate: REF_DATE }
  );
  assert.ok(badDito.errors.some((e) => e.includes("Invalid PH mobile")));

  // Carrier mismatch under MNP RA 11202 must warn, not error
  const ported = validatePhoneEntry(
    makeEntry({
      display: "0917-847-5757",
      dial: "+639178475757",
      type: "mobile",
      carrier: "smart",
    }),
    { referenceDate: REF_DATE }
  );
  assert.deepEqual(ported.errors, []);
  assert.ok(ported.warnings.some((w) => w.includes("MNP RA 11202")));
});

test("rejects deprecated Patrol 117", () => {
  const res = validatePhoneEntry(
    makeEntry({ display: "117", dial: "117", type: "short_code" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(res.errors.some((e) => e.includes("117")));
});

test("rejects display/dial digit mismatch", () => {
  const res = validatePhoneEntry(
    makeEntry({ display: "(02) 8790-2301", dial: "+63287902300" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(res.errors.some((e) => e.includes("digits do not match")));
});

test("rejects future verified_at date and invalid calendar date", () => {
  const future = validatePhoneEntry(makeEntry({ verified_at: "2026-12-12" }), {
    referenceDate: REF_DATE,
  });
  assert.ok(future.errors.some((e) => e.includes("Future verified_at")));

  const badCal = validatePhoneEntry(makeEntry({ verified_at: "2026-02-30" }), {
    referenceDate: REF_DATE,
  });
  assert.ok(badCal.errors.some((e) => e.includes("Invalid verified_at")));
});

test("enforces HTTPS except legacy .gov.ph and blocks shorteners/spam domains", () => {
  const legacyGovHttp = validatePhoneEntry(
    makeEntry({ source_url: "http://www.ncmh.gov.ph/" }),
    { referenceDate: REF_DATE }
  );
  assert.deepEqual(legacyGovHttp.errors, []);
  assert.equal(legacyGovHttp.sourceTier, "tierA");

  const nonGovHttp = validatePhoneEntry(
    makeEntry({ source_url: "http://redcross.org.ph/" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(nonGovHttp.errors.some((e) => e.includes(".gov.ph")));

  const shortener = validatePhoneEntry(
    makeEntry({ source_url: "https://bit.ly/ph-hotline" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(shortener.errors.some((e) => e.includes("shorteners")));

  const blog = validatePhoneEntry(
    makeEntry({ source_url: "https://manila-hotlines.blogspot.com/" }),
    { referenceDate: REF_DATE }
  );
  assert.ok(blog.errors.some((e) => e.includes("blocked")));
});

test("classifies staleness aging buckets accurately", () => {
  assert.equal(classifyStaleness("2026-12-11", REF_DATE).bucket, "fresh");
  assert.equal(classifyStaleness("2026-06-14", REF_DATE).bucket, "fresh"); // 180d
  assert.equal(classifyStaleness("2026-06-13", REF_DATE).bucket, "aging"); // 181d
  assert.equal(classifyStaleness("2025-12-11", REF_DATE).bucket, "aging"); // 365d
  assert.equal(classifyStaleness("2025-12-10", REF_DATE).bucket, "stale"); // 366d
  assert.equal(classifyStaleness("2024-12-10", REF_DATE).bucket, "expired"); // 731d
});

test("flags duplicate numbers across unrelated LGUs", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "eph-dup-"));
  try {
    fs.cpSync(path.resolve("data"), tmpDir, { recursive: true });
    const ncrPath = path.join(tmpDir, "ncr.json");
    const ncr = JSON.parse(fs.readFileSync(ncrPath, "utf8"));
    ncr.locations["1380100000"].contacts = [
      {
        id: "lgu-13801-dup-test",
        agency: "Caloocan Test",
        category: "drrmo",
        numbers: [
          {
            display: "(02) 8643-0000",
            dial: "+63286430000",
            type: "landline",
            verified_at: "2026-12-11",
            source_url: "https://caloocancity.gov.ph/",
          },
        ],
      },
    ];
    fs.writeFileSync(ncrPath, JSON.stringify(ncr, null, 2));
    const res = validateDataset({ dataDir: tmpDir });
    assert.deepEqual(res.errors, []);
    assert.ok(res.warnings.some((w) => w.includes("+63286430000")));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
