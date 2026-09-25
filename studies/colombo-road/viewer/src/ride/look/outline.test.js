import test from "node:test";
import assert from "node:assert/strict";
import { depthContourStrength, skyContourStrength } from "./outline.js";

const quantize = (value) => Math.round(value * 16777215) / 16777215;
test("receding flat planes produce no contour even after 24-bit depth quantization", () => {
  for (const center of [.9, .98, .995, .999]) for (const slope of [.000001, .00001, .0001, .0003]) {
    const points = [center, center - slope, center + slope, center - slope * 2, center + slope * 2];
    assert.equal(depthContourStrength(...points), 0);
    assert.equal(depthContourStrength(...points.map(quantize)), 0);
  }
});

test("silhouettes ink the foreground but suppress the matching background halo", () => {
  assert.ok(depthContourStrength(.98, .979, 1, .98, .98) > .9);
  assert.equal(depthContourStrength(1, .98, 1, 1, 1), 0);
  assert.equal(depthContourStrength(.99, .99, .99, .99, .99), 0);
});


test("sky silhouette boost excludes creases, grazing planes and the sky side", () => {
  assert.equal(skyContourStrength(.98, .98, 1, .98, .98), 1);
  assert.equal(skyContourStrength(1, .98, 1, 1, 1), 0);
  assert.equal(skyContourStrength(.98, .98, .99, .98, .98), 0);
  assert.equal(skyContourStrength(.98, .979, .981, .978, .982), 0);
});
