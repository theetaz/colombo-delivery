const PATCH_VERSION = "illustrated-bands-5";
// Near-unit luminance keeps the accepted value balance while separating wall hues.
export const BUILDING_LIGHT_TINTS = {
  direct: [1.14, .986, .80], indirect: [.82, 1.018, 1.32],
};
const BAND_EDGE_START = .45, BAND_EDGE_END = .53, SHADE_LEVEL = .6;

export function diffuseBand(facing) {
  const t = Math.max(0, Math.min(1, (facing - BAND_EDGE_START) / (BAND_EDGE_END - BAND_EDGE_START)));
  return SHADE_LEVEL + (1 - SHADE_LEVEL) * t * t * (3 - 2 * t);
}

function patchShader(shader, vegetation, surface) {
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
  if (surface === "asphalt" && shader.fragmentShader.includes("#include <map_fragment>")) {
    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = vec3( 0.105, 0.110, 0.120 ) + diffuseColor.rgb * 2.2;");
  }
  shader.fragmentShader = shader.fragmentShader.replace("#include <aomap_fragment>", `#include <aomap_fragment>
reflectedLight.directDiffuse *= vec3( ${directTint.join(", ")} );
reflectedLight.indirectDiffuse *= vec3( ${fillTint.join(", ")} );
${vegetation ? "float illustratedTop = smoothstep( 0.02, 0.76, inverseTransformDirection( illustratedBandNormal, viewMatrix ).y );\nreflectedLight.directDiffuse *= mix( vec3( 0.97, 1.0, 0.96 ), vec3( 1.06, 1.07, 0.94 ), illustratedTop );\nreflectedLight.indirectDiffuse *= mix( vec3( 0.92, 0.96, 1.07 ), vec3( 0.98, 1.03, 0.99 ), illustratedTop );" : ""}`);
}

export function convertMaterial(base, { vegetation = false, surface = "surface" } = {}) {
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
  const originalCompile = base.onBeforeCompile;
  const originalKey = base.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    originalCompile.call(base, shader, renderer);
    patchShader(shader, vegetation, surface);
  };
  material.customProgramCacheKey = () => `${originalKey.call(base)}:${PATCH_VERSION}:${vegetation ? "vegetation" : surface}`;
  material.needsUpdate = true;
  return material;
}

export function createIllustratedToon() {
  const meshes = new Map(), variants = new WeakMap(), created = new Set();
  let enabled = false;

  function variant(base, vegetation, surface) {
    if (!base?.isMeshStandardMaterial) return base;
    let pair = variants.get(base);
    if (!pair) { pair = {}; variants.set(base, pair); }
    const key = vegetation ? "vegetation" : surface;
    if (!pair[key]) { pair[key] = convertMaterial(base, { vegetation, surface }); created.add(pair[key]); }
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
