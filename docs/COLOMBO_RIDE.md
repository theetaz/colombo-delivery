# Colombo Ride — real-road bicycle world

Status: planning checkpoint, 25 September 2026.

Colombo Ride replaces the authored 190 m test street with a bounded set of
real Colombo roads and junctions, dresses them in an illustrated look, and
gives the bicycle physically grounded handling. Delivery gameplay moves onto
this world once the roads and riding feel pass human review.

## Goals

1. **Real roads, deliberately bounded.** Select a connected loop of main
   roads, sections and junctions from the 14 September 2026 OpenStreetMap
   snapshot in [`studies/colombo-road`](../studies/colombo-road/README.md).
   Every mapped road in the loop keeps its source geometry, name, direction
   and junction topology. Roads outside the loop are not simulated.
2. **An illustrated look.** Match the qualities of the public
   [Paper Route](https://www.paperroute.lol/) reference: painted skies with
   soft cumulus clouds, warm directional sunlight and long soft shadows,
   cel-style banded shading, restrained ink contours, saturated but calm
   colour, atmospheric depth toward a distant skyline, and clean readable
   roads with grass verges and pavements. No Paper Route assets, textures or
   source are used; the look is rebuilt from these observable qualities.
3. **Physical riding.** Replace the current constant-acceleration bicycle with
   a force-based model: rider power, mass, rolling resistance, air drag,
   braking within tyre grip, speed-dependent steering, lean, slopes, surface
   friction, kerbs, and collisions that deflect rather than stop dead.
4. **A free road for bicycles.** Motor traffic is light and never the main
   obstacle in this phase. The loop is a calm place to ride, explore and later
   deliver.

## Work packages

| Package | Scope | Depends on |
| --- | --- | --- |
| R1 Route data | Rank candidate loops from the snapshot; extract the chosen loop into a canonical corridor model (centrelines, widths, lanes, directions, junctions, signals, frontage lines) with a deterministic build script and tests. | Snapshot |
| R2 Bicycle physics | Force-based riding model behind the existing movement contract, so approved walking, pedalling and mount/dismount animation stay intact. Measured targets below. | — |
| R3 Illustrated look | Sky, lighting, cel shading, contours, fog and grading as a reusable look module, first proven on the approved Lake Garden Street with a before/after toggle. | — |
| R4 World geometry | Road surfaces, junction fills, kerbs, pavements, left-hand markings and collision edges generated from the R1 model. | R1 |
| R5 Dressing | Frontage buildings, trees, lake edge, Lotus Tower and skyline placed along the real loop, reusing approved kits. | R3, R4 |
| R6 Delivery integration | Move the delivery session, minimap and stops onto the real loop. Stops stay labelled fictional until field-checked. | R2, R4, R5 |

R1, R2 and R3 are independent and proceed in parallel. Each package keeps its
own record under [`docs/ride/`](ride/) describing the approach taken, the
mistakes found and how they were corrected.

## Physics targets

Reference: city bicycle with an 85 kg combined rider and bicycle on dry,
level asphalt, no wind. Values are gameplay targets informed by common
cycling physics, not measured Colombo riders.

| Behaviour | Target |
| --- | --- |
| Relaxed cruising speed | 18–22 km/h |
| Sustained sprint ceiling | 30–34 km/h |
| 0 → 20 km/h at full effort | 4.5–6.5 s |
| Coasting from 20 km/h, level | Still above 12 km/h after 10 s |
| Normal braking | About 3 m/s² |
| Hard braking limit on dry asphalt | About 6 m/s², bounded by grip |
| Steering | Tight at walking pace, progressively limited with speed |
| Lean | Follows speed and turn radius; capped for readability |
| Surfaces | Grass and wet paving raise resistance and lower grip |
| Kerb | Low, slow approach rolls over with a bump; steep or fast approach deflects |
| Wall or vehicle contact | Slide along the surface, losing the normal component of speed |

## Look targets

- Sky dome with painted gradient, layered cloud banks and a warm sun glow.
- Directional sun with soft shadows; hemisphere fill tinted sky-blue and
  grass-green.
- Two- or three-band cel shading on buildings, vegetation, rider and bicycle.
- Screen-space contours from depth and normals, thin and dark warm brown.
- Height and distance haze toward a distant Colombo skyline and sea horizon.
- Colour grading toward warm highlights and teal shadows.
- A before/after toggle and frame-time readout on the review page.
- Budget: 60 fps target on the reference desktop at 1440 × 900.

## Review gates

Each package passes its automated tests and production build, then a human
review in the browser. Appearance and handling are approved only by human
review. Rejected attempts are preserved in the package record.

## Progress log

- 25 Sep — Plan, targets and work packages defined. Visual reference
  observations taken from the public Paper Route home page, title screen and
  development archive.
- 25 Sep — R2 bicycle physics merged after two review rounds; targets met in
  simulation, handling awaits human playtesting. R1 route candidates and the
  R3 look are in review.
- 26 Sep — Route F selected by the project owner: the D. R. Wijewardene
  Mawatha lakeside boulevard past Lotus Tower, T. B. Jayah Mawatha and a small
  block of local streets (3.94 km). R4 world geometry starts from it.
