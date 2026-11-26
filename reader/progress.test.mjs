import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePracticeRecord } from "./progress.mjs";

const identity = { course: "meeting", revision: 1, signature: "content-signature" };
const items = [{ item: "bank/recall", revision: 2, objectives: ["explain"] }];
const record = () => ({ format: "education-progress/1", ...identity, records: [
  { item: "bank/recall", revision: 2, result: "self-reported", at: "2026-11-26T19:00:00.000Z", objectives: ["untrusted"], response: "Private response" }
] });

test("restores practice outcomes using canonical objectives and discards responses", () => {
  const restored = parsePracticeRecord(record(), identity, items);
  assert.deepEqual(restored.get("bank/recall"), {
    item: "bank/recall", revision: 2, result: "self-reported", at: "2026-11-26T19:00:00.000Z", objectives: ["explain"]
  });
});

for (const field of ["course", "revision", "signature"]) {
  test(`rejects mismatched practice ${field}`, () => {
    assert.throws(() => parsePracticeRecord({ ...record(), [field]: "other" }, identity, items), /exact learning package/);
  });
}

test("rejects unknown and duplicate items, changed revisions and fabricated results", () => {
  for (const patch of [{ item: "unknown" }, { revision: 3 }, { result: "mastered" }, { at: "invalid" }]) {
    const data = record();
    Object.assign(data.records[0], patch);
    assert.throws(() => parsePracticeRecord(data, identity, items), /invalid item/);
  }
  const data = record();
  data.records.push(data.records[0]);
  assert.throws(() => parsePracticeRecord(data, identity, [...items, ...items]), /invalid item/);
});
