import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { createIllustratedSky } from "./sky.js";
import { createIllustratedLighting } from "./lighting.js";
import { createIllustratedToon } from "./toon.js";
import { createIllustratedAtmosphere, createAtmospherePass } from "./atmosphere.js";
import { createNormalPass } from "./normals.js";
import { createOutlinePass } from "./outline.js";
import { createGradePass } from "./grade.js";
import { parseLookOptions } from "./options.js";

export { parseLookOptions } from "./options.js";

export function createIllustratedLook({ renderer, scene, camera, options = {} }) {
  const { quality, wallTintStrength } = parseLookOptions(options);
  const size = renderer.getSize(new THREE.Vector2());
  const original = {
    background: scene.background, fog: scene.fog, exposure: renderer.toneMappingExposure,
    shadowType: renderer.shadowMap.type,
    lights: [],
  };
  // Existing civic point lights continue to work in every phase.
  scene.traverse((object) => {
    if (object.isDirectionalLight || object.isHemisphereLight) original.lights.push([object, object.visible]);
  });
  const toon = createIllustratedToon({ wallTintStrength });
  const lighting = createIllustratedLighting({ scene, camera, renderer, quality });
  const sky = createIllustratedSky({ scene, camera });
  const atmosphere = createIllustratedAtmosphere({ scene, camera, options });
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality === "high" ? 4 : 2 });
  target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const composer = new EffectComposer(renderer, target);
  const normals = createNormalPass({ scene, camera, quality });
  const outline = createOutlinePass({ camera, quality, normalTexture: normals.normalTexture, pixelRatio: renderer.getPixelRatio() });
  const haze = createAtmospherePass({ camera, contourTexture: outline.contourTexture });
  const passes = [new RenderPass(scene, camera), normals, outline, haze, createGradePass(), new OutputPass()];
  passes.forEach((pass) => composer.addPass(pass));
  const sunDirection = new THREE.Vector3();
  let enabled = false, disposed = false, phase = options.phase || "Sunny", delta = 0;

  function applyToObject(root) { toon.applyToObject(root); }
  function setPhase(name) {
    phase = name;
    if (!enabled) return;
    scene.background = null; scene.fog = null;
    lighting.setPhase(name); sky.setPhase(name); atmosphere.setPhase(name);
    haze.uniforms.horizon.value.copy(atmosphere.fogUniforms.color.value);
    haze.uniforms.density.value = atmosphere.fogUniforms.density.value;
    haze.uniforms.heightFalloff.value = atmosphere.fogUniforms.heightFalloff.value;
  }
  function setEnabled(value) {
    if (disposed || enabled === Boolean(value)) return;
    enabled = Boolean(value);
    toon.setEnabled(enabled); lighting.setEnabled(enabled); sky.setEnabled(enabled); atmosphere.setEnabled(enabled);
    original.lights.forEach(([light, visible]) => { light.visible = enabled ? false : visible; });
    renderer.shadowMap.type = enabled ? THREE.PCFShadowMap : original.shadowType;
    renderer.shadowMap.needsUpdate = true;
    if (enabled) setPhase(phase);
    else {
      scene.background = original.background; scene.fog = original.fog;
      renderer.toneMappingExposure = original.exposure;
    }
  }
  function resize(w, h) { if (w > 0 && h > 0) composer.setSize(w, h); }
  function update(dt, context = {}) {
    if (!enabled || disposed) return;
    delta = Math.max(0, dt);
    lighting.update(delta, context);
    sunDirection.subVectors(lighting.sun.position, lighting.sun.target.position).normalize();
    sky.update(delta, { ...context, sunDirection }); atmosphere.update(delta, context);
    haze.uniforms.density.value = atmosphere.fogUniforms.density.value * (context.weather === "Rain" ? 2.4 : 1);
  }
  function render() {
    if (!enabled || disposed) { renderer.render(scene, camera); return; }
    const autoReset = renderer.info.autoReset;
    renderer.info.autoReset = false; renderer.info.reset();
    try { composer.render(delta); } finally { renderer.info.autoReset = autoReset; }
  }
  function dispose() {
    if (disposed) return;
    setEnabled(false); disposed = true;
    toon.dispose(); sky.dispose(); atmosphere.dispose(); lighting.dispose();
    passes.forEach((pass) => pass.dispose()); composer.dispose();
  }
  applyToObject(scene); resize(size.x, size.y); setEnabled(true);
  return {
    applyToObject, update, render, resize, setEnabled, setPhase, dispose,
    stats: () => ({ renderPasses: enabled ? passes.length : 1, quality, outlineResolution: enabled ? outline.resolution() : null, shadowMapSize: enabled ? lighting.sun.shadow.mapSize.x : null }),
  };
}
