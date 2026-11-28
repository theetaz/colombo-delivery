import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { screenVertex } from "./grade.js";
import { resolvePhase } from "./lighting.js";

const TAU = Math.PI * 2;
export const FOG_START_METRES = 350;

export function fogAmount(distance, averageHeight, density = .0017, heightFalloff = .024) {
  const travelled = Math.max(0, distance - FOG_START_METRES);
  const heightDensity = .35 + .65 * Math.exp(-Math.max(0, averageHeight) * heightFalloff);
  return Math.min(.96, Math.max(0, 1 - Math.exp(-travelled * density * heightDensity)));
}

function randomSource(seed) {
  let state = Number.isFinite(seed) ? seed >>> 0 : 23;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function item(kind, radius, angle, width, height, depth = 0) {
  return { kind, radius, angle, x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, width, height, depth };
}

// Fictional silhouettes intended only as a distant, stylised backdrop.
export function generatePanorama(seed = 23) {
  const random = randomSource(seed), items = [];
  for (let index = 0; index < 48; index++) {
    const angle = TAU * (index + .12 + random() * .76) / 48;
    const radius = 800 + random() * 270;
    const width = 10 + random() * 18;
    const height = 8 + random() * 22;
    if (angle > Math.PI * .55 && angle < Math.PI * 1.45) continue;
    items.push(item("building", radius, angle, width, height, 8 + random() * 15));
    if (index % 4 === 0) items.push(item("palms", radius - 25, angle + .025, 15, 8 + random() * 7));
  }
  items.push(item("tower", 960, -.82, 18, 68, 12));
  for (let index = 0; index < 13; index++) {
    const angle = Math.PI * .58 + index * Math.PI * .84 / 12;
    items.push(item("sea", 1140, angle, 260, 2));
  }
  return items;
}

function buildGeometry(items) {
  const positions = [], colors = [], edgeWeights = [];
  function triangle(a, b, c, color, weights = [1, 1, 1]) {
    positions.push(...a, ...b, ...c);
    for (let index = 0; index < 3; index++) colors.push(...color);
    edgeWeights.push(...weights);
  }
  function silhouette(entry, points, color) {
    const tangentX = -Math.sin(entry.angle), tangentZ = Math.cos(entry.angle);
    const vertex = ([x, y]) => [entry.x + tangentX * x, y, entry.z + tangentZ * x];
    const center = points.reduce((sum, [x, y]) => [sum[0] + x / points.length, sum[1] + y / points.length], [0, 0]);
    const inner = points.map(([x, y]) => [center[0] + (x - center[0]) * .76, center[1] + (y - center[1]) * .76]);
    const shape = inner.map(([x, y]) => new THREE.Vector2(x, y));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(shape, [])) triangle(vertex(inner[a]), vertex(inner[b]), vertex(inner[c]), color);
    for (let index = 0; index < points.length; index++) {
      const next = (index + 1) % points.length;
      triangle(vertex(points[index]), vertex(points[next]), vertex(inner[index]), color, [0, 0, 1]);
      triangle(vertex(points[next]), vertex(inner[next]), vertex(inner[index]), color, [0, 1, 1]);
    }
  }
  for (const entry of items) {
    const w = entry.width / 2, h = entry.height;
    if (entry.kind === "building") {
      const roof = h * .94;
      silhouette(entry, [[-w, -.5], [w, -.5], [w, roof], [w * .55, roof], [w * .55, h], [-w * .3, h], [-w * .3, roof], [-w, roof]], [.58, .72, .83]);
    } else if (entry.kind === "tower") {
      silhouette(entry, [[-w * .19, -.5], [w * .19, -.5], [w * .15, h * .64], [w * .5, h * .7], [w * .38, h * .82], [w * .13, h * .87], [w * .04, h * .98], [-w * .04, h * .98], [-w * .13, h * .87], [-w * .38, h * .82], [-w * .5, h * .7], [-w * .15, h * .64]], [.56, .7, .81]);
    } else if (entry.kind === "palms") {
      for (const offset of [-w * .36, w * .35]) {
        const crown = h * (offset < 0 ? .87 : 1);
        silhouette(entry, [[offset - .7, -.5], [offset + .7, -.5], [offset + .5, crown * .72], [offset + 5.5, crown * .68], [offset + 2.5, crown], [offset, crown * .91], [offset - 3.5, crown], [offset - 6, crown * .68], [offset - .5, crown * .72]], [.62, .74, .84]);
      }
    } else {
      silhouette(entry, [[-w, -1.5], [w, -1.5], [w, h * .45], [-w, h * .45]], [.8, .9, .96]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("baseColor", new THREE.Float32BufferAttribute(colors.slice(), 3));
  geometry.setAttribute("edgeWeight", new THREE.Float32BufferAttribute(edgeWeights, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

export function createIllustratedAtmosphere({ scene, options = {} }) {
  const geometry = buildGeometry(generatePanorama(options.panoramaSeed));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const panorama = new THREE.Mesh(geometry, material);
  panorama.name = "Stylised distant panorama";
  panorama.frustumCulled = false;
  panorama.visible = false;
  scene.add(panorama);
  const fogUniforms = {
    color: { value: new THREE.Color() },
    density: { value: 0 },
    heightFalloff: { value: 0 },
  };
  function setPhase(name) {
    const preset = resolvePhase(name);
    fogUniforms.color.value.set(preset.horizon);
    fogUniforms.density.value = preset.fogDensity;
    fogUniforms.heightFalloff.value = preset.heightFalloff;
    const horizon = new THREE.Color(preset.horizon);
    const colors = geometry.getAttribute("color"), base = geometry.getAttribute("baseColor"), edges = geometry.getAttribute("edgeWeight");
    for (let index = 0; index < colors.count; index++) {
      const weight = edges.getX(index) * .5;
      colors.setXYZ(index,
        horizon.r * (1 - weight + base.getX(index) * weight),
        horizon.g * (1 - weight + base.getY(index) * weight),
        horizon.b * (1 - weight + base.getZ(index) * weight));
    }
    colors.needsUpdate = true;
  }
  setPhase(options.phase || "Sunny");
  return {
    panorama,
    fogUniforms,
    setPhase,
    update() {},
    setEnabled(enabled) { panorama.visible = Boolean(enabled); },
    dispose() { scene.remove(panorama); geometry.dispose(); material.dispose(); },
  };
}

// Five-tap unit-mass filter softens mask coverage without filtering scene textures.
export const CONTOUR_FILTER = [[0, 0, .6], [-1, 0, .1], [1, 0, .1], [0, -1, .1], [0, 1, .1]];

export function createAtmospherePass({ camera, contourTexture }) {
  const pass = new ShaderPass({
    name: "IllustratedHazeAndInk",
    uniforms: {
      tDiffuse: { value: null }, tDepth: { value: null }, tContours: { value: null },
      projectionInverse: { value: new THREE.Matrix4() }, cameraWorld: { value: new THREE.Matrix4() },
      horizon: { value: new THREE.Color() }, density: { value: .0015 }, heightFalloff: { value: .018 },
      contourStep: { value: new THREE.Vector2(1, 1) },
      ink: { value: new THREE.Color(0x49382f) },
    },
    vertexShader: screenVertex,
    fragmentShader: `uniform sampler2D tDiffuse, tDepth, tContours;
uniform mat4 projectionInverse, cameraWorld;
uniform vec3 horizon, ink;
uniform vec2 contourStep;
uniform float density, heightFalloff;
varying vec2 vUv;
void main() {
  vec4 source = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).x;
  vec4 view = projectionInverse * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  view /= view.w;
  vec3 world = (cameraWorld * view).xyz;
  float distanceToCamera = length(view.xyz);
  float cameraHeight = cameraWorld[3].y;
  float averageHeight = max(0.0, (cameraHeight + world.y) * .5);
  float heightDensity = .35 + .65 * exp(-averageHeight * heightFalloff);
  float haze = 1.0 - exp(-max(0.0, distanceToCamera - 350.0) * density * heightDensity);
  haze *= 1.0 - step(.999999, depth);
  vec2 contours = ${CONTOUR_FILTER.map(([x, y, weight]) => `texture2D(tContours, vUv + contourStep * vec2(${x.toFixed(1)}, ${y.toFixed(1)})).rg * ${weight.toFixed(1)}`).join("\n    + ")};
  vec3 colour = mix(source.rgb, min(source.rgb, ink), contours.r * .82 + contours.g * .12);
  gl_FragColor = vec4(mix(colour, horizon, clamp(haze, 0.0, .96)), source.a);
}`,
  });
  pass.uniforms.tContours.value = contourTexture;
  const draw = pass.render.bind(pass);
  pass.render = (renderer, writeBuffer, readBuffer, ...args) => {
    pass.uniforms.tDepth.value = readBuffer.depthTexture;
    pass.uniforms.contourStep.value.set(1 / (contourTexture.image?.width || readBuffer.width),
      1 / (contourTexture.image?.height || readBuffer.height));
    pass.uniforms.projectionInverse.value.copy(camera.projectionMatrixInverse);
    pass.uniforms.cameraWorld.value.copy(camera.matrixWorld);
    draw(renderer, writeBuffer, readBuffer, ...args);
  };
  return pass;
}
