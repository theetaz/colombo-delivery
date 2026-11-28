import test from "node:test";
import assert from "node:assert/strict";
import { createFrameAverage, parseLookOptions } from "./options.js";

test("original is the default; recognised URL look and quality override options", () => {
  assert.deepEqual(parseLookOptions(), { wallTintStrength: .6, look: "original", quality: "balanced" });
  assert.deepEqual(parseLookOptions({}, "?look=illustrated&quality=high"), { wallTintStrength: .6, look: "illustrated", quality: "high" });
  assert.deepEqual(parseLookOptions({ wallTintStrength: .6, look: "illustrated", quality: "high" }, "?look=original&quality=balanced"), { wallTintStrength: .6, look: "original", quality: "balanced" });
  assert.deepEqual(parseLookOptions({ wallTintStrength: .6, look: "illustrated", quality: "high" }, "?look=nope&quality=ultra"), { wallTintStrength: .6, look: "illustrated", quality: "high" });
  assert.deepEqual(parseLookOptions({ wallTintStrength: .6, look: "invalid", quality: "invalid" }, "?look=Illustrated"), { wallTintStrength: .6, look: "original", quality: "balanced" });
});

test("frame average rolls over and can restart after a look change", () => {
  const average = createFrameAverage(3);
  assert.equal(average.value(), 0);
  [10, 20, 30].forEach((value) => average.add(value));
  assert.equal(average.value(), 20);
  assert.equal(average.add(40), 30);
  assert.equal(average.add(NaN), 30);
  average.reset(); assert.equal(average.add(16.7), 16.7);
});


test("wall tint strength is bounded and can be disabled", () => {
  for (const [input, expected] of [[0, 0], [.35, .35], [-1, 0], [2, 1], [NaN, .6]]) {
    assert.equal(parseLookOptions({ wallTintStrength: input }).wallTintStrength, expected);
  }
});
