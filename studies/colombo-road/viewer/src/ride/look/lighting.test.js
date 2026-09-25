import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createIllustratedLighting, ILLUSTRATED_PHASES, resolvePhase, shadowSettings } from "./lighting.js";

test("illustrated phases provide complete, bounded lighting and sky values", () => {
  assert.deepEqual(Object.keys(ILLUSTRATED_PHASES), ["Sunny", "Dusk", "Night"]);
  for (const phase of Object.values(ILLUSTRATED_PHASES)) {
    for (const key of ["zenith", "mid", "horizon", "sunColor", "skyColor", "groundColor"]) {
      assert.ok(Number.isInteger(phase[key]) && phase[key] >= 0 && phase[key] <= 0xffffff, key);
    }
    for (const key of ["sunIntensity", "hemiIntensity", "exposure", "fogDensity", "heightFalloff"]) {
      assert.ok(Number.isFinite(phase[key]) && phase[key] > 0, key);
    }
    assert.ok(phase.sunIntensity <= 5 && phase.hemiIntensity <= 3 && phase.exposure <= 2);
    assert.ok(phase.fogDensity < .02 && phase.heightFalloff < .2);
    assert.equal(phase.sunDirection.length, 3);
    assert.ok(phase.sunDirection.every((component) => Number.isFinite(component) && Math.abs(component) <= 1));
    assert.ok(phase.sunDirection[1] > 0);
  }
  assert.ok(ILLUSTRATED_PHASES.Sunny.sunIntensity > ILLUSTRATED_PHASES.Dusk.sunIntensity);
  assert.ok(ILLUSTRATED_PHASES.Dusk.sunIntensity > ILLUSTRATED_PHASES.Night.sunIntensity);
  assert.ok(ILLUSTRATED_PHASES.Sunny.hemiIntensity / ILLUSTRATED_PHASES.Sunny.sunIntensity > .8);
  assert.equal(ILLUSTRATED_PHASES.Sunny.sunColor, 0xfff1da);
  assert.ok(new THREE.Color(ILLUSTRATED_PHASES.Sunny.zenith).b > new THREE.Color(ILLUSTRATED_PHASES.Sunny.zenith).r);
  assert.ok(new THREE.Color(ILLUSTRATED_PHASES.Sunny.horizon).b > new THREE.Color(ILLUSTRATED_PHASES.Sunny.horizon).r);
  assert.equal(resolvePhase("Unknown"), ILLUSTRATED_PHASES.Sunny);
});

test("shadow offsets track world texel size within the local camera span", () => {
  const balanced = shadowSettings("balanced"), high = shadowSettings("high");
  assert.equal(balanced.mapSize, 2048);
  assert.equal(high.mapSize, 4096);
  assert.equal(balanced.span, 156);
  assert.equal(balanced.texelWorld, 156 / 2048);
  assert.equal(high.texelWorld, balanced.texelWorld / 2);
  assert.equal(balanced.normalBias / balanced.texelWorld, 1.5);
  assert.equal(high.normalBias / high.texelWorld, 1.5);
  assert.equal(high.bias, balanced.bias / 2);
  assert.ok(balanced.normalBias > .1 && balanced.normalBias < .12);
  assert.equal(balanced.near, 1);
  assert.equal(balanced.far, 220);
  assert.ok(balanced.far > 110 + balanced.span / 2);
});

test("illustrated lights own their scene nodes and follow the camera neighbourhood", () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), renderer = { toneMappingExposure: 1 };
  camera.position.set(38, 5, -17);
  const look = createIllustratedLighting({ scene, camera, renderer, quality: "balanced" });
  assert.equal(look.sun.shadow.mapSize.x, 2048);
  assert.equal(look.sun.shadow.mapSize.y, 2048);
  assert.equal(look.sun.shadow.normalBias, shadowSettings("balanced").normalBias);
  assert.equal(look.sun.shadow.bias, shadowSettings("balanced").bias);
  assert.equal(look.sun.shadow.camera.far, 220);
  assert.equal(look.sun.target.position.x, 38);
  assert.equal(look.sun.target.position.z, -17);
  look.update(0, { shadowCenter: { x: 0, z: 0 } });
  assert.equal(look.sun.target.position.x, 0);
  assert.equal(look.sun.target.position.z, 0);
  look.setPhase("Dusk");
  assert.equal(renderer.toneMappingExposure, ILLUSTRATED_PHASES.Dusk.exposure);
  look.setEnabled(false);
  assert.equal(look.sun.visible, false);
  look.dispose();
  assert.equal(scene.children.length, 0);
  const high = createIllustratedLighting({ scene, camera, renderer, quality: "high" });
  assert.equal(high.sun.shadow.mapSize.x, 4096);
  high.dispose();
});
