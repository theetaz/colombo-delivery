import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

export const screenVertex = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const SATURATION = 1.04, VIGNETTE = .015;
const luma = ([r, g, b]) => r * .2126 + g * .7152 + b * .0722;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Linear working colour; OutputPass applies ACES and sRGB exactly once afterwards.
export function gradeLinearColor(source, radiusSquared = 0) {
  const light = luma(source), highlight = smooth(.45, 1.1, light);
  const tint = [.99, 1, 1.02].map((shadow, i) => shadow + ([1.01, 1.005, .995][i] - shadow) * highlight);
  const colour = source.map((value, i) => value * tint[i]);
  const luminance = luma(colour);
  const vignette = 1 - VIGNETTE * smooth(.35, .95, radiusSquared);
  return colour.map((value) => Math.max(0, (luminance + (value - luminance) * SATURATION) * vignette));
}

export function createGradePass() {
  return new ShaderPass({
    name: "IllustratedGrade",
    uniforms: { tDiffuse: { value: null } },
    vertexShader: screenVertex,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
void main() {
  vec4 source = texture2D(tDiffuse, vUv);
  float highlight = smoothstep(.45, 1.1, dot(source.rgb, vec3(.2126, .7152, .0722)));
  vec3 colour = source.rgb * mix(vec3(.99, 1.0, 1.02), vec3(1.01, 1.005, .995), highlight);
  float luminance = dot(colour, vec3(.2126, .7152, .0722));
  colour = mix(vec3(luminance), colour, ${SATURATION});
  vec2 edge = (vUv - .5) * 1.414;
  colour *= 1.0 - ${VIGNETTE} * smoothstep(.35, .95, dot(edge, edge));
  gl_FragColor = vec4(max(colour, vec3(0.0)), source.a);
}`,
  });
}
