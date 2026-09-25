import * as THREE from "three";

export const ILLUSTRATED_PHASES = {
  Sunny: {
    zenith: 0x0875ba, mid: 0x249fdb, horizon: 0x94ccec,
    sunColor: 0xfff1da, skyColor: 0xbecfe2, groundColor: 0xa5b3ba,
    sunIntensity: 2.3, hemiIntensity: 2.05, exposure: 1.0,
    sunDirection: [-.76, .48, .44], fogDensity: .0017, heightFalloff: .024,
  },
  Dusk: {
    zenith: 0x435f91, mid: 0xb98d9b, horizon: 0xf4c6a6,
    sunColor: 0xffb77d, skyColor: 0xa9afcb, groundColor: 0x73735b,
    sunIntensity: 1.15, hemiIntensity: .65, exposure: .92,
    sunDirection: [-.82, .24, .38], fogDensity: .0031, heightFalloff: .025,
  },
  Night: {
    zenith: 0x101c37, mid: 0x314363, horizon: 0x697489,
    sunColor: 0xa6bbdf, skyColor: 0x788dae, groundColor: 0x485b64,
    sunIntensity: .12, hemiIntensity: .27, exposure: .76,
    sunDirection: [-.55, .55, .62], fogDensity: .0044, heightFalloff: .03,
  },
};

export function resolvePhase(name) { return ILLUSTRATED_PHASES[name] || ILLUSTRATED_PHASES.Sunny; }

export function shadowSettings(quality = "high") {
  const mapSize = quality === "balanced" ? 2048 : 4096;
  const span = 156;
  const texelWorld = span / mapSize;
  return { mapSize, span, texelWorld, normalBias: texelWorld * 1.5,
    bias: -.00035 * texelWorld / (span / 2048), near: 1, far: 220 };
}

export function createIllustratedLighting({ scene, camera, renderer, quality = "high" }) {
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  const direction = new THREE.Vector3();
  const neighbourhood = new THREE.Vector3();
  sun.castShadow = true;
  const shadows = shadowSettings(quality);
  sun.shadow.mapSize.set(shadows.mapSize, shadows.mapSize);
  sun.shadow.bias = shadows.bias;
  sun.shadow.normalBias = shadows.normalBias;
  sun.shadow.radius = 1;
  Object.assign(sun.shadow.camera, { left: -shadows.span / 2, right: shadows.span / 2,
    top: shadows.span / 2, bottom: -shadows.span / 2, near: shadows.near, far: shadows.far });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(hemi, sun, sun.target);

  let phase = resolvePhase("Sunny");
  function setPhase(name) {
    phase = resolvePhase(name);
    hemi.color.setHex(phase.skyColor);
    hemi.groundColor.setHex(phase.groundColor);
    hemi.intensity = phase.hemiIntensity;
    sun.color.setHex(phase.sunColor);
    sun.intensity = phase.sunIntensity;
    direction.fromArray(phase.sunDirection).normalize();
    renderer.toneMappingExposure = phase.exposure;
    update(0);
  }
  function update(_dt, context = {}) {
    const source = context.shadowCenter || camera.position;
    neighbourhood.set(source.x, 0, source.z);
    sun.target.position.copy(neighbourhood);
    sun.position.copy(neighbourhood).addScaledVector(direction, 110);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }
  function setEnabled(enabled) { hemi.visible = sun.visible = Boolean(enabled); }
  function dispose() { scene.remove(hemi, sun, sun.target); sun.shadow.map?.dispose(); }
  setPhase("Sunny");
  return { sun, setPhase, update, setEnabled, dispose };
}
