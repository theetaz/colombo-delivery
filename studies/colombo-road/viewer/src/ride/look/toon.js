const PATCH_VERSION = "illustrated-bands-6";
// Near-unit luminance keeps the accepted value balance while separating wall hues.
export const BUILDING_LIGHT_TINTS = {
  direct: [1.14, .986, .80], indirect: [.82, 1.018, 1.32],
};
const BUILDING_ATLASES = new Set([
  "tripo_material_9146007d-b6ab-4872-8b7e-055ca6a4e6fa",
  "tripo_material_f9fc0da8-f55c-4132-8c7d-4669b726663a",
  "tripo_material_0cc0ca73-b957-4b04-b8bc-a8e750821f84",
  "tripo_material_d6f86bb1-410a-4ce3-bc10-e1d76da24e1b",
]);

export function isWallTintCandidate(material, surface) {
  if (surface !== "building" || material.transparent || material.opacity < 1) return false;
  const name = material.name || "";
  if (/roof|window|glass|wood|door|plant|leaf|foliage|metal/i.test(name)) return false;
  return BUILDING_ATLASES.has(name) || /(?:^|[_. -])(wall|plaster|stucco|render)(?:$|[_. -])/i.test(name);
}

const smooth = (a, b, value) => { const t = Math.max(0, Math.min(1, (value - a) / (b - a))); return t * t * (3 - 2 * t); };
// Conservative per-texel mask for mixed building atlases, not semantic segmentation.
export function wallTintMask(rgb, normalY, roughness = 1, metalness = 0) {
  const high = Math.max(...rgb), low = Math.min(...rgb);
  const luma = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  return (1 - smooth(.12, .26, (high - low) / Math.max(high, .001)))
    * smooth(.10, .22, luma) * (1 - smooth(.15, .35, Math.abs(normalY)))
    * smooth(.55, .8, roughness) * (1 - smooth(.05, .2, metalness));
}

const BAND_EDGE_START = .45, BAND_EDGE_END = .53, SHADE_LEVEL = .6;

export function diffuseBand(facing) {
  const t = Math.max(0, Math.min(1, (facing - BAND_EDGE_START) / (BAND_EDGE_END - BAND_EDGE_START)));
  return SHADE_LEVEL + (1 - SHADE_LEVEL) * t * t * (3 - 2 * t);
}

function patchShader(shader, vegetation, surface, wallTintStrength) {
  const directTint = surface === "building" ? BUILDING_LIGHT_TINTS.direct : [1.03, 1.015, .98];
  const fillTint = surface === "building" ? BUILDING_LIGHT_TINTS.indirect : [.94, .97, 1.06];
  const lighting = "#include <lights_physical_pars_fragment>";
  if (!shader.fragmentShader.includes(lighting)) return;
  shader.fragmentShader = shader.fragmentShader.replace(lighting, `${lighting}
vec3 illustratedBandNormal;
void illustratedDirect( const in IncidentLight source, const in vec3 position, const in vec3 surfaceNormal, const in vec3 viewDirection, const in vec3 clearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflected ) {
  float facing = dot( illustratedBandNormal, source.direction );
  float band = mix( ${SHADE_LEVEL.toFixed(3)}, 1.0, smoothstep( ${BAND_EDGE_START.toFixed(3)}, ${BAND_EDGE_END.toFixed(3)}, facing ) );
  vec3 previousDiffuse = reflected.directDiffuse;
  RE_Direct_Physical( source, position, surfaceNormal, viewDirection, clearcoatNormal, material, reflected );
  reflected.directDiffuse = previousDiffuse + source.color * BRDF_Lambert( material.diffuseContribution ) * band * smoothstep( 0.0, 0.035, facing );
}
#undef RE_Direct
#define RE_Direct illustratedDirect`);
  shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nillustratedBandNormal = normal;");
  if (wallTintStrength > 0) {
    shader.fragmentShader = shader.fragmentShader.replace("illustratedBandNormal = normal;", `illustratedBandNormal = normal;
float wallHigh = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
float wallLow = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
float wallLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
float wallMask = (1.0 - smoothstep(.12, .26, (wallHigh - wallLow) / max(wallHigh, .001)))
  * smoothstep(.10, .22, wallLuma)
  * (1.0 - smoothstep(.15, .35, abs(inverseTransformDirection(normal, viewMatrix).y)))
  * smoothstep(.55, .8, roughnessFactor) * (1.0 - smoothstep(.05, .2, metalnessFactor));
vec3 wallCream = max(vec3(0.0), mix(vec3(wallLuma), diffuseColor.rgb, 1.08)) * vec3(1.18, 1.02, .80);
diffuseColor.rgb = mix(diffuseColor.rgb, wallCream, wallMask * ${wallTintStrength.toFixed(4)});`);
  }
  if (surface === "asphalt" && shader.fragmentShader.includes("#include <map_fragment>")) {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = vec3( 0.105, 0.110, 0.120 ) + diffuseColor.rgb * 2.2;");
  }
  shader.fragmentShader = shader.fragmentShader.replace("#include <aomap_fragment>", `#include <aomap_fragment>
reflectedLight.directDiffuse *= vec3( ${directTint.join(", ")} );
reflectedLight.indirectDiffuse *= vec3( ${fillTint.join(", ")} );
${vegetation ? "float illustratedTop = smoothstep( 0.02, 0.76, inverseTransformDirection( illustratedBandNormal, viewMatrix ).y );\nreflectedLight.directDiffuse *= mix( vec3( 0.97, 1.0, 0.96 ), vec3( 1.06, 1.07, 0.94 ), illustratedTop );\nreflectedLight.indirectDiffuse *= mix( vec3( 0.92, 0.96, 1.07 ), vec3( 0.98, 1.03, 0.99 ), illustratedTop );" : ""}`);
}

export function convertMaterial(base, { vegetation = false, surface = "surface", wallTintStrength = .6 } = {}) {
  if (!base?.isMeshStandardMaterial) return base;
  const material = base.clone();
  for (const flag of ["skinning", "morphTargets", "morphNormals"]) if (Object.hasOwn(base, flag)) material[flag] = base[flag];
  material.alphaHash = false;
  material.alphaToCoverage = false;
  material.dithering = false;
  if (base.alphaHash && !base.alphaTest && (base.map || base.alphaMap)) material.alphaTest = .35;
  if (base.alphaHash && base.opacity < 1) { material.transparent = true; material.depthWrite = false; }
  if (material.normalMap) material.normalScale.multiplyScalar(.45);
  if (material.bumpMap) material.bumpScale *= .45;
  if (surface === "verge") material.color.setHex(0x657d4b);
  if (surface === "asphalt") material.color.setHex(0x8b9093);
  const strength = isWallTintCandidate(base, surface) && Number.isFinite(wallTintStrength)
    ? Math.max(0, Math.min(1, wallTintStrength)) : 0;
  const originalCompile = base.onBeforeCompile;
  const originalKey = base.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    originalCompile.call(base, shader, renderer);
    patchShader(shader, vegetation, surface, strength);
  };
  material.customProgramCacheKey = () => `${originalKey.call(base)}:${PATCH_VERSION}:${strength.toFixed(4)}:${vegetation ? "vegetation" : surface}`;
  material.needsUpdate = true;
  return material;
}

export function createIllustratedToon({ wallTintStrength = .6 } = {}) {
  const meshes = new Map(), variants = new WeakMap(), created = new Set();
  let enabled = false;

  function variant(base, vegetation, surface) {
    if (!base?.isMeshStandardMaterial) return base;
    let pair = variants.get(base);
    if (!pair) { pair = {}; variants.set(base, pair); }
    const key = vegetation ? "vegetation" : surface;
    if (!pair[key]) { pair[key] = convertMaterial(base, { vegetation, surface, wallTintStrength }); created.add(pair[key]); }
    return pair[key];
  }

  function applyToObject(root) {
    root.traverse((object) => {
      if (!object.isMesh || !object.material) return;
      const previous = meshes.get(object);
      if (previous && (object.material === previous.original || object.material === previous.illustrated)) {
        object.material = enabled ? previous.illustrated : previous.original;
        return;
      }
      const original = object.material;
      let ancestor = object, isVegetation = false, isBuilding = false;
      while (ancestor) {
        if (ancestor.userData?.kind === "vegetation") { isVegetation = true; break; }
        if (ancestor.userData?.kind === "building") isBuilding = true;
        ancestor = ancestor.parent;
      }
      const surface = object.name.startsWith("ground:verge:") || object.name.startsWith("ground:plots:") ? "verge"
        : object.name.startsWith("ground:road-asphalt") ? "asphalt" : isBuilding ? "building" : "surface";
      const illustrated = Array.isArray(original)
        ? original.map((material) => variant(material, isVegetation, surface))
        : variant(original, isVegetation, surface);
      meshes.set(object, { original, illustrated });
      if (enabled) object.material = illustrated;
    });
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    for (const [mesh, pair] of meshes) mesh.material = enabled ? pair.illustrated : pair.original;
  }

  function dispose() {
    setEnabled(false);
    meshes.clear();
    for (const material of created) material.dispose();
    created.clear();
  }

  return { applyToObject, setEnabled, dispose };
}
