# R4 — Ridable Beira Lake corridor

## Goal and scope

Build a playable `ride.html` review page for the selected F corridor: 3,937.450657 m of mapped centreline around Beira Lake, D. R. Wijewardene Mawatha, T. B. Jayah Mawatha and local streets. Include ground, lake, roads, pavements, markings, bridge parapets, collision surfaces, the preserved Lotus Tower landmark and the approved courier and bicycle. Buildings, vegetation dressing, traffic and delivery jobs remain outside this package.

Status: implementation and verification in progress; appearance and handling await human review.

## Approach

- Generate deterministic material batches from the corridor, with metre-based UVs and explicit surface and collision metadata shared by rendering and movement.
- Convert the context mesh's `[east, north, elevation]` coordinates to the corridor's `[east, elevation, south]` axes. Both datasets use the Lotus Tower origin.
- Keep the existing environment runtime unchanged. A small local actor binding will reuse the existing clips, contact solver, movement state and timing without extracting code from the approved page.
- Use the supplied flat approach heights for the two mapped bridge ways. The source represents these as three selected segments; segment count is not bridge count.
- Preserve the existing landmark at metre scale, grounded at the origin. Its manifest reports a 356.3 m model height; no new landmark asset is needed.

## Mistakes and corrections

Implementation findings and corrections will be recorded here as verification proceeds.

## Verification

Before implementation, `npm test` from `studies/colombo-road/viewer` passed 151 tests, with 0 failures and 0 skipped (557.55 ms). This is a baseline, not verification of R4.

The existing 215 tracked model and image assets were hashed before implementation for a final unchanged-content comparison.

## Limitations and open questions for human review

- Widths, 0.12 m kerbs, junction layout, road markings and collision behaviour are prototype assumptions, not surveyed street details.
- The road snapshot is dated 14 September 2026; terrain, parks and lake context are dated 5 September 2026. Regional elevation cannot establish road deck clearance or short grades.
- The 9.697450 m service connector and the two flat bridge assumptions retain their R1 review requirements. Data inclusion does not establish bicycle access, comfort or lawful travel.
- Human appearance and handling review remains pending, including roundabout approaches and the gap between the two carriageways.
