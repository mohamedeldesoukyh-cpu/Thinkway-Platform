import assert from "node:assert/strict";
import test from "node:test";
import { audienceDnaValue } from "./dna-value";
test("reads canonical envelope values without inventing missing audience facts", () => {
  assert.deepEqual(audienceDnaValue({value: ["ar", "en"], confidence: 1}), ["ar", "en"]);
  assert.equal(audienceDnaValue({value: 85}), 85);
  assert.equal(audienceDnaValue({value: null}), null);
  assert.equal(audienceDnaValue(65), 65);
  assert.equal(audienceDnaValue(undefined), undefined);
});
