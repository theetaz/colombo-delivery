# R3 — Illustrated look

## 1. Goal and scope

Add a reusable, opt-in illustrated rendering treatment to the approved Lake
Garden Street scene. Original rendering remains the default in both review
and play. Existing assets, placements, movement and animation timing stay
unchanged. Appearance remains subject to human approval.

## 2. Approach

- Added independent sky, lighting, material, contour, atmosphere and grading
  modules, assembled by `createIllustratedLook`. The runtime creates the look
  only when selected and restores original material references and lights on
  return to Original.
- Sky uses eight seeded analytic cloud clusters in dome space, a vertical
  colour gradient and a sun disc aligned with the directional light. Each cluster
  unions overlapping ellipses above a flattened base, with a continuous weighted
  lobe field for interior shading. No image textures are used.
- The morning sun is low and warm, with blue/green hemisphere fill. Its shadow
  camera follows the camera neighbourhood. Sunny, Dusk and Night each have
  presets; Rain increases haze while existing rainfall continues.
- Chose a cloned Standard/Physical material shader patch over MeshToonMaterial.
  This retains all material texture slots, alpha behavior, physical properties,
  skinning and existing vegetation wind hooks. Two diffuse bands with a narrow soft transition, warm direct
  light, cool fill and vegetation top light provide the painted treatment.
- Contours combine beauty-pass depth with a separate surface-normal pass. The
  normal pass retains skinning, morphs, cutouts and wind vertex hooks but omits
  texture-normal detail. Contours fade between 65 and 220 m.
- Panorama geometry is deterministic, procedural and entirely outside the
  playable area. Its coastal tower blocks, palms and Lotus Tower-like silhouette
  are a **stylised backdrop**, not measured real-building detail. West is the
  local negative-X side. The west skyline opening contains a sea horizon.
- Pass order: linear half-float scene colour and depth → surface normals → contour mask → ink and
  distance/height haze → linear colour grade → OutputPass (existing ACES tone
  mapping and sRGB conversion). Tone mapping and output conversion occur once,
  as described in the [Three.js OutputPass documentation](https://threejs.org/docs/pages/OutputPass.html).
- Balanced quality uses three-quarter-resolution normals and contours, 2048 px shadows and 2-sample
  scene antialiasing. High uses full-resolution normals and contours, 4096 px shadows and
  4-sample scene antialiasing. Existing pixel ratio cap of 1.55 stays unchanged.
- Review panel adds Original/Illustrated selection and a 120-frame rolling
  animation-frame interval in milliseconds. Counters sum renderer.info across
  each whole frame, including shadow draws, in both modes; render-pass count is explicit because renderer.info
  does not expose a postprocessing pass counter.

Building albedo warmth is controlled by `options.wallTintStrength` (0–1,
default .6; zero disables it), passed to `createIllustratedLook` or the third
`createEnvironment` argument. It is deliberately restricted to building wall
candidates; original material references and textures remain untouched.

Usage: `environment.html?look=illustrated&quality=balanced` or
`play.html?look=illustrated&quality=high`. Invalid query values fall back to
explicit options, then Original/Balanced. `createEnvironment` accepts look and
quality in its third options argument (and the existing second settings object).

## 3. Mistakes and corrections

- Initial toon helper was inserted at `lights_physical_fragment`, inside the
  fragment main function. Review caught the invalid nested GLSL declaration;
  moved it to `lights_physical_pars_fragment`. Tests now use the installed
  Three.js standard shader and check declaration and macro ordering.
- Initial vegetation classification only examined the supplied root. Applying
  the whole scene missed descendant vegetation roots. Conversion now checks
  ancestry, with a regression test.
- Initial skyline used transparent, non-depth-writing material. Screen-space
  haze could not reconstruct its distance. It now writes depth; the haze pass
  performs its atmospheric fade. Concave silhouettes also changed from a
  triangle fan to proper polygon triangulation, and western buildings were
  removed to leave the sea visible.
- Initial light cleanup attempted a nonexistent Light.dispose method; cleanup
  now removes the nodes and disposes the shadow render target.
- Initial unsupported-material test expected no return value. Basic materials
  deliberately pass through unchanged; corrected the test expectation.
- Plain Vite build initially failed before compilation with EPERM writing
  `.vite-temp` through the shared node_modules symlink outside this worktree.
  The build script now uses the installed Vite config runner, avoiding that
  generated temporary bundle without installing or changing dependencies.

- Review of Three.js uniform cloning found that passing a render-target texture
  into the ShaderPass constructor silently clears that uniform. Bound the live
  contour texture after construction and added a regression test.
- Original renderer.info counters reset after shadow rendering, while the
  composed path initially counted shadows. Both paths now reset once before
  the frame and restore autoReset afterwards, so their counters have the same
  meaning. This changes instrumentation only, not original rendering setup.
- Sky azimuth sampling had a wrap seam; sampling continuous direction.xz removes
  that discontinuity. Sea silhouette panels initially had gaps; widened them
  to overlap at the selected radius.
- Local dev startup also failed on the shared dependency cache. Preview startup
  was blocked from listening on a local port. Browser interception/navigation
  tools required approval unavailable in this session. No browser or GPU
  measurements are claimed from the Node tests below.
- A record update initially resolved the documentation path from the viewer
  directory and failed with FileNotFoundError. Re-ran it from the repository
  root; the earlier sky and sea changes had already succeeded.

- Final source review found that banding IncidentLight colour also amplified
  direct specular at grazing angles. The shader now calls the physical lighting
  function with the original light, then bands only its diffuse contribution.
  This keeps the existing specular response for bicycle metal and road sheen.

### Round 1 review — 26 September 2026

The reviewer supplied Illustrated Garden, Original Garden and Illustrated
Overview captures at 1440 × 900, plus a visual reference. These showed that the
initial treatment did not meet the visual target. No supplied image was copied,
sampled into an asset or added to the repository. The reviewer reported about
16.5 ms/frame for both initial looks in a vsync-capped headless GPU capture.
That is evidence for the previous revision only, not this round's performance.

1. **Sky: streaks, smears and a white horizon.** Cloud noise used direction.xz
   without perspective projection, with global elevation bands. This stretched
   noise vertically, and the near-white horizon exaggerated the smears. Replaced
   it with ray intersections against virtual planes at 205 and 390 m, warped
   multi-frequency noise, narrow coverage thresholds and a horizon fade only
   between direction.y .018 and .055. Each puff's upper/lower density slope now
   controls its white top and cool base, instead of tinting the whole layer by
   elevation. Sunny colours are cerulean `#0875ba`, blue `#249fdb` and pale blue
   `#94ccec`; the gradient reaches saturated colour lower in the street view.
   Projection continuity and elevation behaviour are tested.
2. **Haze: grey near scenery and hard skyline rectangles.** The old exponential
   haze began at the camera, washing the Overview and street view. Optical
   distance now starts at 350 m; all nearer geometry gets exactly zero haze,
   including Rain. Buildings in the distant backdrop changed from 19–88 m to
   8–30 m tall, palms to 8–15 m, and the landmark silhouette to 68 m. Interior
   colours are darker blue multiples of the phase horizon; an added perimeter
   ring blends the silhouettes into that horizon while retaining depth writing.
   Tests cover fog onset, height attenuation and phase-relative edge colours.
3. **Shading: grainy walls and weak shadows.** The screenshot alone does not
   prove the origin of every speckle. Inspection confirmed that all five
   building/shrub material families carry normal textures; the old hard bands
   quantised those high-frequency normals. Diffuse banding now uses geometric
   normals before normal-map perturbation: two flat levels joined over
   facing .45–.53, with no stochastic threshold. Texture normal/bump strength is
   45% for specular detail; base-colour textures remain intact. Illustrated
   clones explicitly disable dithering, alpha hashing and alpha-to-coverage;
   maps, cutouts and ordinary transparency remain supported. Sunny direct light
   is stronger relative to fill; lit diffuse is warm and indirect diffuse is
   blue-violet. PCF filtering, radius 1 and 2048/4096 px shadow maps replace the
   former softer 1024/2048 configuration. Shadow focus now follows the viewing
   target, preventing the elevated Overview camera from moving shadow coverage
   away from the street. Visual crispness still needs the next capture.
4. **Colour: flatter and less saturated than Original.** Near haze was the main
   measurable code-level contrast loss; the old grade also supplied only a
   small saturation increase and a 6.5% vignette. The new linear grade increases
   saturation by 16%, applies a 1.10 contrast exponent about luminance .18,
   preserves black, deepens darks and lifts light surfaces. Vignette darkening
   is capped at 1.5%. Runtime material variants give verges a vivid green and
   asphalt a neutral base tint. ACES and sRGB still execute once in OutputPass,
   after grading. Numeric tests check contrast, chroma and vignette limits.
5. **Contours: too faint and missing creases.** Depth alone misses same-depth
   roof and wall creases; .42 ink opacity further weakened them. Added a normal
   buffer with the same wind, alpha-cutout, skinning and morph paths as the
   beauty draw, but without texture-normal noise. The contour mask combines
   depth curvature and normal discontinuity, samples about .65 CSS px to each
   side for a roughly 1.3 px line, and uses an .82 maximum warm-dark ink blend.
   Ink can only darken a pixel. Distance fade is 65–220 m. The normal pass uses
   its own target, skips sky/markers, suppresses redundant shadow updates and
   restores materials and renderer state even on render failure. The configured
   chain now has six passes. Line width is a sampling target, not a measured
   screenshot result; Balanced upsampling can soften it.
6. **Foliage: no chunky lit tops.** The old camera-facing rim added weak light
   around edges rather than shading upper clumps. Removed that additive rim.
   Vegetation now uses world-up geometric normals to multiply sun-lit tops
   yellow-green and shade undersides cool blue. The lift scales existing light,
   so it does not create a night-time glow. Wind, geometry and textures are
   unchanged; this changes the light response, not the authored leaf shapes.

Corrections during this round:

- An initial skyline edge blend treated vertex colours as absolute linear RGB,
  which made interiors brighter than the horizon. Changed these to horizon
  multipliers and added a test requiring interiors no brighter than the horizon.
- The first revised cloud lighting still used a global elevation gradient.
  Changed it to per-puff upper/lower density differences, reusing the noise warp
  instead of evaluating two extra complete cloud fields.
- The first material revision only reduced normal-map strength. Review found
  that noisy maps could still cross band thresholds; geometric normals now
  drive diffuse bands independently of texture detail.
- The added normal pass exposed missing clear-colour methods in the lifecycle
  renderer stub; extended the stub and added a render-failure restoration test.
  Updated the obsolete five-pass and 1024 px shadow assertions to six/2048.
- Source review found that hiding unsupported parent meshes during the normal
  traversal also skipped their supported children. It now suppresses only the
  parent's draw using an invisible material; the test covers this hierarchy.
- Half-resolution contours at DPR 1 could not meet the requested thin-line
  footprint. Balanced normals/contours now use three-quarter resolution; tests
  check the sampling span at DPR 1 and 1.55 (about 1.3 CSS px).

### Round 2 review — 26 September 2026

The reviewer supplied updated Garden, Lakeside and Overview captures, plus the
Original Garden and visual target. Blue sky, haze onset and strong shadows were
accepted as progress; the captures exposed horizontal stripes, crushed darks,
flat/streaked clouds, acid-green verges and insufficient contour visibility.
The reviewer reported about 16.5 ms/frame at 1440 × 900 with six passes for that
captured revision. That measurement does not establish this revision's timing.

1. **Shadow acne / striping.** Bias had not been retuned for the sharper maps
   and low sun: normalBias was only .012 m over a 156 m shadow-camera span.
   Settings now derive from world texel size. Balanced: 2048 px, .076172 m/texel,
   .114258 m normalBias, depth bias −.00035. High: 4096 px, .038086 m/texel,
   .057129 m normalBias, depth bias −.000175. Both retain a 156 m span, near 1 m
   and a tightened far 220 m (formerly 260 m), PCF radius 1. This is a numeric
   retuning, not confirmation that every visible stripe was shadow acne.
   Source inspection found a second definite mathematical problem: the contour
   pass took second differences of linear view depth, which is nonlinear even
   on a flat receding plane. Fractional nearest-depth sampling from the smaller
   contour target compounded that error. Contours now compare raw device depth
   at snapped full-resolution texel centres with whole-texel offsets, rejecting
   differences below eight 24-bit depth steps and small relative curvature.
   Regression tests cover planar slopes before/after 24-bit quantization and
   foreground/background boundaries. Flat normals independently produce no
   normal edge. Diffuse bands depend only on geometric normal/light angle;
   shadow attenuation remains a continuous multiplier in source.color and is
   not quantized by the band function.
2. **Over-corrected contrast and colour.** Round 1 combined a .30 diffuse band
   floor, reduced fill, strong warm tint and a 1.10 grade exponent. Together they
   crushed shaded walls and asphalt and browned the concrete. The band floor is
   now .60; Sunny hemisphere intensity rises from .78 to 2.05 and directional
   intensity falls from 3.5 to 2.3. Sun colour changes from orange `#ffd9a1` to
   cream `#fff1da`, with neutral cool sky/ground fill. Direct/indirect material
   tints are much milder. The grade no longer applies a contrast power curve;
   saturation lift falls from 16% to 4%, with no warm tint in darks/mid-tones.
   Generated asphalt alone receives a runtime linear slate base plus retained
   texture variation, before lighting; this is not emissive and does not alter
   an image. Concrete retains its original base colour and texture. Tests prove
   dark neutral luminance remains within 1% through the central grade and that
   the road adjustment cannot affect building materials. A .60 band coefficient
   is not a measured 60% rendered shadow ratio: the requested 55–70% luminance
   range still needs evaluation in the next GPU captures.
3. **Cloud form and horizon streaking.** The virtual-plane projection remained
   active almost to the horizon, where its footprints compressed into many
   thin horizontal strips. Small noise fields also filled the sky with flat
   patches. Projected clouds now fade in from 8° to 14° elevation and are absent
   below 8°. Plane heights/scales change from 205/170 and 390/112 m to 560/600
   and 900/420 m; higher coverage thresholds leave more blue space. Large low-
   frequency bodies determine coverage; small billows affect only their edges.
   Pseudo-thickness from excess density cools the body/base while the upper
   density slope and sun-facing tint brighten the upper edge. No extra horizon
   bank was added: keeping clear blue below the cutoff avoids a second flat
   substitute. Projection tests include the 8° cutoff; the result remains a
   stylised shader treatment rather than volumetric cloud geometry.
4. **Acid-lime grass.** Round 1's `#78a547` verge tint, strongly yellow lighting
   and 16% saturation lift compounded each other. The verge tint is now the
   restrained mid-green `#657d4b`, under the milder light/grade described above.
   Vegetation top multipliers fall from 1.17/1.20/.75 to 1.06/1.07/.94; undersides
   keep a subtle cool tint. Existing textures, wind and positions are untouched.
5. **Contour visibility.** Blackened shaded surfaces hid the ink and the depth
   operator spent contrast on planar false edges. With those corrected, normal
   crease thresholds are lowered from .075–.24 to .045–.18. Depth silhouette ink
   is placed only on the foreground side; normal comparisons use forward taps
   to avoid doubled lines. Sampling snaps separately to each depth/normal
   buffer's texel centres, with one/two physical-pixel taps at DPR 1/1.55. Ink
   remains warm-dark, .82 maximum, and fades from 65–220 m. At standard density,
   the three-quarter-resolution Balanced mask has a 1.33 CSS px texel footprint;
   final coverage after interpolation still requires image inspection.

All changes apply only inside the opt-in look. No Original renderer, input,
asset, layout or animation change was made this round. The flat-plane contour
regression was fixed instead of trying to hide it with stronger shadow offsets.

### Round 3 review — 26 September 2026

The reviewer accepted stripe removal, balanced contrast, slate-grey asphalt and
natural grass in the supplied Garden, Lakeside and Shops captures. The supplied
frame interval was about 16.6 ms at 1440 × 900 with the full pass stack. This is
reviewer-provided evidence for the captured revision, not a measurement of the
changes below. Cloud form and wall colour separation remained rejected; building
silhouettes needed slightly stronger ink.

1. **Cumulus shape.** Noise-defined cloud fields produced irregular holes and
   smeared silhouettes even after reducing their frequency and removing the
   horizon projection. That technique did not produce distinct cumulus lobes.
   Replaced it with eight seeded, explicit overlapping ellipse clusters in
   sky-dome tangent space: six broad lower clouds within roughly 4–22° elevation
   and two smaller upper clouds. There are 6–14 ellipses per cluster (82 total for
   the default layout), with a flattened base and generous azimuth gaps. Closest
   ellipse normals and vertical position drive cool blue-grey bases, warm white
   tops and a narrow sun-facing rim. An angular width derived with `fwidth`
   before conditional cloud evaluation antialiases the outer edge. Directional
   bounding circles skip distant clusters before any ellipse evaluation; no
   noise defines the silhouette and no cloud textures are used. Tests sample
   three seeds for connected solid shapes without enclosed holes. The former
   plane approach remains documented above as rejected history.

   Source review caught two errors in the first analytic version: local cloud
   drift moved the shape but left its culling bound fixed, causing eventual
   clipping; the rim smoothstep was inverted and favoured the interior. Drift
   now rotates the complete cloud frame, including the lighting direction, and
   the rim weight increases toward the outer edge. A file replacement attempt
   also failed because the patch included deletion and addition of the same
   path; splitting those operations resolved it without a product change.
2. **Warm walls and cool shade.** Round 2's strong neutral fill restored readable
   brightness but flattened the colour difference between sun and shade. The
   accepted light intensities, shadow settings, grade and .60 band floor stay
   fixed. Building placement metadata now selects a separate material variant:
   direct diffuse gets a warm RGB multiplier (1.14, .986, .80), and indirect fill
   gets a sky-blue multiplier (.82, 1.018, 1.32). Their neutral-input linear
   luminance multipliers are 1.0053 and .9977 respectively, so the correction
   primarily changes hue. This scopes the sun/fill bias to buildings instead of
   recolouring the accepted road, pavement, grass and vegetation. Base textures
   and material colours remain intact. Tests cover metadata detection, shared
   material separation and restoration. The requested approximate 60% shaded
   wall luminance still requires a rendered comparison; the band coefficient
   alone does not establish that measurement.
3. **Sky-facing silhouettes.** The general .82 ink strength was still faint at
   roof/sky boundaries. The contour mask now carries a separate channel for
   foreground depth discontinuities against cleared sky depth. It adds .12 ink
   strength there (.94 maximum), with the existing pixel width and 65–220 m fade.
   Creases, geometry-to-geometry edges and flat-plane rejection keep their
   accepted settings. Regression tests exclude sky-side halos and planar edges
   from the extra ink.

### Round 4 review — 26 September 2026

The reviewer reported that revision `84c751f` was merged as an opt-in look and
accepted the analytic cumulus silhouette direction. Internal cloud seams,
insufficient wall warmth and close-camera contour jaggies still require
correction. The supplied Garden, Lakeside, Shops and close play captures are
preserved unchanged in a new
[`2026-09-26-round-4-feedback`](look-review/2026-09-26-round-4-feedback/) folder.
They show the preceding revision, not the corrections below. The external title
reference remains reference-only and is not stored in the repository.

1. **Cloud polish.** Although silhouette coverage already used the union minimum,
   nearest-lobe normal selection switched abruptly at overlaps. Those switches
   caused the apparent internal overlap bands. The .97 interior coverage also
   allowed sky colour through the body. Alpha now comes only from the union's
   antialiased outer boundary, with fully opaque interiors. Shading blends a
   continuous compact lobe field rather than choosing a winning ellipse. Source
   review also found that blended square-root caps still have sharp derivative
   changes at individual lobe borders; polynomial cap heights replace them.
   The bottom 25–35% of each cloud's actual local height transitions through a
   cool blue-grey underside, with warm tops and a soft sun-facing rim. Angular
   half-widths and half-heights are reduced 30%; six lower groups are tested
   within 4–18° elevation, with two smaller high groups. Large lobes alternate
   with smaller top billows. Seeded layout, 82 total lobes, drift and directional
   culling remain deterministic. Tests sample overlap-boundary normal continuity,
   opaque union topology, connectedness, elevation and drift.
2. **Wall albedo.** Light-only tinting could not supply enough warmth to the
   desaturated base textures. Read-only GLB inspection corrected the assumption
   that the street assets expose separate wall materials: all four building
   families have one UUID-named atlas material for walls, roofs, openings and
   attached details, identically named across both LODs. The illustrated shader
   therefore requires building metadata plus a known atlas material name (or
   an explicitly wall/plaster/stucco-named material). Explicit roof, window,
   glass, wood, door, plant, foliage and metal names are excluded. Within mixed
   atlases, a conservative mask selects pale, low-chroma, matte, non-metallic,
   nearly vertical texels, excluding coloured roofs, dark wood, foliage, glossy
   glass and upward-facing surfaces. It mixes a cream multiplier
   (1.18, 1.02, .80) and an 8% saturation increase at configurable strength .6.
   Existing blue fill remains in place. This is a heuristic, not semantic wall
   segmentation: pale matte vertical trim can match it and some dark or strongly
   coloured plaster can be missed. Exact atlas segmentation is unavailable
   without new masks or asset edits; human inspection must check this boundary.
   `options.wallTintStrength: 0` disables the albedo adjustment independently.
   Tests cover candidate rejection, mask exclusions, bounds, disabled shader
   behaviour and distinct program keys. No texture, geometry or source material
   is rewritten.
3. **Contour aliasing.** The quantized contour mask was applied directly at high
   contrast; beauty-pass multisampling does not antialias a later mask. Added a
   normalized five-tap coverage filter to the existing haze/ink pass, for both
   ordinary and sky-silhouette channels. The centre weight is .6 and the four
   axial neighbours are .1 each, using actual mask dimensions after resize.
   This softens stair-step coverage while preserving integrated ink and leaving
   scene colour textures unfiltered. Tests cover diagonal transition coverage,
   constant-field preservation, total ink weight and resize dimensions. It adds
   four contour-texture reads per output fragment, no render target, no draw
   call and no render pass. Frame time has not been measured for this revision.

**Execution corrections and limits.** A temporary Python editing command warned
about an escaped regular-expression asterisk; the written JavaScript expression
was inspected and the corresponding shader test passed. Plain `npm run build`
failed at Vite's config bundling step with `EPERM` under symlinked
`node_modules/.vite-temp`. The command-line `--configLoader runner` fallback
passed; `package.json` remains `"build": "vite build"`. Dev startup separately
failed on a shared `.vite/deps/_metadata.json` cache unlink, and preview startup
failed with `listen EPERM` on `127.0.0.1:5179`. No fresh browser capture or GPU
cost measurement was possible in this environment. Earlier screenshot folders
and all accepted asset files remain unchanged.

## 4. Verification

### Initial package verification (before Round 1)

Commands run from `studies/colombo-road/viewer`:

- `node --test src/ride/look/*.test.js`: 14 tests passed (phase ranges, material
  preservation, shader hook ordering, deterministic geometry, options, rolling
  averages, resize, toggle restoration, pass orchestration and contour binding).
- `npm test`: 128 passed, 0 failed, 0 skipped; 628.811 ms total in the final run.
  All 114 pre-existing tests passed unchanged, including approved asset and
  animation checks; 14 look tests were added.
- `npm run build`: passed; Vite production build completed in 664 ms.
- `git diff --check`: passed.
- `git diff --cached --name-only`: empty; nothing staged.
- Changed-path inspection: only R3 source files, review controls, package script
  and this record changed; no existing image, texture, GLB, Blender or cyclist
  file changed. No protected progress documents changed.

CPU geometry inspection of the default panorama: 47 silhouette descriptors,
290 triangles in one mesh. Actual vertex radii range from 809.830 to 1147.388 m.
Computed without a GPU using:

```sh
node --input-type=module - <<'JS'
import * as THREE from 'three';
import { createIllustratedAtmosphere, generatePanorama } from './src/ride/look/atmosphere.js';
const view = createIllustratedAtmosphere({ scene: new THREE.Scene() });
const positions = view.panorama.geometry.attributes.position;
const radii = Array.from({ length: positions.count }, (_, i) => Math.hypot(positions.getX(i), positions.getZ(i)));
console.log({ descriptors: generatePanorama().length, triangles: positions.count / 3,
  minimumRadius: Math.min(...radii), maximumRadius: Math.max(...radii) });
view.dispose();
JS
```

| Configuration | Configured passes | Contour size at 1440 × 900, DPR 1.55 | Shadow map | Measured draw calls | Measured frame time |
| --- | ---: | --- | --- | --- | --- |
| Original | 1 | none | 2048 × 2048 px | unavailable | unavailable |
| Illustrated Balanced | 5 | 1116 × 698 px | 1024 × 1024 px | unavailable | unavailable |
| Illustrated High | 5 | 2232 × 1395 px | 2048 × 2048 px | unavailable | unavailable |

Pass counts describe the configured scene/postprocessing chain, excluding
internal shadow and transmission rendering. Node renderer stubs check dispatch
and restoration only; they are not renderer.info GPU measurements. The review
panel and `window.__COLOMBO_ENVIRONMENT__.stats()` expose actual `drawCalls`,
`frameMilliseconds`, `renderPasses`, `outlineResolution` and `shadowMapSize` when
run in a browser. `window.__COLOMBO_GAME__.stats().environment` exposes these on
the play page, including the dynamically loaded traffic.

Available host identifies as Apple M4 Mac mini, 24 GB, not a laptop. The requested
1440 × 900 laptop benchmark and browser shader compilation remain unperformed.
No FPS estimate is inferred from test duration or production build time.

Human benchmark procedure: open the review page at 1440 × 900; select Shops,
Sunny, Clear and Calm; pause movement; wait for the 120-frame readout to settle;
record stats in Original, then Illustrated. Repeat with `quality=high`, other
views, Dusk/Night/Rain, and `play.html?look=illustrated` to inspect moving traffic.
Resize the page and switch back to Original to check restoration. Run the same
sequence on the target laptop before approving the 60 fps target.

### Round 1 verification (before Round 2)

Commands run from `studies/colombo-road/viewer`:

- `node --test src/ride/look/*.test.js`: 26 passed, 0 failed.
- `npm test`: 140 passed, 0 failed, 0 skipped; 541.599 ms total. All 114 original
  tests pass unchanged, including the approved movement and asset checks.
- `npm run build`: passed, production build 540 ms.
- `git diff --check`: passed.
- `git diff --cached --name-only`: empty; no staged changes.
- Changed-path review: no asset, texture, image, cyclist animation, input-reading
  code or protected progress document changed. The only additional environment
  runtime change this round passes the existing viewing target to illustrated
  shadow placement. Original remains the default and bypasses the new pass.

CPU-only geometry inspection: 47 backdrop descriptors, 1086 triangles in one
mesh including the new soft perimeter rings; radii 809.827–1147.388 m. Fog is
0 at 250 m and 350 m, and 0.534666 at 800 m at ground level with Sunny density.
These values come from the exported fog function and position attributes.

The configured pass count is 1 for Original and 6 for Illustrated. At
1440 × 900 and capped DPR 1.55, Balanced uses 1674 × 1046 px normals/contours and
2048 px shadows; High uses 2232 × 1395 px normals/contours and 4096 px shadows.
Fresh GPU draw-call and frame-time measurements remain pending. The reviewer's
16.5 ms figure predates the normal pass, larger shadows and revised cloud shader.

### Round 2 verification (before Round 3)

Commands run from `studies/colombo-road/viewer`:

- `node --test src/ride/look/*.test.js`: 30 passed, 0 failed;
  116.365 ms total.
- `npm test`: 144 passed, 0 failed, 0 skipped; 561.773 ms total.
- `npm run build`: passed; Vite reported 519 ms.

From the worktree root, `git diff --check` passed and
`git diff --cached --name-only` returned no staged files. Changes remain in the
working tree. This round changes no assets, animation data or keyboard input.

The configured chain remains six passes for Illustrated and one for Original.
Fog still begins beyond 350 m; panorama bounds and geometry are unchanged.
GPU confirmation remains pending for stripe removal, shadow detachment versus
acne, pavement brightness, the 55–70% shade/lit luminance target, cloud form,
contour coverage and new frame time. The supplied 16.5 ms result is recorded as
reviewer-provided evidence for the previous capture, not as a new measurement.

### Round 3 verification (before Round 4)

Commands run from `studies/colombo-road/viewer`:

- `node --test src/ride/look/sky.test.js`: 3 passed, 0 failed after the drift and
  rim correction. Final full-suite verification also includes sampled spherical
  elevation and culling-bound assertions added during source review.
- `npm test`: 148 passed, 0 failed, 0 skipped; 654.873 ms total.
- `npm run build`: passed; Vite reported 642 ms.

From the worktree root, `git diff --check` passed and
`git diff --cached --name-only` returned no staged files. No asset, input,
animation, global lighting, shadow settings or grade changes were made this round.

The deterministic layout has 8 clouds, 82 total lobes, 6 lower clouds tested
within 4–22° elevation and 2 smaller upper clouds tested within 28–52°.
Each lower-cloud centre is separated from its neighbour by at least 58° azimuth.
The hole/connectivity check samples a 100 × 72 grid per cloud across 3 seeds.
Cloud yaw advances at .00009 rad/s (about .3094°/minute), wraps after a full turn,
and moves sampling, directional culling and illumination into the same frame.
The configured pass count remains six for Illustrated and one for Original.
The shader adds no draw calls or render passes; fresh GPU draw-call and timing
measurements have not been made for this revision. The reviewer's 16.6 ms/frame
measurement applies to the supplied preceding captures.

Fresh GPU review remains pending for cumulus form, wall warmth/cool shade,
rendered shade/lit luminance ratio, sky silhouette ink and frame time. The tests
establish layout and restoration contracts, not appearance approval.

### Round 4 verification

Commands run from `studies/colombo-road/viewer`:

- `node --test src/ride/look/sky.test.js`: 4 passed, 0 failed; 165.550 ms in the
  final focused run after smooth-cap and underside-height corrections.
- `npm test`: 153 passed, 0 failed, 0 skipped; 782.575 ms total.
- `npm run build`: failed before source compilation with `EPERM` opening Vite's
  temporary bundled config under `node_modules/.vite-temp`.
- `npm run build -- --configLoader runner`: passed; Vite reported 661 ms.
- `npm run dev -- --configLoader runner --host 127.0.0.1 --port 5179`: failed
  with `EPERM` unlinking the shared dependency cache metadata.
- `npm run preview -- --configLoader runner --host 127.0.0.1 --port 5179`:
  failed with `listen EPERM`; no GPU session was started.

From the worktree root, `git diff --check` passed, and
`git diff --cached --name-only` returned no staged paths. Changed-path review
shows only the look modules/tests, this record and four new copies of supplied
review images. `package.json`, Original rendering, existing images/assets,
layout, movement, input and animation files are unchanged.

Static cost: six Illustrated passes remain; the ink filter changes one contour
read to five per output fragment. At 1440 × 900 and DPR 1 this is 5,184,000 added
texture sample operations per frame; at the 1.55 cap the 2232 × 1395 target adds
12,454,560. These counts describe shader work, not measured time or memory
traffic. The prior reviewer-provided ~16.6 ms frame interval is historical;
new frame-cost delta, cloud appearance, wall selection and close-camera line
smoothness all await the next GPU capture.

## 5. Limitations and open questions for human review

- Human review must approve appearance, cloud shapes, contour weight, material
  band thresholds, phase balance and long shadows before changing the default.
- Normal contours deliberately omit texture-normal detail; shallow geometric
  creases below the threshold may still need tuning in the next capture.
- Transparent surfaces that do not write depth inherit the depth behind them;
  markers remain legible but haze is an approximation at those pixels.
- Skyline coordinates and silhouettes are artistic, not mapped building claims.
- The 60 fps target is not yet established on the requested laptop hardware.

## Review status — 26 September 2026

Revision `84c751f` was delivered and merged as an opt-in look, according to the
reviewer. Original remains the default. Accepted for that captured revision:
sky gradient, haze distances, shadow quality without striping, balanced shade
levels, slate asphalt, natural grass and the analytic cumulus silhouette
approach. Overall appearance has not been approved.

Round 4 feedback rejected internal cloud seams, weak wall warmth and jagged
close-camera contour lines. The corrections above pass automated checks but
remain uncommitted and await fresh human GPU review. In particular, confirm
that the atlas wall mask excludes openings and attached details, and that the
ink filter smooths long kerbs without making silhouettes too soft. No new
frame-time claim is made.

Earlier captures under `look-review/2026-09-25-round-1/` and
`look-review/2026-09-26-round-4/` are retained as historical evidence. The newly
preserved supplied input set is
[`2026-09-26-round-4-feedback`](look-review/2026-09-26-round-4-feedback/), including
the close play camera that exposed contour aliasing. None of these captures
shows the current unreviewed corrections.
