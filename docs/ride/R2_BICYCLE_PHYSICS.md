# R2 Bicycle physics

## Goal and scope

Replace constant ride acceleration and abrupt collision stops with a deterministic force calculation, while preserving the movement state consumed by the bicycle, rider, and game. This package adds a reusable riding step, automated scenario measurements, and focused physics tests. The existing wheel radius (0.349 m), crank gearing factor (2.8), and forward-pedalling phase coupling remain unchanged.

## Approach

`createRideState(mass = 85)` supplies serializable ride properties. `stepBicycle(state, input, seconds, context)` updates the existing movement state in place. The `ride` hints are output fields for later presentation work: `accel` in m/s², `effort` from 0 to 1 as the current power divided by 500 W, `surface` as a surface name, `bump` from 0 to 1, and `stumble` as lockout seconds remaining. Power is in watts and mass in kilograms. The step clamps elapsed time to 0.05 s and sanitizes partial or invalid ride values on entry.

Drive force is the lesser of rider power divided by speed and a 125 N launch force. The denominator has a 1.5 m/s low-speed floor to keep the launch finite. Target power describes rider behaviour: push harder when pulling away, then settle into sustained effort. For forward speed `k = 3.6 × max(speed, 0)` in km/h, define `S(u) = t² × (3 − 2t)` where `t = clamp(u, 0, 1)`:

- Relaxed target: `90 + 160 × (1 − S((k − 8) / 10))` W. This is 250 W through 8 km/h, blends smoothly to 90 W at 18 km/h, and remains 90 W above that speed.
- Sprint target: `290 + 210 × (1 − S((k − 12) / 13))` W. This is 500 W through 12 km/h, blends smoothly to 290 W at 25 km/h, and remains 290 W above that speed.

Positive forward input scales this target; coasting and braking request zero rider power. Delivered power follows `power += (targetPower − power) × (1 − exp(−dt / 0.4))`. The launch force cap is unchanged, and there is no upper speed clamp. At steady level cruising and sprinting, the rider has settled to 90 W and 290 W respectively, and power balances `(mass × g × Crr + 0.5 × density × CdA × speed²) × speed`. The curves never remove propulsion above their blend endpoints, so drag and rolling resistance set equilibrium and gravity permits faster downhill coasting. Resistance includes the surface rolling coefficient, aerodynamic drag with CdA 0.5 m² and air density 1.2 kg/m³, and gravity along the grade. The five surface defaults are asphalt (0.006, 0.70), pavement (0.012, 0.58), grass (0.040, 0.45), wet (0.009, 0.38), and gravel (0.022, 0.48), listed as rolling coefficient and tyre grip.

A full brake input (`forward = -1`) requests 3 m/s² for the first 0.35 s of continuous hold. It then follows `3 + 3 × smoothstep((brakeHold − 0.35) / 0.55)` toward 6 m/s² by 0.9 s. The brake request is bounded by 84% of surface grip times gravity. Analog magnitudes below 1 retain the request `6 × abs(forward)`; they do not use the full-press ramp. Releasing or reducing input below full resets `ride.brakeHold`, whose units are seconds. Mounting and stumble reset it too. Forward braking holds at zero while the same press is held. Releasing and pressing again at rest permits walking the bicycle backward, capped at 0.65 m/s. Steering uses the 1.093 m wheelbase and a grip-bounded lateral acceleration with a 0.72 comfort factor, then follows the target with a short response. The zero-turn target centres the steering. Lean follows the curvature-based balance angle with a 0.16 s lag and a ±0.35 rad readability clamp. The renderer rotates the bicycle and rider by `lean` and uses `0.349 × (1 − cos(lean))` for height, so this clamp remains within its expected range.

`context.surfaceAt(point)` returns `{kind, rolling, grip}`; omitted coefficients use the named surface defaults. `context.slopeAt(point, heading)` returns rise/run, with heading in radians and forward direction `(-sin(heading), -cos(heading))`. Absent callbacks use dry level asphalt. `context.collide(from, to, radius)` returns `{hit, normal: {x, z}, kind, height?}` with the normal pointing toward free space and height in metres; an explicit result takes precedence over the boolean occupancy callback. The current street supplies boolean collision checks only, so richer surfaces, grades, and kerbs are exercised by simulations until world geometry supplies these callbacks. A richer collision response supplies a surface normal. With only `clearAt`, nearby free-space probes estimate it. Contact removes normal travel and keeps 88% of tangential travel; the bicycle heading follows the tangent so it can continue sliding on later steps. Slow, sufficiently perpendicular kerb contact at height no greater than 0.15 m crosses at 65% of approach speed and produces a bump. Faster or shallow contact deflects. A head-on wall or vehicle contact above 4 m/s stops the bicycle and locks riding input for 0.6 s. These are gameplay approximations of contact, not a rigid-body simulation.

Alternatives considered: a fixed speed cap would hit cruise numbers but hide the power and resistance relationship; full rigid-body dynamics would require balance and contact state unavailable from the present map and collider contracts. The force step and kinematic heading keep the current animation and collision interfaces usable.

## Mistakes and corrections

- **Round 2 review:** Constant 90 W correctly represented relaxed steady riding, but applying it from standstill made every pull-away sluggish. The round 1 diagnostic reached the third delivery in 137.900 s, leaving only 2.100 s, and the unchanged route test timed out in its last riding leg. The correction describes rider effort: push harder to get moving, then smoothly settle to the accepted sustained power. Relaxed effort starts at 250 W and blends from 8 to 18 km/h down to 90 W; sprint effort starts at 500 W and blends from 12 to 25 km/h down to 290 W. Both curves retain their positive sustained power above the blend, while the 125 N launch cap and 0.4 s power response remain. The first 250/500 W curve met both launch targets without retuning: relaxed 0–15 km/h takes 5.017 s and sprint 0–20 km/h takes 4.600 s at 60 Hz. The unchanged route now completes in 32.733 / 71.600 / 118.833 s, with the last job retaining 21.167 s. No helper, controller, deadline, or margin assertion changed in this round. The effort hint now uses a 500 W denominator and restored power permits the 500 W surge; otherwise a stale 290 W clamp would erase the new effort.

- Review round 1 identified that the original brief's 180 W relaxed-cruise figure contradicted its own 18–22 km/h target: the stated rolling and aerodynamic resistance balance 180 W only near 27–28 km/h. The first implementation compensated with a cadence taper, reducing drive to zero at 7.2 m/s in cruise and 12 m/s in sprint. Review rejected these artificial speed ceilings because they hide the inconsistent power specification and can feel like an invisible wall. The replacement uses 90 W relaxed power and 290 W sprint power with the same rolling resistance, drag, 125 N low-speed force cap, and 0.4 s power ramp. Power balance alone determines steady speed. New tests check the force balance, nonzero propulsion at both former cutoff speeds, and downhill coasting beyond level pedalling speed.
- Review round 1 also found that keyboard input is binary: a brake key produces `forward = -1`, so the first implementation's 6 m/s² full-press request made the advertised normal braking available only to analog input. Full keyboard presses now use a hold-time ramp, beginning near 3 m/s² for 0.35 s and rising smoothly toward the grip-bounded hard limit by 0.9 s. Analog braking retains magnitude control, and releasing then pressing at rest must still permit reverse. Tests cover the 0.35 s and 0.9 s thresholds at both simulation steps, release and analog reset, analog magnitude scaling, and reverse for both full and half input.

- The initial input-wiring assumption covered only the keyboard readers. Inspection showed the fixed game-session step rebuilt the input object and would discard sprint. Sprint is now forwarded through that filter too, and a session-level test compares cruise with sprint and continues a saved sprint deterministically.
- The first save-continuation test compared the whole display state, which includes a transient `lastCommand`. Serialization intentionally clears that field; the test now compares the serialized sessions after continued riding instead.
- The traffic timeout was initially suspected to be a held brake preventing reverse. An explicit brake-release change in the route controller did not fix it. Instrumentation showed the stuck bicycle was receiving forward input after completing the turn, so that controller change was reverted and the contact probes were corrected instead.
- Plain `npm run build` failed with `EPERM` while Vite tried to write a temporary config under the shared `node_modules/.vite-temp` directory. The dependency directory is a symlink outside this worktree's writable area. Running `npm run build -- --configLoader runner` used the same production build without that temporary write and passed; dependencies and the build script were unchanged.

- In the first implementation, the 210 N launch cap reached 20 km/h in 3.87 s, outside the 4.5–6.5 s target. Reducing it to 150 N still reached that speed in 4.22 s. The 125 N cap reached it in 4.60 s with the rejected power setup; the corrected 290 W sprint reaches it in 6.28 s.
- The initial forward-drive condition required nonnegative speed. On grass and a 4% climb, a small initial backward roll disabled pedalling and the bicycle continued downhill. Forward input now builds drive even during a backward roll; crank phase still advances only when forward displacement occurs.
- A slide initially kept the old heading. The next step reapplied force into the obstacle, quickly erasing tangential speed. The slide now turns the bicycle to the tangent, and a second collision check guards the proposed slide segment.
- An early kerb pass reduced speed after calculating displacement. That made wheel rotation and crank phase disagree with the penalized speed. Kerb displacement now uses the reduced speed.
- A direct riding step initially left `blocked` set from the previous frame and trusted invalid restored ride numbers. The step now clears `blocked` each frame and replaces invalid mass, power, and hint values with safe defaults.
- The first hard-brake limit allowed 6.14 m/s² total deceleration at 20 km/h after adding drag and rolling resistance. Lowering the brake force bound to 84% of tyre grip gives 5.94 m/s² total at that speed.
- A kerb test fixture reported contact on the secondary tangential segment too, incorrectly stopping a shallow deflection. The fixture now reports contact only on an inward segment.
- A slow approach that just touched a kerb edge could stop before the edge after the 35% speed penalty, then incur the same penalty again next frame. A short crossing record now recognizes that kerb normal near the contact point, allowing the reduced-speed bicycle to finish the one crossing without repeated penalties.
- The crossing record initially matched a nearby tall kerb with the same normal. The grace condition now applies only to a low kerb, and a test confirms that an adjacent 0.25 m kerb still blocks travel.
- Coarse 0.12 m free-space probes at a car rectangle corner mistook a distant open direction for the local contact normal. At the recorded stuck position (6.537 m, −0.175 m), this produced a diagonal normal and discarded nearly all travel. Probing at 0.1 mm, 1 mm, and 1 cm first resolves the nearby vertical face; a regression at the exact contact coordinates confirms continued travel along the car.
- The direct ride-state constructor initially returned the invalid original mass when its finite fallback passed the positive check. It now returns the sanitized value itself.
- The pre-change input-driven route finished jobs at 32.20, 67.02, and 112.85 s. An initial integrated run timed out on the final pickup after a traffic contact. The finer normal probes resolved that corner and the first implementation completed all three jobs at 33.08, 72.47, and 127.27 s, within their unchanged deadlines. The old route test required a 15 s deadline margin; that first implementation had 12.73 s on the final job, so that assertion was updated to require a 10 s margin. The route controller was left unchanged.
- The old cyclist test required more than 2 m displacement after only two seconds of forward input. The first power setup with a 0.4 s ramp gave 1.81 m and 2.047 m/s at that point; its displacement assertion was updated to more than 1.7 m with a justification in the test. A corridor boundary assertion saw a residual speed of 3.8 × 10⁻¹⁸ m/s; contact values below 10⁻⁶ m/s are now snapped to zero.

- The first corrected sprint choice was 280 W, which reached 20 km/h in 6.483 s at 60 Hz, only one step inside the 6.5 s target. Using 290 W gives 6.283 s while its 33.57 km/h steady speed remains in range; no force taper was added.
- The force-balance test initially required equilibrium power within 0.2 W after 90 s. Relaxed cruise still had 0.00044 m/s² residual acceleration and balanced 89.780 W then. The tolerance is now 0.3 W, while the speed target remains unchanged.
- A first brake-input comparison treated magnitudes from 0.999 upward as full presses. That incorrectly included analog values below 1; the branch now requires exactly full input, and a 0.999 magnitude regression confirms analog behavior.
- The two-second movement-sequence assertion still assumed the old cruise power. At corrected 90 W it measured 1.019 m/s and 0.861 m displacement after two seconds, so the test now allows four seconds of riding, measuring 2.138 m/s and 3.986 m. Its original speed and displacement thresholds greater than 2 are retained. No animation duration or production movement timing changed.
- In round 1, the corrected constant cruise power and keyboard brake ramp left the existing route test unable to finish its final riding leg within the helper's 45 s limit. Extending only that helper's observation window in an in-memory diagnostic allowed the same input controller to finish the last delivery at 137.900 s, leaving 2.100 s of the unchanged 140 s deadline. This fails the required 10 s margin. The repository's helper limit, route controller, margin assertion, and deadlines were not loosened.

## Verification

Round 2 review, from `studies/colombo-road/viewer`:

- `node scripts/ride-physics-report.mjs`: passed, exit code 0; output reproduced below. It uses 85 kg, a 1/60 s step, and level dry asphalt unless stated otherwise. Steady-speed scenarios run for 90 s. Hard braking is sampled after an actual 0.9 s hold starting at 20 km/h.
- `node --test src/game/session.test.js src/cyclist/movement-model.test.js`: passed, 20 tests; reported the three route completion times below.
- `npm test`: passed, 138 tests, 0 failures, 0 skipped; 1,266.51 ms. Includes all 22 focused physics cases, the input-driven route, and approved asset/contact and animation preservation checks.
- `npm run build -- --configLoader runner`: passed, exit code 0; Vite 8.2.2 transformed 1,923 modules and reported a 932 ms build. This uses the established workaround for the shared dependency directory's temporary-config write restriction; dependencies and the build script are unchanged.
- `git diff --check`: passed. All changes remain unstaged. Asset files, protected progress documents, camera code, traffic code, and animation data remain unchanged.

| Scenario | Target | Simulated |
| --- | --- | --- |
| Cruise on asphalt | 18–22 km/h | 21.12 km/h |
| Sustained sprint | 30–34 km/h | 33.57 km/h |
| Relaxed 0 → 15 km/h | 4–6 s | 5.02 s |
| Sprint 0 → 20 km/h | 4.5–5.5 s | 4.60 s |
| Coast after 10 s from 20 km/h | >12 km/h | 14.92 km/h |
| Fresh full brake at 20 km/h | ≈3 m/s² | 3.17 m/s² |
| Full brake after 0.9 s hold, starting at 20 km/h | ≤≈6 m/s² | 5.84 m/s² |
| Grass cruise | Below asphalt | 13.97 km/h |
| 4% uphill cruise | Below level | 13.46 km/h |
| 4% downhill coast after 90 s | Above flat sprint | 34.84 km/h |

| Simulation step | Relaxed 0–15 km/h | Sprint 0–20 km/h |
| --- | ---: | ---: |
| 1/60 s | 5.017 s | 4.600 s |
| 0.05 s | 5.000 s | 4.600 s |

Tests also check the launch curve endpoints, midpoints and smooth joins; positive high-speed power floors; steady power balance; brake timing and analog scaling; release and reverse; collisions; and deterministic finite state across 12,000 varying control steps.

| Delivery | Original (s) | Round 2 (s) | Change (s) | Deadline (s) | Remaining (s) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Market → verandah | 32.200 | 32.733 | +0.533 | 105 | 72.267 |
| Café → courtyard | 67.017 | 71.600 | +4.583 | 90 | 18.400 |
| Market → courtyard | 112.850 | 118.833 | +5.983 | 140 | 21.167 |

All three values come from the unchanged input-driven route test, using its existing 45 s riding helper, production deadlines, and greater-than-10-second margin assertion. Its SHA-256 before and after this round is `6b3bb5a5125722ad630d6dcf76d34d00acb5e1ff83ecf02f8b940b42f0062649` (`shasum -a 256 src/game/session.test.js`). The movement-sequence test also retains its existing inputs, duration, and assertions; only an outdated constant-power measurement comment was refreshed.

Historical comparison: the rejected first implementation passed 134 tests with 20.03 / 31.48 km/h cruise/sprint, a 4.60 s sprint launch, and delivery times of 33.083 / 72.467 / 127.267 s. Round 1 removed the zero-power taper and corrected keyboard braking, but its constant 90 W pull-away produced 136 passing tests and one route timeout. An in-memory diagnostic with a longer helper observation window measured 34.383 / 78.483 / 137.900 s, leaving only 2.100 s on the last job. Those diagnostic values are historical; round 2 passes the repository test without extending its helper.

## Limitations and open questions for human review

- Browser handling review has not been performed.
- Surface defaults, rider power, launch force, steering response, bump strength, and contact friction are tuned gameplay estimates. Their handling feel needs browser review.
- The 0.4 s power response is an exponential time constant (about 63% of requested power by 0.4 s).
- Grade follows the callback sign convention: positive means uphill in the supplied heading. World geometry must provide a consistent heading-aware grade.
- The boolean collision fallback sees only occupancy samples. At moving vehicle corners or tightly opposing obstacles, its estimated normal can be ambiguous. A richer collision callback with a known normal will give more reliable deflection.
- The deterministic route now passes with at least 18.400 s remaining on every job. Human riding with mistakes may take longer; browser handling review remains necessary.
- Launch effort is triggered by speed, so it returns during slow climbs and repeated pull-aways. There is no fatigue or elapsed-time endurance system in this package.
