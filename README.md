# Colombo Delivery

Colombo Delivery is a browser-based 3D delivery-game project built around real
Colombo roads and coordinates. The long-term progression begins with a bicycle,
continues through electric bicycles and motorbikes, and later adds cars. Work is
currently split between the original playable Lotus Tower prototype and a newer,
standalone first-district study.

Repository: [theetaz/colombo-delivery](https://github.com/theetaz/colombo-delivery)

## Current checkpoint — 25 September 2026

Work has begun on [Colombo Ride](docs/COLOMBO_RIDE.md): a bounded set of real
Colombo roads with an illustrated look and physically grounded riding. The
playable game now uses a [force-based bicycle model](docs/ride/R2_BICYCLE_PHYSICS.md)
(cruise about 21 km/h, Shift to sprint about 34 km/h, braking that builds with
hold time). Route selection and the illustrated look are in review.

### Previous checkpoint — 15 September 2026

The original app has a controllable bicycle, three generated practice jobs,
locally saved earnings, a north-up practice minimap, and a warm illustrated
900 × 900 m Lotus Tower road slice. These are bounded game prototypes. The
delivery markers and road presentation have not passed the field checks needed
to claim safe or legal real-world routes.

The newer [Colombo road and animation study](studies/colombo-road/README.md) is a
separate 1.8 × 1.8 km geographic and movement package. It contains the district
map, editable Blender scenes, browser assets, a limited one-route car delivery
pilot, a cyclist studio, walking, pedaling, and bicycle mount/dismount previews.
It was consolidated into this repository in
[`80270cb`](https://github.com/theetaz/colombo-delivery/commit/80270cb69b26869f357e6924db0667428cf93ca8)
with all 11 original study commits preserved in history.

Human review approved the study's walking cycle, and the previously approved
pedaling track is preserved unchanged. This does not approve the cyclist study
as final character quality. The revised mounting and dismounting animations
were human-approved on 15 September 2026 at the leg-corrected `939c56b`
checkpoint.
The study reuses the approved bicycle design with a fitted saddle. Earlier
full-body stationary rider fits and clean-rig checkpoint 1 in the original app
were rejected; later diagnostic experiments did not produce a review candidate.
Those rejected historical prototypes do not describe the newer study's approved
walk. See [stationary rider fit](docs/RIDER_FIT.md) and the
[study movement record](studies/colombo-road/cyclist/MOVEMENT.md).

The latest environment checkpoint combines the selected green neighborhood,
small-shop street and lakeside concepts in a
[190 m street composition](studies/colombo-road/streets/composition/README.md).
It includes editable Blender architecture and landscape kits, textured roads
and pavements, and three street-level review views. Positive human feedback
on this composition prompted a larger environment experiment.

The [living-street expansion](studies/colombo-road/streets/composition/ASSET_GUIDE.md)
adds tropical planting varieties, supermarket and residential exteriors,
night-time path lighting and background vehicles. A stable asset and place
registry links selected delivery locations to exterior building entrances.
Human feedback rejected the expansion's visual result and requested a
Tripo-based asset workflow before further modeling. The
[Tripo-to-Blender production guide](docs/TRIPO_BLENDER_ASSET_PIPELINE.md)
now records source generation, cleanup, motion preparation, export and human
review. Tripo CLI 0.4.0 and the Blender 5.1.2 workstation are configured.
The first [generated vegetation kit](studies/colombo-road/vegetation/README.md)
takes three tree silhouettes and two grass forms through source generation,
Blender preparation and an independent browser review. Positive human feedback
approved their reuse in the first assembled street.

The new [Lake Garden Street environment](docs/FIRST_STREET_ENVIRONMENT.md)
reuses that vegetation, the approved courier and bicycle, and existing road
materials. Five new Tripo sources supply a market, café, verandah house,
apartment building and flowering shrub. The 190 m authored corridor contains
12 building placements, 14 trees, 24 smaller planting groups and four fictional
exterior delivery references. Human feedback approved the assembled environment
on 15 September and requested a playable game in these surroundings. This is a
Colombo-inspired pilot; its buildings and addresses are not surveyed locations.

The [single-player game](docs/SINGLEPLAYER_GAME.md) now connects that street to
a three-job delivery shift, the approved walking and cycling controls, local
traffic, a compact minimap and saved browser progress. Open **Play** to collect
and deliver parcels; environment and asset inspection remain on separate pages.
Player commands, simulation state and rendering are separate responsibilities
in preparation for multiplayer. Accounts, WebSockets and a shared server world
are later milestones. This game checkpoint is ready for human playtesting.

## Development checkpoints

| Date | Checkpoint | Status and evidence |
| --- | --- | --- |
| 11 Sep | [Project foundation](docs/BUILD_TIMELINE.md#2026-09-11--project-foundation) | Game scope, staged roadmap, browser architecture, and public progress record established. |
| 11 Sep | [Lotus Tower road audit](docs/MAP_DATA_AUDIT.md) | Reproducible OSM desk audit delivered. Field checks for access, entrances, stopping, junctions, and current conditions remain open. |
| 11 Sep | [First 3D road prototype](docs/ROAD_PROTOTYPE.md) | 109 saved OSM ways rendered in an inspectable 900 × 900 m Three.js slice. |
| 11 Sep | [First controllable bicycle](docs/BICYCLE_PROTOTYPE.md) | Assisted bicycle controls, camera, surface handling, collisions, and reset added to the road slice. |
| 13 Sep | [Practice delivery loop](docs/DELIVERY_PROTOTYPE.md) | Three generated timed jobs, pickup/drop-off gates, rewards, and local aggregate progress implemented; published with the prototype-art checkpoints in [`c4f013d`](https://github.com/theetaz/colombo-delivery/commit/c4f013dabdf1cd815e9f22492cb4b05efa9c8c18). |
| 13 Sep | [Environment and minimap](docs/VISUAL_PROTOTYPE.md) | Warm illustrated scenery, compact HUD, street-quality pass, and [practice minimap](docs/MINIMAP_PROTOTYPE.md) added and browser reviewed. |
| 13 Sep | [Teenage courier character](docs/CHARACTER_ART_PIPELINE.md) | Original 2D concept, textured 3D reconstruction, Blender cleanup, and standing-character review followed the earlier [courier-detail study](docs/CHARACTER_STUDY.md). Appearance review did not establish riding deformation quality. |
| 13 Sep | [Customization and garment fit](docs/CHARACTER_CUSTOMIZATION.md) | 23-choice Courier Studio, skin and outfit colors, optional accessories, saved looks, and successive full-length trouser refinements implemented as a static wardrobe preview. |
| 13 Sep | [Backpack and animated rider](docs/RIDER_EQUIPMENT.md) | Insulated delivery backpack and a playable bicycle-rider prototype added; it remained a technical prototype rather than the target hero quality. |
| 13 Sep | [Standalone commuter bicycle](docs/BICYCLE_REBUILD.md) | Bicycle-only model human-approved at frozen GLB hash; subsequent stationary rider fits were reviewed separately and rejected. |
| 14 Sep | [Rider source audit](docs/BUILD_TIMELINE.md#2026-09-14--clean-rig-revision-2-repair-and-source-audit) | Rejected rigs and deformation evidence preserved; the audit corrected the construction history. Revision 2 failed engineering bounds and was not sent for human review. |
| 15 Sep | [First-district study baseline](docs/BUILD_TIMELINE.md#2026-09-15--standalone-study-baseline-preserved) | Standalone 1.8 × 1.8 km map from a 14 September OSM snapshot, review viewer, limited car delivery pilot, cyclist asset, and movement testbed preserved. |
| 15 Sep | [Walking approval](studies/colombo-road/docs/visual-history/2026-09-15-walk-approved/README.md) | Upright gait refined through planted contacts, momentum handoffs, smooth curves, and removal of repeated pelvis/knee motion; human-approved result preserved. |
| 15 Sep | [Bicycle transitions](studies/colombo-road/cyclist/TRANSITIONS.md) | Reference-guided mount/dismount sequences added and leg paths corrected while preserving the approved walking and pedaling tracks; the `939c56b` revision is human-approved. |
| 15 Sep | [Study consolidation](docs/BUILD_TIMELINE.md#2026-09-15--colombo-road-and-movement-study-consolidated) | Map data, Blender sources, browser assets, tests, 37 milestone captures, and original commit history moved into this repository. |
| 15 Sep | [Colombo street art study](studies/colombo-road/streets/README.md) | Textured asphalt, source-aware inferred lane treatment, a separate left-hand traffic-flow aid, and six original Blender building families added; review requested a more realistic visual direction. |
| 15 Sep | [Street concept directions](studies/colombo-road/streets/concepts/2026-09-15-directions/README.md) | Green neighborhood, neighborhood shops, and lakeside street concepts explored; a combination of A, B and C was selected. |
| 15 Sep | [Combined street composition](studies/colombo-road/streets/composition/README.md) | A 190 m authored street brings gardens, varied shopfronts and a lakeside promenade together. Blender sources and browser review delivered; positive feedback prompted the living-street expansion. |
| 15 Sep | [Living street assets and addresses](studies/colombo-road/streets/composition/ASSET_GUIDE.md) | Expanded flora, buildings, address IDs, lighting and background traffic implemented. Human review rejected the visual result and requested a Tripo-based production workflow. |
| 15 Sep | [Tripo-to-Blender production guide](docs/TRIPO_BLENDER_ASSET_PIPELINE.md) | CLI 0.4.0 installation and authentication verified; V3 documentation and installed command behavior reviewed. Asset stages, recovery, Blender contracts and human review documented before a first pilot. |
| 15 Sep | [Blender Tripo setup](docs/TRIPO_BLENDER_ASSET_PIPELINE.md#blender-workstation-setup) | Official Tripo 3D 0.7.7 installed and authenticated in Blender 5.1.2; restart, scene-save credential protection and local Studio Bridge connection checked. No generation submitted. |
| 15 Sep | [Generated vegetation review](studies/colombo-road/vegetation/README.md) | Three Tripo tree candidates and two grass candidates, editable Blender sources, two LODs per asset, wind masks and a separate weather review. Positive human feedback approved reuse in the street environment. |
| 15 Sep | [Essential assets and assembled street](docs/FIRST_STREET_ENVIRONMENT.md) | Five necessary source models prepared in Blender and combined with existing assets in an explorable 190 m street. Positive human feedback approved the environment and requested the single-player game. |
| 15 Sep | [Single-player delivery shift](docs/SINGLEPLAYER_GAME.md) | Three timed jobs, local progress, left-hand ambient traffic and a focused game interface reuse the approved environment and animations. Multiplayer boundaries are documented; human gameplay feedback is the next review. |
| 25 Sep | [Colombo Ride plan](docs/COLOMBO_RIDE.md) | Real-road bicycle world planned in six packages: route data, physics, illustrated look, road geometry, dressing and delivery integration. Each package keeps a record of approach, mistakes and corrections. |
| 25 Sep | [Force-based bicycle physics](docs/ride/R2_BICYCLE_PHYSICS.md) | Rider power, drag, rolling resistance, grip-bounded braking, speed-limited steering, surfaces, slopes, kerbs and sliding collisions replace constant acceleration. Targets met in simulation after two review corrections; handling awaits human playtesting. |

The [build timeline](docs/BUILD_TIMELINE.md) provides the full chronological
record and commit-pinned artifacts. The [development log](docs/DEVELOPMENT_LOG.md)
records detailed verified changes, and the
[main branch history](https://github.com/theetaz/colombo-delivery/commits/main)
is the public implementation record.

## Preview the first-district study

Use Node.js 24 or newer and npm 11 or newer for the repository commands. Run
these from the repository root:

```sh
npm run study:install
npm run study:dev
```

Open these local pages:

- [Play the single-player delivery game](http://127.0.0.1:5175/play.html)
- [Map and limited car-delivery pilot](http://127.0.0.1:5175/#drive)
- [Dressed street study](http://127.0.0.1:5175/#street)
- [Combined garden, shops and lakeside composition](http://127.0.0.1:5175/street-composition.html)
- [Vegetation, wind and weather review](http://127.0.0.1:5175/vegetation-review.html)
- [Lake Garden Street environment](http://127.0.0.1:5175/environment.html)
- [Walk and ride courtyard](http://127.0.0.1:5175/movement.html)
- [Bicycle transition review](http://127.0.0.1:5175/transitions.html)
- [Walking review](http://127.0.0.1:5175/walking.html)
- [Cyclist studio](http://127.0.0.1:5175/cyclist.html)

The [viewer guide](studies/colombo-road/viewer/README.md) explains every preview
and its controls. Validate the standalone study with:

```sh
npm run study:test
npm run study:build
```

The car pilot covers one 580 m corridor and one fictional collection/delivery
pair. It is a local arcade test, not a fleet unlock, complete routing system, or
integration of the district into the original app.

## Run the original bicycle game prototype

Use Node.js 24 or newer and npm 11 or newer:

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 5173
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). Ride with `W` or the up
arrow, steer with `A` / `D` or the arrow keys, brake with `S`, the down arrow, or
space, press `R` to reset, and press `F` to switch to the map inspector. Select
**Accept job** or press `E` to start a practice delivery, then use the same
action while stopped inside its generated pickup and drop-off markers.

Build and verify the original app with:

```sh
npm run typecheck
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 5174
```

The browser scene reads the committed offline road artifact and does not fetch
live map data.

## Visual record

[![Approved walking study](studies/colombo-road/docs/visual-history/2026-09-15-walk-approved/01-walking-side.png)](studies/colombo-road/docs/visual-history/2026-09-15-walk-approved/README.md)

*The walking checkpoint is preserved separately from the later, approved
`939c56b` bicycle transition review.*

[![Completed first practice delivery](docs/milestones/2026-09-13-courier-bicycle.jpg)](docs/DELIVERY_PROTOTYPE.md)

*The original app after completing its first generated practice job with the
polished courier bicycle and rider prototype.*

[![Lotus Tower road audit](docs/maps/lotus-tower-road-audit.svg)](docs/MAP_DATA_AUDIT.md)

*The Stage 1 OSM desk audit. Candidate markers remain unverified for real-world
access, stopping, and safety.*

The [study screenshot timeline](studies/colombo-road/docs/visual-history/README.md)
preserves 37 browser captures across approved walking, the initial bicycle
transition study, and the corrected leg-motion pass.

## Reproduce the original map audit

Python 3.12 is recommended and is the tested version. The scripts use only the
standard library and reproduce the committed snapshot without network access:

```sh
python3 scripts/audit_road_network.py
python3 scripts/build_map_preview.py
python3 -m unittest discover -s tests -v
```

Only refresh the live OSM input when intentionally beginning a new, separately
reviewed snapshot:

```sh
python3 scripts/fetch_osm_data.py
```

Serve the interactive audit preview locally with:

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory docs/maps
```

Then open
[http://127.0.0.1:4173/lotus-tower-road-audit.html](http://127.0.0.1:4173/lotus-tower-road-audit.html).

## Project principles

- Preserve real road geometry, names, directions, junctions, and coordinates
  where source data can be verified.
- Keep generated practice stops distinct from verified delivery destinations.
- Make safe driving compatible with delivery deadlines.
- Keep bicycle and motorbike handling approachable with assisted balance.
- Scale the browser map by loading nearby city sections and simplifying distant
  scenery.

## Documentation guide

- [Roadmap](docs/ROADMAP.md) — staged plan and acceptance criteria.
- [Architecture](docs/ARCHITECTURE.md) — technical design and implemented
  audit, rendering, and bicycle-control pipeline.
- [Build timeline](docs/BUILD_TIMELINE.md) — chronological public checkpoints
  with commit-pinned evidence.
- [Development log](docs/DEVELOPMENT_LOG.md) — detailed verified change record.
- [Colombo road study](studies/colombo-road/README.md) — standalone district
  asset, source limitations, provenance, and rebuild commands.
- [Study viewer](studies/colombo-road/viewer/README.md) — map, delivery, cyclist,
  walking, and transition previews.
- [Character art pipeline](docs/CHARACTER_ART_PIPELINE.md) — hero-character
  direction, reconstruction stages, and remaining rights/review gates.
- [Tripo-to-Blender production guide](docs/TRIPO_BLENDER_ASSET_PIPELINE.md) —
  model selection, source preservation, task recovery, editable assets and
  human review before reuse.
- [Vegetation kit](studies/colombo-road/vegetation/README.md) — generated tree
  and grass sources, Blender preparation, wind data and review controls.
- [First street environment](docs/FIRST_STREET_ENVIRONMENT.md) — essential
  exterior assets, placement rules and the walking/cycling playtest.
- [Vehicles and progression](docs/VEHICLES.md) — implemented bicycle contract
  and planned vehicle roles.
- [Data sources](docs/DATA_SOURCES.md) — OSM provenance, interpretation,
  attribution, and licence handling.

## Next checkpoints

The next environment checkpoint is human playtesting of Lake Garden Street:
building frontage orientation and proportions, planting variety, pavement
clearance, walking/cycling contacts and night lighting. Refine these assets
from that feedback before spending on further families. The earlier
living-street result is preserved as a rejected experiment.
The mount/dismount sequences are already human-approved at `939c56b`.
The standalone district still needs street-level accuracy review,
bridge and lane refinement, routing rules, collisions, traffic, and integration
before it can become city gameplay. The original practice loop still needs
verified pickup/drop-off locations and the Stage 1 field checks before its
markers can represent real delivery stops.
