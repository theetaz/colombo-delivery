import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { isWallTintCandidate, wallTintMask, BUILDING_LIGHT_TINTS, convertMaterial, createIllustratedToon, diffuseBand } from "./toon.js";

test("diffuse response has two flat regions joined by a narrow smooth edge", () => {
  assert.equal(diffuseBand(0), .6);
  assert.equal(diffuseBand(.44), .6);
  assert.ok(Math.abs(diffuseBand(.49) - .8) < 1e-10);
  assert.equal(diffuseBand(.54), 1);
  assert.equal(diffuseBand(1), 1);
  assert.ok(diffuseBand(.47) < diffuseBand(.49) && diffuseBand(.49) < diffuseBand(.51));
});

test("conversion keeps material features and leaves the source untouched", () => {
  const map = new THREE.Texture(), alphaMap = new THREE.Texture();
  const base = new THREE.MeshStandardMaterial({ map, alphaMap, transparent: true, opacity: .62, alphaTest: .24, vertexColors: true, side: THREE.DoubleSide });
  base.skinning = true;
  const converted = convertMaterial(base);
  assert.notEqual(converted, base);
  assert.equal(converted.map, map);
  assert.equal(converted.alphaMap, alphaMap);
  assert.equal(converted.transparent, true);
  assert.equal(converted.opacity, .62);
  assert.equal(converted.alphaTest, .24);
  assert.equal(converted.vertexColors, true);
  assert.equal(converted.side, THREE.DoubleSide);
  assert.equal(converted.skinning, true);
  assert.equal(base.onBeforeCompile.toString().includes("illustratedDirect"), false);
  const basic = new THREE.MeshBasicMaterial();
  assert.equal(convertMaterial(basic), basic);
  basic.dispose();
  converted.dispose(); base.dispose(); map.dispose(); alphaMap.dispose();
});

test("conversion chains the existing shader hook and program key", () => {
  assert.match(THREE.ShaderChunk.lights_physical_pars_fragment,
    /void RE_Direct_Physical\( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight \)/);
  const base = new THREE.MeshStandardMaterial();
  base.onBeforeCompile = (shader) => { shader.vertexShader += "\n// existing deformation"; };
  base.customProgramCacheKey = () => "existing-key";
  const converted = convertMaterial(base, { vegetation: true });
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  converted.onBeforeCompile(shader, null);
  assert.match(shader.vertexShader, /existing deformation/);
  assert.match(shader.fragmentShader, /illustratedDirect/);
  assert.match(shader.fragmentShader, /illustratedTop/);
  assert.doesNotMatch(shader.fragmentShader, /illustratedRim/);
  assert.match(shader.fragmentShader, /smoothstep\( 0\.450, 0\.530, facing \)/);
  assert.match(shader.fragmentShader, /mix\( 0\.600, 1\.0, smoothstep/);
  assert.match(shader.fragmentShader, /vec3 illustratedBandNormal;/);
  assert.match(shader.fragmentShader, /#include <normal_fragment_begin>\nillustratedBandNormal = normal;\n\s*#include <normal_fragment_maps>/);
  assert.match(shader.fragmentShader, /RE_Direct_Physical\( source, position, surfaceNormal, viewDirection, clearcoatNormal, material, reflected \)/);
  assert.match(shader.fragmentShader, /source\.color \* BRDF_Lambert\( material\.diffuseContribution \) \* band \* smoothstep\( 0\.0, 0\.035, facing \)/);
  assert.ok(shader.fragmentShader.indexOf("void illustratedDirect") < shader.fragmentShader.indexOf("void main"));
  assert.ok(shader.fragmentShader.indexOf("#define RE_Direct illustratedDirect") < shader.fragmentShader.indexOf("#include <lights_fragment_begin>"));
  assert.match(converted.customProgramCacheKey(), /^existing-key:illustrated-bands-6:0\.0000:vegetation$/);
  assert.equal(base.customProgramCacheKey(), "existing-key");
  converted.dispose(); base.dispose();
});

test("illustrated clones suppress hash dithering and soften surface normals", () => {
  const map = new THREE.Texture(), normalMap = new THREE.Texture(), bumpMap = new THREE.Texture();
  const base = new THREE.MeshStandardMaterial({ map, normalMap, bumpMap, opacity: .7 });
  base.alphaHash = true;
  base.alphaToCoverage = true;
  base.dithering = true;
  base.normalScale.set(.8, .6); base.bumpScale = .4;
  const converted = convertMaterial(base);
  assert.equal(converted.alphaHash, false);
  assert.equal(converted.alphaToCoverage, false);
  assert.equal(converted.dithering, false);
  assert.equal(converted.alphaTest, .35);
  assert.equal(converted.transparent, true);
  assert.equal(converted.depthWrite, false);
  assert.equal(converted.map, map);
  assert.equal(converted.normalMap, normalMap);
  assert.equal(converted.bumpMap, bumpMap);
  assert.ok(Math.abs(converted.normalScale.x - .36) < 1e-10);
  assert.ok(Math.abs(converted.bumpScale - .18) < 1e-10);
  assert.equal(base.alphaHash, true);
  assert.equal(base.alphaToCoverage, true);
  assert.equal(base.dithering, true);
  assert.equal(base.alphaTest, 0);
  assert.equal(base.normalScale.x, .8);
  converted.dispose(); base.dispose(); map.dispose(); normalMap.dispose(); bumpMap.dispose();
});

test("toggle restores shared originals and reuses converted variants", () => {
  const base = new THREE.MeshStandardMaterial();
  const other = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), base));
  root.add(new THREE.Mesh(new THREE.BoxGeometry(), [base, other]));
  const [first, second] = root.children;
  const toon = createIllustratedToon();
  toon.applyToObject(root);
  assert.equal(first.material, base);
  toon.setEnabled(true);
  assert.notEqual(first.material, base);
  assert.equal(first.material, second.material[0]);
  const variant = first.material;
  toon.applyToObject(root);
  assert.equal(first.material, variant);
  toon.setEnabled(false);
  assert.equal(first.material, base);
  assert.equal(second.material[0], base);
  toon.setEnabled(true);
  assert.equal(first.material, variant);
  const fresh = new THREE.Mesh(new THREE.BoxGeometry(), base);
  root.add(fresh); toon.applyToObject(root);
  assert.equal(fresh.material, variant);
  toon.dispose();
  assert.equal(first.material, base);
  assert.equal(fresh.material, base);
  root.traverse((object) => object.geometry?.dispose());
  base.dispose(); other.dispose();
});

test("scene traversal detects vegetation on an ancestor", () => {
  const base = new THREE.MeshStandardMaterial();
  const scene = new THREE.Scene();
  const tree = new THREE.Group(), house = new THREE.Group();
  tree.userData.kind = "vegetation";
  tree.add(new THREE.Mesh(new THREE.BoxGeometry(), base));
  house.add(new THREE.Mesh(new THREE.BoxGeometry(), base));
  scene.add(tree, house);
  const toon = createIllustratedToon();
  toon.applyToObject(scene); toon.setEnabled(true);
  assert.notEqual(tree.children[0].material, house.children[0].material);
  assert.match(tree.children[0].material.customProgramCacheKey(), /vegetation$/);
  assert.match(house.children[0].material.customProgramCacheKey(), /surface$/);
  toon.dispose();
  assert.equal(tree.children[0].material, base);
  assert.equal(house.children[0].material, base);
  tree.children[0].geometry.dispose(); house.children[0].geometry.dispose(); base.dispose();
});

test("shared ground material receives a distinct reversible green verge variant", () => {
  const base = new THREE.MeshStandardMaterial({ color: 0x526348 });
  const scene = new THREE.Scene();
  const verge = new THREE.Mesh(new THREE.BoxGeometry(), base);
  const distant = new THREE.Mesh(new THREE.BoxGeometry(), base);
  verge.name = "ground:verge:south"; distant.name = "ground:distant-shoreline";
  scene.add(verge, distant);
  const toon = createIllustratedToon(); toon.applyToObject(scene); toon.setEnabled(true);
  assert.equal(verge.material.color.getHex(), 0x657d4b);
  assert.notEqual(verge.material, distant.material);
  toon.dispose();
  assert.equal(verge.material, base); assert.equal(distant.material, base);
  verge.geometry.dispose(); distant.geometry.dispose(); base.dispose();
});

test("asphalt keeps its map while lifting only the illustrated road shader", () => {
  const map = new THREE.Texture();
  const base = new THREE.MeshStandardMaterial({ color: 0xa7a39b, map });
  const road = convertMaterial(base, { surface: "asphalt" });
  const building = convertMaterial(base);
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  const buildingShader = { ...shader };
  road.onBeforeCompile(shader, null); building.onBeforeCompile(buildingShader, null);
  assert.equal(road.map, map);
  assert.equal(base.color.getHex(), 0xa7a39b);
  assert.match(shader.fragmentShader, /diffuseColor\.rgb = vec3\( 0\.105, 0\.110, 0\.120 \) \+ diffuseColor\.rgb \* 2\.2/);
  assert.doesNotMatch(buildingShader.fragmentShader, /0\.105, 0\.110, 0\.120/);
  road.dispose(); building.dispose(); base.dispose(); map.dispose();
});


test("building light tints separate warm sun and cool fill without darkening neutral luminance", () => {
  const { direct, indirect } = BUILDING_LIGHT_TINTS;
  const luminance = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
  assert.ok(direct[0] > direct[1] && direct[1] > direct[2]);
  assert.ok(indirect[0] < indirect[1] && indirect[1] < indirect[2]);
  assert.ok(Math.abs(luminance(direct) - 1) < .01);
  assert.ok(Math.abs(luminance(indirect) - 1) < .01);
});

test("building tint variants follow placement metadata and preserve shared ground materials", () => {
  const base = new THREE.MeshStandardMaterial({ color: 0xdfd7cb });
  const scene = new THREE.Scene(), building = new THREE.Group();
  building.userData.kind = "building";
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), base);
  const pavement = new THREE.Mesh(new THREE.BoxGeometry(), base);
  building.add(wall); scene.add(building, pavement);
  const look = createIllustratedToon(); look.applyToObject(scene); look.setEnabled(true);
  assert.notEqual(wall.material, pavement.material);
  assert.equal(wall.material.color.getHex(), base.color.getHex());
  assert.match(wall.material.customProgramCacheKey(), /:building$/);
  assert.match(pavement.material.customProgramCacheKey(), /:surface$/);
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  wall.material.onBeforeCompile(shader, null);
  assert.ok(shader.fragmentShader.includes(`vec3( ${BUILDING_LIGHT_TINTS.direct.join(", ")} )`));
  assert.ok(shader.fragmentShader.includes(`vec3( ${BUILDING_LIGHT_TINTS.indirect.join(", ")} )`));
  look.dispose();
  assert.equal(wall.material, base); assert.equal(pavement.material, base);
  wall.geometry.dispose(); pavement.geometry.dispose(); base.dispose();
});


test("wall tint excludes named non-wall materials and non-building objects", () => {
  const base = new THREE.MeshStandardMaterial();
  base.name = "plaster_wall";
  assert.equal(isWallTintCandidate(base, "building"), true);
  assert.equal(isWallTintCandidate(base, "surface"), false);
  for (const name of ["wall_roof", "window", "wood_wall", "wall_plant", "door", "unknown"]) {
    base.name = name; assert.equal(isWallTintCandidate(base, "building"), false);
  }
  base.name = "tripo_material_9146007d-b6ab-4872-8b7e-055ca6a4e6fa";
  assert.equal(isWallTintCandidate(base, "building"), true);
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  const warm = convertMaterial(base, { surface: "building", wallTintStrength: .6 });
  warm.onBeforeCompile(shader, null);
  assert.match(shader.fragmentShader, /wallMask \* 0.6000/);
  const disabled = convertMaterial(base, { surface: "building", wallTintStrength: 0 });
  const off = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  disabled.onBeforeCompile(off, null); assert.doesNotMatch(off.fragmentShader, /wallCream/);
  assert.notEqual(warm.customProgramCacheKey(), disabled.customProgramCacheKey());
  warm.dispose(); disabled.dispose(); base.dispose();
});

test("atlas wall mask protects dark wood, coloured roofs, foliage, glass and horizontal surfaces", () => {
  assert.equal(wallTintMask([.45, .43, .41], 0), 1);
  for (const rgb of [[.03, .02, .01], [.35, .08, .03], [.04, .3, .07]]) assert.equal(wallTintMask(rgb, 0), 0);
  assert.equal(wallTintMask([.45, .45, .45], 1), 0);
  assert.equal(wallTintMask([.45, .45, .45], .5), 0);
  assert.equal(wallTintMask([.45, .45, .45], 0, .2), 0);
  assert.equal(wallTintMask([.45, .45, .45], 0, 1, .7), 0);
});
