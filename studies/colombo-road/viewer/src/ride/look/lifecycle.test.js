import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createIllustratedLook } from "./index.js";
import { createOutlinePass } from "./outline.js";
import { createAtmospherePass } from "./atmosphere.js";

function rendererStub() {
  let target = null, clearAlpha = 1;
  const clearColor = new THREE.Color(0x123456);
  return {
    getPixelRatio: () => 1.55, getSize: (size) => size.set(1440, 900),
    shadowMap: { type: THREE.PCFShadowMap, autoUpdate: true, needsUpdate: false }, toneMappingExposure: .8,
    toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace,
    getRenderTarget: () => target, setRenderTarget: (value) => { target = value; },
    getClearColor: (value) => value.copy(clearColor), getClearAlpha: () => clearAlpha,
    setClearColor(value, alpha) { clearColor.set(value); clearAlpha = alpha; },
    autoClear: true, clear() {},
    info: { autoReset: true, render: { calls: 0 }, reset() { this.render.calls = 0; } },
    render() { this.info.render.calls++; },
  };
}

test("look restores original objects, fog, exposure and light visibility across toggles", () => {
  const renderer = rendererStub(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, .12, 1500);
  const background = new THREE.Color(0xbfd4d8), fog = new THREE.FogExp2(0xbfd4d8, .0025);
  scene.background = background; scene.fog = fog;
  const sun = new THREE.DirectionalLight(), hidden = new THREE.HemisphereLight(), civic = new THREE.PointLight();
  hidden.visible = false;
  const base = new THREE.MeshStandardMaterial(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), base);
  scene.add(sun, hidden, civic, mesh);
  const originals = [...scene.children];
  const look = createIllustratedLook({ renderer, scene, camera, options: { quality: "balanced" } });
  assert.equal(scene.fog, null); assert.equal(sun.visible, false); assert.equal(civic.visible, true);
  assert.notEqual(mesh.material, base);
  look.update(.016, { weather: "Rain" }); look.render();
  assert.equal(renderer.info.autoReset, true);
  // This stub verifies pass orchestration, not GPU draw-call measurements.
  assert.equal(renderer.info.render.calls, 6);
  assert.deepEqual(look.stats().outlineResolution, [1674, 1046]);
  assert.equal(look.stats().shadowMapSize, 2048);
  look.setPhase("Night"); look.setEnabled(false);
  assert.equal(mesh.material, base); assert.equal(scene.background, background); assert.equal(scene.fog, fog);
  assert.equal(sun.visible, true); assert.equal(hidden.visible, false); assert.equal(civic.visible, true);
  assert.equal(renderer.toneMappingExposure, .8); assert.equal(renderer.shadowMap.type, THREE.PCFShadowMap);
  assert.equal(look.stats().renderPasses, 1);
  const fresh = new THREE.Mesh(mesh.geometry, base); scene.add(fresh);
  look.applyToObject(fresh); look.setEnabled(true); assert.notEqual(fresh.material, base);
  look.resize(800, 600); assert.deepEqual(look.stats().outlineResolution, [930, 698]);
  look.dispose(); look.dispose();
  assert.equal(fresh.material, base);
  assert.deepEqual(scene.children, [...originals, fresh]);
  mesh.geometry.dispose(); base.dispose();
});

test("haze binds the real render-target contour texture instead of cloning it", () => {
  const camera = new THREE.PerspectiveCamera(45, 1, .12, 1500);
  const outline = createOutlinePass({ camera, quality: "high" });
  const haze = createAtmospherePass({ camera, contourTexture: outline.contourTexture });
  assert.equal(haze.uniforms.tContours.value, outline.contourTexture);
  outline.setSize(1440, 900); assert.deepEqual(outline.resolution(), [1440, 900]);
  assert.equal(outline.needsSwap, false);
  const depth = new THREE.DepthTexture(1440, 900), texture = new THREE.Texture();
  const renderer = rendererStub();
  haze.render(renderer, {}, { texture, depthTexture: depth });
  assert.equal(haze.uniforms.tDepth.value, depth);
  assert.deepEqual(haze.uniforms.contourStep.value.toArray(), [1 / 1440, 1 / 900]);
  outline.setSize(800, 600);
  haze.render(renderer, {}, { texture, depthTexture: depth });
  assert.deepEqual(haze.uniforms.contourStep.value.toArray(), [1 / 800, 1 / 600]);
  outline.dispose(); haze.dispose(); depth.dispose(); texture.dispose();
});


test("contour sampling uses whole pixels at standard and capped pixel ratios", () => {
  for (const pixelRatio of [1, 1.55]) {
    const pass = createOutlinePass({ camera: new THREE.PerspectiveCamera(), quality: "balanced", pixelRatio });
    assert.equal(pass.uniforms.tapPixels.value, pixelRatio === 1 ? 1 : 2);
    pass.dispose();
  }
});
