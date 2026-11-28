import * as THREE from "three";
import { resolvePhase } from "./lighting.js";

const CLOUD_SPECS = [
  { azimuth: 8, elevation: 8, halfWidth: 8.4, halfHeight: 6.3, count: 12, band: "lower" },
  { azimuth: 69, elevation: 11, halfWidth: 7, halfHeight: 4.9, count: 10, band: "lower" },
  { azimuth: 128, elevation: 9, halfWidth: 9.1, halfHeight: 5.6, count: 14, band: "lower" },
  { azimuth: 188, elevation: 12, halfWidth: 7.7, halfHeight: 4.2, count: 11, band: "lower" },
  { azimuth: 248, elevation: 8, halfWidth: 8.4, halfHeight: 5.6, count: 12, band: "lower" },
  { azimuth: 309, elevation: 11, halfWidth: 7.7, halfHeight: 4.9, count: 10, band: "lower" },
  { azimuth: 43, elevation: 34, halfWidth: 4.9, halfHeight: 3.5, count: 7, band: "upper" },
  { azimuth: 225, elevation: 42, halfWidth: 4.2, halfHeight: 2.8, count: 6, band: "upper" },
];

const radians = (degrees) => degrees * Math.PI / 180;
const FULL_TURN = Math.PI * 2;
export const CLOUD_DRIFT_RADIANS_PER_SECOND = .00009;

export function advanceCloudYaw(yaw, dt) {
  return (yaw + Math.max(0, dt) * CLOUD_DRIFT_RADIANS_PER_SECOND) % FULL_TURN;
}

export function createCloudLayout(seed = 42871) {
  let state = (seed >>> 0) || 1;
  const random = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
  return CLOUD_SPECS.map((spec) => {
    const azimuth = radians(spec.azimuth), elevation = radians(spec.elevation);
    const width = Math.tan(radians(spec.halfWidth)), height = Math.tan(radians(spec.halfHeight));
    const center = [Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)];
    const east = [-Math.sin(azimuth), 0, Math.cos(azimuth)];
    const up = [-Math.sin(elevation) * Math.cos(azimuth), Math.cos(elevation), -Math.sin(elevation) * Math.sin(azimuth)];
    const lobes = [{ x: 0, y: -height * .12, rx: width * .82, ry: height * .58 }];
    for (let lobe = 1; lobe < spec.count; lobe++) {
      const t = (lobe - 1) / (spec.count - 2);
      const large = lobe === 1 || lobe === spec.count - 1 || lobe % 4 === 0;
      lobes.push({
        x: width * (-.7 + t * 1.4 + (random() - .5) * .06),
        y: height * (.06 + random() * .38),
        rx: width * (large ? .34 + random() * .1 : .19 + random() * .07),
        ry: height * (large ? .48 + random() * .16 : .32 + random() * .11),
      });
    }
    return {
      band: spec.band, elevation: spec.elevation, azimuth: spec.azimuth,
      center, east, up, height, baseY: -height * .48,
      topY: Math.max(...lobes.map((lobe) => lobe.y + lobe.ry)),
      boundCos: Math.cos(Math.atan(Math.hypot(width * 1.23, height * 1.2)) + .025),
      lobes,
    };
  });
}

export function sampleCloudNormal(cluster, x, y) {
  let nx = 0, ny = 0, nz = 0, total = 0;
  for (const lobe of cluster.lobes) {
    const qx = (x - lobe.x) / lobe.rx, qy = (y - lobe.y) / lobe.ry, distanceSquared = qx * qx + qy * qy;
    const weight = Math.max(0, 1.6 - distanceSquared) ** 2;
    nx += qx * .75 * weight; ny += qy * .75 * weight;
    nz += Math.max(0, 1.6 - distanceSquared) * weight;
    total += weight;
  }
  nz = Math.max(nz, .12 * total) + .00001;
  const length = Math.hypot(nx, ny, nz);
  return [nx / length, ny / length, nz / length];
}

const number = (value) => value.toFixed(7);
const vector = (values) => `vec3(${values.map(number).join(", ")})`;

function cloudShader(layout) {
  return layout.map((cluster) => {
    const center = vector(cluster.center), east = vector(cluster.east), up = vector(cluster.up);
    const lobes = cluster.lobes.map((lobe) => `
      q = (p - vec2(${number(lobe.x)}, ${number(lobe.y)})) / vec2(${number(lobe.rx)}, ${number(lobe.ry)});
      candidate = (length(q) - 1.0) * ${number(Math.min(lobe.rx, lobe.ry))};
      signedDistance = min(signedDistance, candidate);
      weight = max(0.0, 1.6 - dot(q, q));
      weight *= weight;
      normalField += vec3(q * .75, max(0.0, 1.6 - dot(q, q))) * weight;
      weightSum += weight;`).join("");
    return `
  if (dot(cloudDirection, ${center}) > ${number(cluster.boundCos)}) {
    vec2 p = vec2(dot(cloudDirection, ${east}), dot(cloudDirection, ${up})) / max(dot(cloudDirection, ${center}), .1);
    float signedDistance = 1.0;
    float candidate;
    float weight;
    float weightSum = 0.0;
    vec2 q;
    vec3 normalField = vec3(0.0);${lobes}
    signedDistance = max(signedDistance, ${number(cluster.baseY)} - p.y);
    color = shadeCloud(color, signedDistance, normalField, weightSum, p.y, ${number(cluster.baseY)}, ${number(cluster.topY - cluster.baseY)},
      ${center}, ${east}, ${up}, cloudSunDirection, angularAA);
  }`;
  }).join("");
}

const VERTEX = `
varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = (layout) => `
uniform vec3 zenithColor;
uniform vec3 midColor;
uniform vec3 horizonColor;
uniform vec3 sunColor;
uniform vec3 sunDirection;
uniform vec2 cloudRotation;
uniform float cloudLight;
varying vec3 vDirection;

vec3 rotateCloud(vec3 value) {
  return vec3(value.x * cloudRotation.x + value.z * cloudRotation.y, value.y,
    -value.x * cloudRotation.y + value.z * cloudRotation.x);
}
vec3 shadeCloud(vec3 base, float signedDistance, vec3 normalField, float weightSum, float localY,
  float baseY, float cloudHeight, vec3 center, vec3 east, vec3 up, vec3 cloudSunDirection, float angularAA) {
  float edge = max(angularAA * 1.3, .00045);
  float cover = 1.0 - smoothstep(-edge, edge, signedDistance);
  vec3 normal = normalize(vec3(normalField.xy, max(normalField.z, .12 * weightSum) + .00001));
  vec3 light = normalize(vec3(dot(cloudSunDirection, east), dot(cloudSunDirection, up),
    max(dot(cloudSunDirection, center), .2)));
  float facing = max(dot(normal, light), 0.0);
  float vertical = clamp((localY - baseY) / cloudHeight, 0.0, 1.0);
  float coolBase = 1.0 - smoothstep(.25, .35, vertical);
  float rim = facing * smoothstep(-.025, -.002, signedDistance);
  float brightness = clamp((.16 + vertical * .52 + facing * .28 + rim * .2) * (1.0 - coolBase * .58), 0.0, 1.0);
  vec3 underside = mix(midColor, vec3(.35, .45, .62), cloudLight * .78);
  vec3 highlight = mix(midColor, vec3(1.0, .96, .88), cloudLight);
  return mix(base, mix(underside, highlight, brightness), cover);
}
void main() {
  vec3 direction = normalize(vDirection);
  float angularAA = length(fwidth(direction));
  float height = clamp(direction.y, 0.0, 1.0);
  vec3 color = mix(horizonColor, midColor, smoothstep(.0, .16, height));
  color = mix(color, zenithColor, smoothstep(.12, .65, height));
  float sunDot = dot(direction, normalize(sunDirection));
  float glow = pow(max(sunDot, 0.0), 24.0);
  float disc = smoothstep(.9983, .9993, sunDot);
  color += sunColor * glow * (.2 + .24 * cloudLight);
  color = mix(color, sunColor, disc * (.62 + .38 * cloudLight));
  vec3 cloudDirection = rotateCloud(direction);
  vec3 cloudSunDirection = rotateCloud(normalize(sunDirection));${cloudShader(layout)}
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createIllustratedSky({ scene, camera }) {
  const uniforms = {
    zenithColor: { value: new THREE.Color() },
    midColor: { value: new THREE.Color() },
    horizonColor: { value: new THREE.Color() },
    sunColor: { value: new THREE.Color() },
    sunDirection: { value: new THREE.Vector3() },
    cloudRotation: { value: new THREE.Vector2(1, 0) },
    cloudLight: { value: 1 },
  };
  const geometry = new THREE.SphereGeometry(1200, 32, 20);
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT(createCloudLayout()),
    side: THREE.BackSide, depthWrite: false, fog: false, extensions: { derivatives: true } });
  const dome = new THREE.Mesh(geometry, material);
  dome.name = "illustrated-sky";
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  scene.add(dome);
  let cloudYaw = 0;
  function setPhase(name) {
    const phase = resolvePhase(name);
    uniforms.zenithColor.value.setHex(phase.zenith);
    uniforms.midColor.value.setHex(phase.mid);
    uniforms.horizonColor.value.setHex(phase.horizon);
    uniforms.sunColor.value.setHex(phase.sunColor);
    uniforms.sunDirection.value.fromArray(phase.sunDirection).normalize();
    uniforms.cloudLight.value = name === "Night" ? .25 : name === "Dusk" ? .7 : 1;
  }
  function update(dt, context = {}) {
    dome.position.copy(camera.position);
    if (context.sunDirection) uniforms.sunDirection.value.copy(context.sunDirection).normalize();
    cloudYaw = advanceCloudYaw(cloudYaw, dt);
    uniforms.cloudRotation.value.set(Math.cos(cloudYaw), Math.sin(cloudYaw));
  }
  function setEnabled(enabled) { dome.visible = Boolean(enabled); }
  function dispose() { scene.remove(dome); geometry.dispose(); material.dispose(); }
  setPhase("Sunny");
  return { setPhase, update, setEnabled, dispose };
}
