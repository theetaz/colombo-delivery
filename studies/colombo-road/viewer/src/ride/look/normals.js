import * as THREE from "three";
import { Pass } from "three/addons/postprocessing/Pass.js";

export function createContourMaterial(base) {
  if (!base?.isMeshStandardMaterial) return null;
  const material = base.clone();
  material.transparent = false; material.blending = THREE.NoBlending;
  material.depthWrite = true; material.toneMapped = false; material.fog = false;
  material.dithering = false; material.alphaHash = false;
  if (material.isMeshPhysicalMaterial) material.transmission = 0;
  const compile = base.onBeforeCompile, key = base.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    // Keep the original vertex hook for wind, skinning and morph deformation.
    compile.call(base, shader, renderer);
    shader.uniforms.contourAlphaCutoff = { value: base.transparent && !base.alphaTest ? .5 : 0 };
    const start = shader.fragmentShader.indexOf("#include <normal_fragment_maps>");
    if (start < 0) throw new Error("Contour material requires the standard surface-normal chunk");
    shader.fragmentShader = `uniform float contourAlphaCutoff;\n${shader.fragmentShader.slice(0, start)}
      if (diffuseColor.a < contourAlphaCutoff) discard;
      gl_FragColor = vec4(normalize(normal) * .5 + .5, 1.0);
    }`;
  };
  material.customProgramCacheKey = () => `${key.call(base)}:contour-surface-normal-1`;
  return material;
}

export function createNormalPass({ scene, camera, quality }) {
  const pass = new Pass(), cache = new Map();
  const hiddenMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  target.texture.name = "IllustratedSurfaceNormals";
  pass.needsSwap = false;
  pass.normalTexture = target.texture;
  const clearColor = new THREE.Color();
  function normalMaterial(base) {
    if (!cache.has(base)) cache.set(base, createContourMaterial(base));
    return cache.get(base);
  }
  pass.render = (renderer) => {
    const changed = [], background = scene.background, override = scene.overrideMaterial;
    const previousTarget = renderer.getRenderTarget(), clearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    const shadowUpdate = renderer.shadowMap.autoUpdate, shadowDirty = renderer.shadowMap.needsUpdate;
    try {
      scene.traverseVisible((object) => {
        if (!object.isMesh && !object.isSprite && !object.isPoints && !object.isLine) return;
        const original = object.material;
        const list = Array.isArray(original) ? original : [original];
        changed.push({ object, original });
        const convert = (material) => !object.isMesh || !material?.isMeshStandardMaterial ||
          (material.transparent && !material.alphaTest && !material.map && !material.alphaMap)
          ? hiddenMaterial : normalMaterial(material);
        // Hide only the draw, not the object subtree: props may own supported children.
        object.material = Array.isArray(original) ? list.map(convert) : convert(original);
      });
      scene.background = null; scene.overrideMaterial = null;
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
      renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(target); renderer.clear();
      renderer.render(scene, camera);
    } finally {
      for (const { object, original } of changed) object.material = original;
      scene.background = background; scene.overrideMaterial = override;
      renderer.shadowMap.autoUpdate = shadowUpdate; renderer.shadowMap.needsUpdate = shadowDirty;
      renderer.setClearColor(clearColor, clearAlpha); renderer.setRenderTarget(previousTarget);
    }
  };
  pass.setSize = (w, h) => {
    const scale = quality === "high" ? 1 : .75;
    target.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  };
  pass.dispose = () => { for (const material of cache.values()) material?.dispose(); cache.clear(); hiddenMaterial.dispose(); target.dispose(); };
  return pass;
}
