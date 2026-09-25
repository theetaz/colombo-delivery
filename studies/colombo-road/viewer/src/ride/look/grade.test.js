import test from "node:test";
import assert from "node:assert/strict";
import { gradeLinearColor } from "./grade.js";

const luma = ([r, g, b]) => r * .2126 + g * .7152 + b * .0722;
test("grade preserves black and dark luminance without crushing contrast", () => {
  assert.deepEqual(gradeLinearColor([0, 0, 0]), [0, 0, 0]);
  for (const level of [.005, .02, .04, .18, .4]) {
    const result = luma(gradeLinearColor([level, level, level]));
    assert.ok(result > level * .99 && result < level * 1.01);
  }
  assert.ok(luma(gradeLinearColor([.7, .7, .7])) > .7);
  const green = gradeLinearColor([.12, .4, .09]);
  assert.ok(green[1] - green[0] > .28);
  assert.ok(gradeLinearColor([.05, .32, .75])[2] > .75);
});

test("vignette reduces even extreme corner light by only 1.5 percent", () => {
  const center = gradeLinearColor([.5, .3, .15]), corner = gradeLinearColor([.5, .3, .15], 1);
  center.forEach((value, i) => assert.ok(Math.abs(corner[i] / value - .985) < 1e-12));
});
