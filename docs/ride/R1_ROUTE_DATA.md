# R1 route data

## Goal and scope

Choose and compare six continuous riding circuits from the bundled 14 September 2026 OpenStreetMap snapshot. Keep A as the default corridor while new tower/lake alternatives await human route selection. This package covers data extraction, plan maps and runtime spatial queries. It adds no road meshes or game behaviour.

The source describes mapped roads, controls and regional ground height. It does not establish current riding conditions, surveyed kerbs, pavement widths, stop lines or legal bicycle access on every road. In particular, `trunk` ways have no `bicycle=no` tag on these selected segments; that absence is not proof of safe or permitted cycling.

## Approach

### Round 2 review and expanded search

The first ranking answered the original brief but missed the product's priority scenery. The expanded search permits mapped bridge ways no longer than 80 m with layer 0 or 1, while continuing to reject longer or multi-level bridges and tunnels. Each selected bridge segment carries `deck_assumption: "flat deck at approach height"`; its flat height comes from the first graph node of the mapped bridge way. This is a geometry placeholder, not a measured bridge deck or a clearance estimate. The source graph's regional terrain heights do not resolve deck elevations.

Mapped `trunk` ways are eligible when no bicycle or access prohibition is tagged. Each selected trunk segment carries `cycling_review_required: true`; absence of a restriction tag does not establish legal access or comfort. Service roads, slip links, motorway classes and mapped access prohibitions remain excluded.

New selections may form a connected network: a directed, closed main circuit of 2.5–5 km and no more than two outward branches, each no longer than 400 m and mapped for travel in both directions. Circuit traversals follow source directed edges, and branch travel is checked in both directions against source edges and listed turn restrictions. `stats.total_length_m` for a network is the unique selected centreline length; `stats.main_circuit_length_m` is the ride around its main circuit. Road-class shares use total unique selected centreline, including branches.

The builder compares A, B and C against their existing JSON and SVG bytes on each run and leaves matching files untouched. It fails if source or implementation changes would alter those approved outputs. The requested candidate alone becomes `corridor.json`; the default remains A.

A narrowly scoped, explicitly approved exception admits directed edge `1245423506:0:f`: **9.697450 m of selected centreline from a 262.852746 m mapped service way**. The exact selection entry records the reason `short connector completing the Beira Lake circuit; flagged for human cycling review`. The builder accepts only that edge and reason, limits it to 10 m, still rejects access prohibitions, and emits `review_flags: ["service_connector"]` with the OSM way ID, original edge ID, full source-way length and length provenance. Approval of this data exception does not establish lawful or comfortable cycling on the ground; the rest of the service way remains excluded.

With that connector, D, E and F are built directed circuits. All three use the same mapped D. R. Wijewardene Mawatha lake-side spine and one mapped roundabout. F adds roughly 1.34 km east of D and is the most geographically distinct. Their water-proximity measure uses the bundled **5 September 2026** water mesh with **14 September 2026** road geometry. It identifies near-water centreline, not visible shoreline or a confirmed calm ride.

### Round 2 ranking across all six candidates

The rank prioritizes the requested Lotus Tower and Beira Lake setting, then avoids trunk exposure, then considers junction complexity and structural assumptions. It is an ordinal product screen, not a measured traffic, comfort or safety score. Main-road share counts primary, secondary and tertiary centreline. Tower distance uses the resampled selected centreline and the manifest origin. “Lake context” means the bundled water mesh, not a field-checked view.

| Rank | Candidate and plan | Circuit | Main roads | Trunk | Bridge / connector | Significant / raw multiarm | Signals / roundabout ways | Tower distance | Lake context |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
| 1 | [D: compact Beira frontage](maps/D.svg) | 2,597.93 m | 99.63% | 0 m | 2 short ways, 59.14 m / 9.70 m | 6 / 25 | 0 / 1 | ~121 m | ~582 m within 50 m |
| 2 | [E: Beira frontage and T. B. Jayah](maps/E.svg) | 3,071.26 m | 99.49% | 0 m | 2 short ways, 59.14 m / 9.70 m | 6 / 32 | 0 / 1 | ~121 m | ~582 m within 50 m |
| 3 | [F: Beira frontage and eastern local streets](maps/F.svg) | 3,937.45 m | 84.55% | 0 m | 2 short ways, 59.14 m / 9.70 m | 6 / 41 | 0 / 1 | ~121 m | ~582 m within 50 m |
| 4 | [A: Pettah–Gas Works–San Sebastian](maps/A.svg) | 2,585.34 m | 96.57% | 88.81 m | 0 / 0 | 22 / 47 | 4 / 2 | ~822 m | No lake-edge route selected |
| 5 | [C: Pettah Cross Streets](maps/C.svg) | 2,624.71 m | 79.36% | 0 m | 0 / 0 | 19 / 46 | 2 / 1 | ~822 m | No lake-edge route selected |
| 6 | [B: Pettah–San Sebastian Hill](maps/B.svg) | 2,511.37 m | 92.34% | 192.44 m | 0 / 0 | 37 / 55 | 3 / 3 | ~626 m | No lake-edge route selected |

All six main traversals are closed and follow mapped directed edges, with no listed turn-restriction conflicts and no branch spurs in these selections. D/E/F each select two bridge ways, 29.576 m and 29.568 m long, both layer 1; each road segment is marked with a flat-deck assumption. The service connector is the only selected exception to the excluded road classes. Other selected excluded-feature count is zero. Excluded touching-edge counts are D 24, E 32 and F 42; the older A/B/C counts remain in the round-1 table below.

The A/B/C significant counts in this comparison were recalculated from their unchanged selected nodes, mapped controls, roundabout ways and all incident source-road arms using the round-2 definition. Their original JSON files do not store `significant_junctions`; D/E/F do. The raw multiarm values are unchanged.

**Recommendation for human review: D over A.** D places a mapped ride about 121 m from the Lotus Tower origin and runs beside the bundled Beira-area water context, while A stays in Pettah roughly 822 m from the tower and does not follow the lake edge. D has no trunk centreline and 6 significant mapped junctions; A has 88.81 m of trunk and 22 significant nodes. A avoids bridge-deck assumptions and the service connector, and includes four mapped signal nodes. Neither mapped source establishes traffic calmness, bicycle access at the connector, bridge grade or an unobstructed lake view. Keep `corridor.json` on A until the human reviewer selects a replacement.

The plans use water triangles from the bundled `source/context.json` city context dated 5 September 2026 (SHA-256 `e2e9e5ef3a3623547469e0ad214f64c171e1ce21f64112fcda60c145d376611d`). The manifest clips the district at X −1,300 to 500 m and north −450 to 1,350 m; the district GLB has a `water` mesh whose position accessor spans X −1,300 to 500 m and Z −1,213.165 to 450 m. This places the water geometry inside the same local district extent as the selected roads. The road snapshot is dated 14 September 2026. The blue fill shows bundled context water, not a surveyed shoreline, and it does not prove that a selected road has an unobstructed lake view. The Beira Lake edge is inferred from the mesh location and nearby road/bridge geometry rather than a lake-name attribute. Lotus Tower is marked at the manifest origin (0, 0). The D. R. Wijewardene Mawatha circuit passes about 121 m from that origin; nearer mapped ways are predominantly service roads and remain excluded except for the declared 9.697450 m connector. “Tower-adjacent” is more precise than “forecourt frontage.”

For the new candidates, `significant_junctions` counts source graph nodes with at least three incident arms tagged `tertiary`, `secondary`, `primary` or `trunk`, plus mapped control nodes. Each selected roundabout way adds one representative node only if its feature has not already been counted. This prevents a two-arm curve vertex on a roundabout from being counted as another rider decision. `multiarm_junctions` retains the original raw count of nodes with at least three physical source-road arms, including excluded roads. These measures remain approximations of rider experience because separate carriageways can split one physical intersection across several graph nodes.

### Round 1 circuit selection (historical)

The candidate search filtered out service and slip classes, mapped access prohibitions, bridges, tunnels, non-zero layers and base-graph-ineligible edges. It treated each directed source edge as a possible traversal and retained simple cycles: the final node returns to the first, no other graph node repeats, and every step follows a directed source edge. All four source turn restrictions were checked against adjacent selected way transitions. Each candidate has **100% circuit length and 0 m of spurs**. These are graph circuits, not street-level safety assessments.

The search first explored Lotus Tower, Beira Lake and Slave Island as possible anchors. The filtered directed graph there did not yield a 2.5–5 km simple cycle. The qualifying circuits cluster around mapped Pettah streets, Gas Works and San Sebastian. All three include Pettah; none reaches Lotus Tower, the Beira Lake edge, Slave Island or Fort. “Pettah” is a mapped area description, not a surveyed landmark location.

Ranking uses a 100-point screening score: 30 × primary/secondary/tertiary length share; 15 for a directed closed simple cycle; 15 for zero selected prohibited features and zero listed turn conflicts; 10 for length within 2.5–5 km; 5 each for at least one mapped signal and roundabout; 10 for Pettah adjacency; and 10 for the requested 4–10 junction range. This is a comparative screen, not a safety rating. `trunk` is **not** counted as a preferred main road.

| Rank | Circuit and plan | Length | Main roads | Trunk | Junction nodes: signal / roundabout / mini / crossing / priority | Multiarm nodes | Distinct roundabout ways | One-way conflicts | Selected excluded features | Touching edges left out | Spur | Score |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | [A: Pettah–Gas Works–San Sebastian](maps/A.svg) | 2,585.34 m | 2,496.53 m (96.57%) | 88.81 m (3.43%) | 4 / 7 / 0 / 0 / 39 | 47 | 2 | 0 | 0 | 53 | 0 m | 89.0 |
| 2 | [B: Pettah–San Sebastian Hill](maps/B.svg) | 2,511.37 m | 2,318.93 m (92.34%) | 192.44 m (7.66%) | 3 / 35 / 0 / 0 / 38 | 55 | 3 | 0 | 0 | 66 | 0 m | 87.7 |
| 3 | [C: Pettah Cross Streets](maps/C.svg) | 2,624.71 m | 2,083.02 m (79.36%) | 0 m | 2 / 10 / 0 / 0 / 41 | 46 | 1 | 0 | 0 | 58 | 0 m | 83.8 |

The junction types count **graph nodes**, while “distinct roundabout ways” counts mapped roundabout features. A long roundabout arc contains several graph nodes. “Multiarm nodes” counts points with at least three source-road arms, including roads left outside the selected corridor. Even the smallest candidate has 46 such nodes, far above the requested 4–10; the dense Pettah source topology and 2.5 km minimum length do not support that target under these filters. Selected excluded-feature count is zero; the touching-edge count includes ordinary roads outside each loop plus filtered service/slip edges. These are intentionally retained in `excluded` with reasons.

**Round 1 recommendation: A.** It has the highest preferred-main-road share, four mapped signal nodes, two distinct mapped roundabout ways and the fewest multiarm junctions of the first three. Its short 88.81 m `trunk` portion still needs local cycling-access and rideability review. Candidate B offers a San Sebastian Hill variation and more roundabout geometry; C reaches the western Pettah cross streets and avoids `trunk`, but uses 541.69 m of residential roads and has a lower preferred-main-road share. The round-2 recommendation above supersedes this product ranking.

### Canonical corridor data

Run `node studies/colombo-road/ride/build-corridor.mjs` from the repository root, or pass `A` through `F`. Every run checks the existing A/B/C JSON and SVG against regenerated bytes, writes D/E/F candidate JSON and plans, and writes `ride/corridor.json` for the requested candidate (A by default). `route-selections.json` records exact ordered source directed-edge IDs and the single declared service exception. The builder validates closure, source geometry agreement, eligibility, bridge lengths, branch limits and listed turn restrictions before writing.

Each `roads[]` entry is one selected source edge with OSM way ID, graph endpoint IDs, source name/class/direction/lanes, carriageway width and its source, and a 3D centreline sampled at no more than 2 m horizontal spacing. The graph vertices are the source OSM way geometry rounded to the snapshot graph’s 0.0001 m local coordinate precision; intermediate heights are linear interpolation between the two regional-ground node heights. Widths are the snapshot’s mapped or estimated values. Pavement defaults to **1.8 m per side**, a design assumption used because the source contains no surveyed pavement widths.

`traversal[]` is the ordered directed ride around the circuit. `junctions[]` includes multiarm nodes and mapped control/roundabout nodes. Each arm identifies its physical source edge, outward X/Z heading in radians and whether it is included in the corridor; excluded arms are also listed in `excluded[]` with a reason. `radius_m` is approximately 0.75 times the widest incident carriageway width plus 1.5 m. It is a junction-footprint estimate, not a surveyed kerb radius. `boundaries[]` contains left/right carriageway kerb lines and outer pavement lines using the road’s source-way direction. Endpoint flags mark where each line is interrupted by a junction. These lines are geometric guides, not built kerb meshes.

The top level records schema version, SHA-256 of the three immutable input files, OSM snapshot date, axes, metres and Lotus Tower origin coordinates. `stats` records centreline length, junction counts, bounds and excluded-edge count. The runtime query module uses a cached segment bucket index for nearest-road, surface, terrain-height and kerb-distance queries.

`benchmark-corridor.mjs` repeats a fixed, seeded query workload against the selected `corridor.json` so query costs can be remeasured on review hardware.

Alternatives considered: a long out-and-back spur would have met the distance target but not the intended loop; using source way IDs without edge-level selection would pull unrelated portions of long ways into the corridor; inventing a connector between nearby but unjoined roads would break mapped topology. All were rejected.

## Mistakes and corrections

1. The first plotting script assumed every source geometry was a `LineString` and failed with `ValueError: too many values to unpack`. Three source ways are `MultiLineString`. The district background renderer now handles both shapes; selected corridor ways remain `LineString` and are checked against their source graph vertices.
2. The first plot attempt also wrote no image because the Python plotting cache could not use its default directory and the geometry error stopped rendering. Setting `MPLCONFIGDIR=/tmp/mplconfig` and handling `MultiLineString` produced the inspection plot.
3. Initial visual inspection suggested a Lotus/Slave Island loop. Directed graph search showed the applicable strongly connected region did not contain a 2.5–5 km simple cycle under the road filters. Candidate selection moved to Pettah rather than claiming a route from visual proximity alone.
4. The first SVG showed the whole 1.8 km district, leaving the circuit small; its distance label had six decimal places and the text legend rendered poorly. The SVG now crops to the candidate bounds with context margin, uses a scale-aware 500 m bar, two-decimal kilometre label, SVG circle markers and a separate OpenStreetMap attribution line.
5. One ad hoc metrics command had a JavaScript object-literal syntax error. It was corrected and rerun to obtain junction-arm and exclusion counts from the generated files.
6. The first runtime benchmark opened `../../ride/corridor.json` from the viewer directory and failed with `ENOENT`. The correct path is `../ride/corridor.json`. A subsequent benchmark printed microseconds with an incorrect conversion factor; the corrected figure divides elapsed milliseconds by 100 for 100,000 queries and was rerun.
7. The first exact `npm run build` encountered `EPERM`: the package's Vite configuration loader tried to write `.vite-temp` through a `node_modules` symlink into the base checkout, outside this worktree. Running Vite with `--configLoader runner` passed; the viewer build script was updated to use that loader, after which the exact `npm run build` command passed.
8. A source-inspection command tried `require('./studies/colombo-road/roads.geojson')`. Node treated the `.geojson` file as executable code and printed a large syntax error. Subsequent inspection read the file as JSON data instead.
9. During the Vite diagnosis, `studies/colombo-road/viewer/node_modules/.bin/vite build --help` was run from the viewer directory and failed path resolution. Running `./node_modules/.bin/vite build --help` from that directory exposed the `--configLoader runner` option.
10. The repeatable benchmark helper initially had an unused `fileURLToPath` import. It was removed before the helper was run.
11. **Round 1 review:** The first brief's bridge ban and simple directed-cycle requirement pushed all three valid selections into Pettah, away from Lotus Tower and the Beira Lake edge. The 4–10 junction target was also interpreted as every multiarm graph node, whereas it referred to significant intersections experienced by a rider. The search now admits short, low-layer bridge ways, tests connected circuits with bounded two-way branches, and reports both significant and raw multiarm counts. This changes the screening criteria; it does not retroactively invalidate A, B or C.
12. The example “Lotus Road” initially looked like a tower frontage road by name, but its mapped geometry lies far west of the tower origin. Coordinate inspection corrected the landmark association. D. R. Wijewardene Mawatha is closer, about 120 m from the origin, but most closer mapped roads are service ways and remain excluded aside from the single approved connector.
13. A map viewport derived only from the selected road bounds could place Lotus Tower outside the clipped plan for a nearby but non-adjacent route. The new plan bounds include both the road corridor and the tower origin before adding context margin.
14. A preliminary count for the tower-adjacent route variants treated each graph node on mapped roundabout way `308346186` as a separate significant junction, giving 12, 11 and 11. Applying the documented grouped-roundabout definition gives **6 significant junctions for each variant**. The raw multiarm counts remain separate; roundabout curve vertices are not repeated rider decisions.
15. The strict no-service search found no qualifying tower-adjacent circuit. The explicit review decision admitted only source edge `1245423506:0:f`, a 9.697450 m piece of a 262.852746 m service way. The builder now requires its exact ID and reason, flags the selected road for cycling review, and keeps every other service edge excluded. This is a bounded exception to the round-2 rule, not a blanket service-road allowance.
16. The first D/E/F build failed at `1089605503:28:f` with “does not match source way geometry.” Its edge ID retains original-way suffix 28, but the clipped local `LineString` has only 11 vertices; using suffix 28 as the local coordinate index was wrong. Validation now matches the graph edge's rounded endpoint coordinates against a consecutive pair in the clipped source geometry. The original indexed lookup remains a fast first check, and A/B/C bytes remain unchanged.
17. Initial F map rendering clipped the right-edge labels for T. B. Jayah Mawatha and Akbar Brother's Road. The new-plan label placement now anchors long names to the left when their road point falls near the right edge; the regenerated F plan shows the complete names.
18. The first focused route-test run failed one SVG assertion: it expected the exact text `>bridge</text>`, while the plan correctly used `bridge: flat deck assumed` to expose the deck limitation. The assertion was corrected to check the dashed symbol and explicit assumption label; the focused suite then passed 13/13 with no skips.

## Verification

### Round 2 delivery

`node studies/colombo-road/ride/build-corridor.mjs` from the repository root completed: A 2,585.340741 m / 101 segments; B 2,511.372498 m / 117; C 2,624.713926 m / 77; D 2,597.933392 m / 77; E 3,071.256759 m / 88; F 3,937.450657 m / 134. It checked A/B/C JSON and SVG bytes without rewriting them. Their six SHA-256 hashes and the default A `corridor.json` hash match the round-1 baseline. D/E/F output stores the 5 September 2026 water-context SHA-256 and the exact source-connector exception. D/E/F each have 0 m trunk, 59.143569 m of selected short-bridge centreline, 9.697450 m of selected service connector, 6 significant junctions and 0 branch metres. The two mapped bridge ways are 29.576 m and 29.568 m long, below the 80 m source-way limit.

`node --check studies/colombo-road/ride/build-corridor.mjs` passed. `rsvg-convert -o /tmp/colombo-route-D.png docs/ride/maps/D.svg`, and equivalent E/F commands, rendered the plans. Visual inspection confirmed the lake context, tower marker, main road names, highlighted bridge/connector, north arrow, 500 m scale and attribution. F's initially clipped right-edge labels were corrected and the plan was rerendered. From `studies/colombo-road/viewer`, the focused `node --test src/ride/route/route-data.test.js` suite passed **13/13** with no skips. The exact `npm test` passed **127/127**, failed 0 and skipped 0 (548.58 ms). The exact `npm run build` passed with Vite 8.2.2, 1,922 modules transformed, built in 616 ms. These checks validate source contracts and buildability; appearance and route comfort await human review.

The district GLB JSON chunk was read without modifying the asset. Its named `water` node uses one mesh with 1,446 position vertices; the position accessor reports X bounds −1,300 to 500 m and Z bounds −1,213.165 to 450 m. A final independent `npm test` rerun passed **127/127**, failed 0 and skipped 0 (526.17 ms); `npm run build` passed with 1,922 modules transformed (573 ms). `xmllint --noout docs/ride/maps/D.svg docs/ride/maps/E.svg docs/ride/maps/F.svg` passed. The round-1 SHA-256 manifest passed for A/B/C JSON/SVG and default A corridor; `git diff --check` passed, and the index was empty.

### Round 1 baseline

From the repository root, `node studies/colombo-road/ride/build-corridor.mjs` completed and printed A 2,585.340741 m / 101 road segments / 50 junction records; B 2,511.372498 m / 117 / 76; C 2,624.713926 m / 77 / 53. A later `node studies/colombo-road/ride/build-corridor.mjs` rerun produced the same values. The selected paths are continuous closed directed circuits with 0 breaks, 0 listed turn-restriction conflicts and 0 selected bridge/tunnel/non-zero-layer segments. The widest horizontal resampling interval measured from the output was A 1.99747 m, B 1.99961 m, C 1.99868 m.

`node studies/colombo-road/ride/build-corridor.mjs B` completed, and `node -e "const c=require('./studies/colombo-road/ride/corridor.json'); if(c.candidate_id!=='B')process.exit(1); console.log(c.candidate_id,c.stats.total_length_m)"` printed `B 2511.372498`. The default build command was then run again, restoring `corridor.json` to A.

`rsvg-convert -o /tmp/route-A.png docs/ride/maps/A.svg` completed; the rendered plan was inspected for highlighted continuity, controls, north arrow, 500 m scale and attribution. The focused route suite, `node --test src/ride/route/*.test.js` from `studies/colombo-road/viewer`, passed 10/10 tests, including two-build byte determinism, graph structure, source eligibility, boundary sides and hand-picked query points.

From `studies/colombo-road/viewer`, the final `npm test` passed **124/124 tests** with 0 failures in 695.56 ms, and `npm run build` passed with Vite 8.2.2 (1,922 modules transformed; build completed in 633 ms).

From the repository root, `node studies/colombo-road/ride/benchmark-corridor.mjs` passed on Node 24.19.0. It seeded a linear congruential generator with `123456789`, selected 100,000 points from random A centreline samples with independent X/Z offsets within ±8 m, warmed each function once, and timed its 100,000 calls with `process.hrtime.bigint()`. The measured totals were `nearestRoadPoint` 111.82 ms (1.118 µs/query), `surfaceAt` 82.77 ms (0.828 µs/query), `heightAt` 106.79 ms (1.068 µs/query), and `edgeDistance` 105.73 ms (1.057 µs/query). These are local warm-cache measurements for that point distribution, not a general device or worst-case guarantee.

## Limitations and open questions for human review

- Confirm bicycle access and comfort at D/E/F's 9.697450 m service connector, bridge approaches and roundabout. The explicit source-data exception does not establish current signs or safe riding. A/B retain trunk exposure; none of the roads was field checked.
- D/E/F each have six significant mapped junctions within the requested 4–12 target, but still have 25–41 raw multiarm source nodes. Separate carriageways and side roads may change how many rider decisions these represent. A/B/C have 19–37 significant nodes under the same definition.
- Inspect the roundabout entries, signal approaches and four listed turn restrictions against current street signs. Mapped controls can be junction centres or approach nodes; these are not stop-line locations or signal timing.
- Pavement width, kerb offsets and junction radii are provisional. Regional terrain heights do not resolve short road-grade details. No road surface, collisions or gameplay behaviour was changed here.
- A/B/C share much of the Pettah network; D/E/F share the D. R. Wijewardene Mawatha lake-side spine. These six alternatives are not six independent districts. A wider or newer mapped district could yield more distinct circuits.
- Without the exact approved connector exception, the tower-adjacent D. R. Wijewardene Mawatha edges cannot join a 2.5–5 km directed circuit under the remaining filters: each lies in a single-node strongly connected component. The exception is a product data decision and leaves on-site bicycle access for human review.
- The bundled lake outline is older context data. On-site visual access, carriageway comfort, bridge grades and signs remain open to human review for any tower/lake candidate.

## Human review decision — 26 September 2026

The project owner reviewed the A, D, E and F plans and selected **candidate F
(Beira frontage and eastern local streets, 3.94 km)** for the first ride world.
It keeps the D. R. Wijewardene Mawatha lakeside boulevard past Lotus Tower and
adds T. B. Jayah Mawatha and a small block of local streets for turn and
delivery variety. `corridor.json` and the builder default now use F; A–E
remain in `candidates/` for comparison.

D. R. Wijewardene Mawatha is mapped as a dual carriageway, so the lakeside
section is ridden out along one carriageway and back along the other. The
9.7 m service connector, both flat-deck bridge assumptions and bicycle comfort
at the Gamini Hall roundabout still need street-level review.
