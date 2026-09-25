import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { screenVertex } from "./grade.js";

const DEPTH_NOISE_FLOOR = 8 / 16777215;
const SKY_DEPTH = 1 - 2 / 16777215;
function smooth(a, b, value) { const t = Math.max(0, Math.min(1, (value - a) / (b - a))); return t * t * (3 - 2 * t); }

// Device depth is affine across a projected plane; linear view depth is not.
export function depthContourStrength(c, l, r, b, t) {
  const curvature = Math.max(Math.abs(l + r - 2 * c), Math.abs(b + t - 2 * c));
  if (curvature <= DEPTH_NOISE_FLOOR || Math.max(l, r, b, t) - c <= DEPTH_NOISE_FLOOR) return 0;
  return smooth(.003, .018, curvature / Math.max(.00001, 1 - c));
}

export function skyContourStrength(c, l, r, b, t) {
  if (c >= SKY_DEPTH || Math.max(l, r, b, t) < SKY_DEPTH) return 0;
  return depthContourStrength(c, l, r, b, t);
}

export function createOutlinePass({ camera, quality, normalTexture = null, pixelRatio = 1 }) {
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  target.texture.name = "IllustratedContourMask";
  const pass = new ShaderPass({
    name: "IllustratedContours",
    uniforms: {
      tDepth: { value: null }, tNormals: { value: null },
      depthSize: { value: new THREE.Vector2(1, 1) }, normalSize: { value: new THREE.Vector2(1, 1) },
      tapPixels: { value: Math.max(1, Math.round(1.25 * pixelRatio)) },
      cameraNear: { value: camera.near }, cameraFar: { value: camera.far },
    },
    vertexShader: screenVertex,
    fragmentShader: `uniform sampler2D tDepth, tNormals;
uniform vec2 depthSize, normalSize;
uniform float cameraNear, cameraFar, tapPixels;
varying vec2 vUv;
float viewDepth(float depth) { return cameraNear * cameraFar / (cameraFar - depth * (cameraFar - cameraNear)); }
float normalEdge(vec4 center, vec2 uv) {
  vec4 adjacent = texture2D(tNormals, uv);
  if (center.a < .5 || adjacent.a < .5) return 0.0;
  return max(0.0, 1.0 - dot(normalize(center.xyz * 2.0 - 1.0), normalize(adjacent.xyz * 2.0 - 1.0)));
}
void main() {
  vec2 uv = (floor(vUv * depthSize) + .5) / depthSize;
  vec2 stepUV = vec2(tapPixels) / depthSize;
  float c = texture2D(tDepth, uv).x;
  float l = texture2D(tDepth, uv - vec2(stepUV.x, 0.0)).x;
  float r = texture2D(tDepth, uv + vec2(stepUV.x, 0.0)).x;
  float b = texture2D(tDepth, uv - vec2(0.0, stepUV.y)).x;
  float t = texture2D(tDepth, uv + vec2(0.0, stepUV.y)).x;
  float curvature = max(abs(l + r - 2.0 * c), abs(b + t - 2.0 * c));
  float depthEdge = smoothstep(.003, .018, curvature / max(.00001, 1.0 - c));
  depthEdge *= step(${DEPTH_NOISE_FLOOR}, curvature);
  // Put silhouette ink on the foreground side only, avoiding a doubled halo.
  depthEdge *= step(${DEPTH_NOISE_FLOOR}, max(max(l, r), max(b, t)) - c);
  vec2 normalUV = (floor(vUv * normalSize) + .5) / normalSize;
  vec4 normalCenter = texture2D(tNormals, normalUV);
  vec2 normalStep = max(vec2(1.0), floor(vec2(tapPixels) * normalSize / depthSize + .5)) / normalSize;
  float crease = max(normalEdge(normalCenter, normalUV + vec2(normalStep.x, 0.0)),
                     normalEdge(normalCenter, normalUV + vec2(0.0, normalStep.y)));
  float edge = max(depthEdge, smoothstep(.045, .18, crease));
  float distance = viewDepth(min(c, min(min(l, r), min(b, t))));
  float fade = 1.0 - smoothstep(65.0, 220.0, distance);
  float skyEdge = depthEdge * (1.0 - step(${SKY_DEPTH}, c))
    * step(${SKY_DEPTH}, max(max(l, r), max(b, t)));
  // Green carries only the sky-facing silhouette boost; red remains the full mask.
  gl_FragColor = vec4(edge * fade, skyEdge * fade, 0.0, 1.0);
}`,
  });
  pass.uniforms.tNormals.value = normalTexture;
  const draw = pass.render.bind(pass), dispose = pass.dispose.bind(pass);
  pass.needsSwap = false;
  pass.render = (renderer, writeBuffer, readBuffer, ...args) => {
    pass.uniforms.tDepth.value = readBuffer.depthTexture;
    pass.uniforms.depthSize.value.set(readBuffer.width, readBuffer.height);
    pass.uniforms.normalSize.value.set(normalTexture?.image?.width || readBuffer.width, normalTexture?.image?.height || readBuffer.height);
    pass.uniforms.cameraNear.value = camera.near; pass.uniforms.cameraFar.value = camera.far;
    draw(renderer, target, readBuffer, ...args);
  };
  pass.setSize = (w, h) => {
    const scale = quality === "high" ? 1 : .75;
    target.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  };
  pass.dispose = () => { dispose(); target.dispose(); };
  pass.contourTexture = target.texture;
  pass.resolution = () => [target.width, target.height];
  return pass;
}
