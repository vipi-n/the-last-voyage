# PROJECT: THE LAST VOYAGE
**Ultra-Premium 45-Second Giant Galleon Sunset Cinematic — Head-to-Head AI Coding Benchmark Master Production Brief**

---

## Mission
Create a fully working, photorealistic, 45-second cinematic of a **giant** historically inspired 17th-century First-Rate three-masted wooden flagship galleon sailing steadily across a believable open ocean through a pure, darkening sunset. It must look like a high-budget historical feature film shot, not a Three.js demo. Both the giant ship (from behind, up close, and wide) and the dark glossy sunset ocean are **hero elements**: the water must look deep, heavy, liquid, and completely convincing at close range, mid-distance, across the horizon, and where it meets the wooden hull. Deliver the actual running project, not a mockup or description.

## Fair Benchmark Constraints
Give this exact prompt to both AI models. Same hardware, development time, dependencies, tool permissions, and asset policy.
- Do **not** use downloaded ship models, photographs, stock textures, AI-generated visuals, video footage, or prerecorded sound.
- All visuals, textures, normal maps, geometry, shaders, and audio must be generated **100% procedurally through code**.
- Use **Three.js, TypeScript, GLSL, GSAP, Vite, and Web Audio API**. Other small utilities may be used if justified, but no complete ocean/ship scene packages.
- Follow genuine marine, hydrostatic, and aerodynamic physical laws throughout. Record any shortcuts or unmet requirements honestly.

## Art Direction & Visual Target
A **giant**, floating-cathedral First-Rate dark-oak galleon (`~85 m` hull length, `~84 m` mainmast height) with **3 full broadside gun decks** (`46+` blackened-bronze cannons), **4 towering tiers of taut wind-filled heavy linen sails** (including Royal sails), warm weathered spruce masts and yards with iron hoops, gilded sheer molding rails, a **sculpted 3-tier curved Baroque sterncastle** with candlelit diamond-leaded cabin windows, three blazing wrought-bronze admiralty lanterns, warm glowing deck post lanterns, and a flowing weathered burgundy-and-gold royal stern pennant.

The entire 45-second voyage takes place in **pure sunset** (never cold grey daytime), opening in low golden-amber sunset light (`~8.4°` solar elevation) and gradually deepening into rich crimson-amber twilight dusk (`~1.8°` kissing the horizon). Light, exposure, sky brightness, and ocean reflections must fall naturally as dusk gathers so the scene is never over-lit or washed out, letting warm shipboard lanterns and cabin windows glow vividly against dark obsidian-slate ocean swells and smoky-slate-to-ember twilight clouds.

Every paused frame must look like a real 35mm feature film still. **Strictly avoid:** cartoon shapes, toy-like proportions, artificial neon-blue/cyan water glow, boxy flat stern balconies, messy spiderweb rigging, floppy rubber sails, plastic wake strips, volumetric cloud banding, fake bloom, or empty decks.

---

## UI & Presentation — Zero Text, Zero Buttons, Always High Quality, Sound Always On
- Completely pure full-bleed cinema presentation with **zero on-screen text and zero buttons anywhere** — no sound on/off button, no title cards (start or end), no end credits, no HUD overlays, no FPS counters, no menus, no timeline scrubbers, and no quality dropdowns.
- Permanently lock rendering to **High / maximum visual quality** at all times (`1024px` Sobel normal-mapped PBR textures, soft shadows covering the full giant vessel, `4× MSAA` half-float post-processing with strictly thresholded optical bloom and 35mm filmic split-tone grading).
- Keep the viewport completely unobstructed: at most a hairline `2px` bottom progress whisper plus silent keyboard shortcuts (`Space` pause/play, `R` restart, `F` fullscreen) and URL query seeking (e.g. `?t=31.2`) for deterministic QA verification.
- **Audio always ON by default:** initialize and start the Web Audio soundscape immediately on load, with silent first-gesture auto-unlock (`pointerdown`, `click`, `keydown`, `touchstart`) if browser autoplay policy initially suspends `AudioContext`.

---

## Ship Design — Giant First-Rate Flagship & Sculpted Curved Baroque Stern
- **Monumental Lofted Displacement Hull (`~85 m` at `1.85×` flagship scale):** tapering bow, broad tumblehome midsection, high raked sterncastle, keel, tapered oak rudder tucked cleanly under the sternpost, sweeping beakhead with gilded headrails, carved golden lion figurehead, and bowsprit with jackstaff.
- **1024px Procedural PBR + Sobel Tangent-Space Normal Maps:** weathered dark-oak hull planking (staggered seams, caulking gaps, beveled edges, board-to-board variation, treenails, dynamic wave-coupled wet waterline), bleached deck planks, warm weathered spruce spars, woven heavy linen sailcloth (double-stitched vertical panel seams, subtle reinforced corner tabling, horizontal reef bands with hanging knotted reef-point ties, sewn bolt-rope hems, natural weathering), antique bronze, hemp cordage, and glossy reflective diamond-leaded crown glass.
- **Three Full Broadside Gun Decks (`46+` Cannons):** lower, middle, and upper gunport rows following hull sheer with dark recessed port coamings, hinged crimson-ochre open port lids with forged iron strap hinges and twin raising lanyards, gilded upper-battery rosettes, and blackened-bronze cannon barrels with reinforcing rings and dark recessed muzzle bores.
- **Sculpted 3-Tier Curved Baroque Sterncastle (Hero Back View):**
  - Strictly **no** flat rectangular box balconies, stuck-on side boxes, giant round coin medallions, or bright flat rectangular flags.
  - Continuous convex-curved raked transom with authentic inward tumblehome and **3 harmonious curved panoramic tiers** of glowing diamond-leaded cabin windows, framed by slender fluted dark-oak and bronze pilasters and sweeping curved gilded arch-sheer eyebrow cornices wrapping seamlessly around both stern corners into sculptural domed wrap-around quarter galleries.
  - Sculpted carved oak double-ogee Baroque taffrail gable outlined in curved antique gold with inlaid heraldic shield & scroll volutes, subtle dark-oak lower stern-chaser cannon ports, **3 slender wrought-bronze hexagonal admiralty lanterns** on rigidly bolted S-curved swan-neck iron brackets (only the gimbaled lantern cages sway subtly), and a flowing tapered weathered burgundy-and-gold swallowtail stern pennant on a raked ensign staff.
- **Lived-In Detailed Decks:** multi-level cambered planked decks, turned-baluster railings, companionway stairs, slatted cargo hatches, stowed wooden longboat on skids with thwarts & oars, capstan with bars, spoked helm wheel & brass compass binnacle, forecastle belfry with bronze ship's bell, weather-deck cannons on wheeled carriages with stacked cast-iron cannonball pyramids in wooden shot garlands, warm glowing brass deck post lanterns, elm bilge pumps, mast fife rails with turned wooden belaying pins, stowed bower anchors & iron chains, coiled hemp ropes, cargo crates, and oak casks with forged iron hoops.
- **Clean Rigging & 4-Tier Taut Sails:** three towering tapered spruce masts with iron hoops, fighting tops, crosstrees, gilded masthead finials, yardarm pulley blocks, and slim, uncluttered natural dark-hemp standing/running rigging (`4–5` main shrouds per mast, clean ratlines, stays, lifts). Carry **4 towering sail tiers** (courses, topsails, topgallants, and Royal sails on fore/main, plus mizzen topgallant & angled lateen + 3 triangular staysails). Sails must appear taut and heavily pressurized by wind with subtle gust breathing, gentle trailing-edge luffing, radial clew tension creases, and restrained sunset translucency (no floppy rubber drifting or blown-out bright white sails).

---

## Ocean — Top Priority: Natural Dark Glossy Sunset Water
The ocean must receive as much engineering and look-dev polish as the giant ship. A great ship on fake or neon-blue water is a failed result.

### Geometry & Wave Motion
- Expansive camera-following radial-LOD ocean surface extending seamlessly to the horizon with zero visible edges, LOD ring seams, or repeating square tiles.
- Combine **8 non-harmonic directional Gerstner swells** plus one **localized 3D short-crested Rogue Swell** (`~92 m` wavelength, finite lateral crest width with transverse Gaussian falloff — never an infinite straight wave bar) aligned to strike the giant flagship bow around `t = 31.2s`.
- Enforce the exact deep-water gravity-wave dispersion relation $c = \sqrt{g \lambda / (2\pi)}$ on every wave component so CPU height/normal sampling and GPU vertex displacement match identically.
- Layer **6-octave wind-aligned anisotropic analytical C2 quintic noise slopes** for razor-crisp close-range wet capillary facets that fade smoothly by distance and grazing angle — strictly forbid periodic cosine hatching, ridged contour-line worms, or `NaN` bloom squares.

### Water Shading, Color & Light
- Deep, heavy, **ink-dark obsidian-slate / charcoal-navy** seawater troughs and muted dark olive-slate swells (**strictly forbid** artificial neon-blue or self-luminous cyan glowing wave humps in shadow).
- Accurate Schlick Fresnel reflectivity (`F0 = 0.02`), rich smoky-slate-to-ember sunset sky & cloud reflections across every crisp capillary facet, 3-lobe GGX molten-copper sun glitter road, warm grazing sunset sheen on wave slopes, and shimmering golden stern-lantern reflections astern.
- Physically gated thin-crest subsurface translucency: subtle natural olive-emerald to warm-amber light visible **only** where low sunset sunlight physically transmits through thin backlit wave crests (zero constant glow base in shadow).
- Strictly guard all shader math against `NaN`/`Inf` and sanitize HDR buffers before optical bloom.

### Foam, Wake, Spray & Hull Contact
- Organic broken cellular seafoam lace with 3D frothy relief shading tinted naturally to warm creamy-amber in sunset light and smoky dark slate in shadow, plus delicate wind-aligned Langmuir streaks on open swells.
- **Hull Contact & Stern Wake:** dynamic wet darkened oak waterline tied directly to real instantaneous bow/stern wave heights, natural shader-driven bow foam collar & dark hull contact shadow, and a wide turbulent 16-point stern wake originating exactly at the scaled sternpost along the vessel's true integrated trajectory with downwind surface drift (zero plastic 3D bow-sheet strips).
- **Ballistic Bow Spray:** emit shattered-water droplets strictly from real bow-wave impacts (peaking during the `30–34s` Rogue Swell slam), governed by the exact analytic linear-drag projectile ODE inheriting vessel forward momentum, stripping ship scale from rotation so velocities stay true m/s, with stronger drag on fine mist than heavy droplets, downwind advection, forward-Mie sunset sparkle, and gravity $g = 9.81\text{ m/s}^2$.

---

## Strict Marine & Aerodynamic Physics
- **12-Station Beam-Weighted Archimedes Buoyancy & Rigid-Body ODE** (`120 Hz` pre-integrated across `[-38s, 47s]`):
  - Sample 12 port/starboard hull stations weighted by exact local waterline half-beam for true waterplane area integration, computing zero-bias pitching moments about the true Center of Floatation and $B^3$-weighted transverse metacentric roll stability.
  - Include linear radiation damping + quadratic viscous bilge-keel damping, quadratic aerodynamic wind heeling torque ($\propto v_{\text{wind}}^2 \cos^2 \phi$), wave-slope gravity headway surge, and gentle leeward leeway drift.
- **True Apparent Wind Vector** ($\vec{v}_{\text{app}} = \vec{v}_{\text{true wind}} - \vec{v}_{\text{ship}}$): dynamically align all masthead pennants and the stern royal pennant to the exact physical apparent wind experienced aboard the moving vessel.
- Rigidly bolted lantern iron brackets with subtle damped gimbal pendulum sway on the lantern cages only.

---

## Pure Sunset Sky, Volumetric Clouds & Falling Dusk Lighting
- **Pure sunset from `t = 0s` to `t = 45s`** (zero cold grey daytime): solar elevation descends continuously from `~8.4°` down to `~1.8°` kissing the ocean horizon ahead-port of the giant flagship.
- Naturalistic photographic sunset twilight palette (avoid overly saturated neon purple/pink): smoky charcoal-indigo zenith, muted terracotta/sienna mid-sky, and burning burnt-amber to molten copper-crimson horizon focused around the low solar orb.
- Earth-curved planetary-shell volumetric sunset clouds with `14`-step interleaved-gradient jittered raymarching (zero horizontal pancake step-banding), dual-lobe Henyey-Greenstein scattering, Beer-Powder self-shadowing, glowing copper cloud undersides, and high-altitude dusk cirrus.
- **Realistic Falling Dusk Lighting:** smoothly lower camera exposure (`0.86 → 0.69`), directional sun intensity (`2.35 → 1.20`), hemisphere skylight, rim fill, and 4-stage sunset PMREM IBL intensity as the sun sinks, while flickering warm stern admiralty & deck lantern `PointLight`s brighten naturally against the darkening sea.

---

## Camera — 45-Second Full-Vessel, Back-View & Intimate Nearby Cinematic Tour
Combine imposing low-angle wide giant-scale vistas with intimate nearby cinematic passes (explicitly showing the back of the boat, close-up hull/prow/deck details, and full-ship silhouettes — never abruptly shooting straight up from midship or clipping geometry/waves):

- **`0.0–10.0s` — Stern Close-Up Reveal (Hero Back View):** Open on a grand rear-quarter sunset vista establishing the giant flagship and sinking sun, then glide right up close behind the sculpted 3-tier curved Baroque stern to showcase the glowing diamond-leaded cabin windows, gilded arch cornices, oak planking, and admiralty lanterns before rounding the starboard-stern quarter.
- **`10.0–20.8s` — Nearby Low Waterline Broadside & Prow Flyby:** Skim low right beside the towering dark-oak hull (`~13 m` off the flank) past all 3 stacked gun decks, cannons, hinged crimson lids, gilded rail, bow anchor & iron chains, foaming cutwater, and carved bow slicing through dark sunset swells.
- **`20.8–28.0s` — Nearby Elevated Decks & Towering Sails:** Rise close along the bow-quarter overlooking the glowing lantern-lit planked decks, stowed longboat, forecastle belfry, capstan, and 4-tier backlit woven linen sails.
- **`28.0–36.0s` — Heroic Rogue Swell Impact:** Pull out to a commanding low bow-quarter frame as the `92 m` localized 3D Rogue Swell slams the giant prow (`~31.2s`) in sparkling ballistic sunset spray.
- **`36.0–45.0s` — Grand Rear-Quarter Sunset Horizon Finale:** Sweep smoothly back out behind the giant sterncastle into deep crimson-amber dusk, ending on an unforgettable wide back-view silhouette sailing straight toward the horizon with zero text and zero buttons on screen.

**Camera rules:** smooth GSAP spline choreography, slow stately pacing, wave-height safety clearance, zero clipping with hull/yards/sails/waves. Verification checkpoints at **`5.0s, 13.5s, 19.5s, 24.5s, 31.2s, and 44.2s`**.

---

## Sound — Always-On Procedural Maritime Soundscape (No External Audio)
Use Web Audio API to synthesize a rich 45-second synchronized maritime soundscape (**always ON, no UI toggle button**): wide wave-modulated stereo ocean rumble, layered maritime wind, delicate high-Q shroud/rigging wind-whistle harmonics, bow cutwater & wake surf hiss, heavy canvas sail breath, multi-modal oak timber groans driven by real roll/pitch strain, a two-stage Rogue Swell hull thump + cascading deck spray shower (`~31s`), and a single soft distant cast-bronze ship's bell toll ringing gently during the serene dusk pullback (`~38.5s`). No music, narration, or prerecorded audio.

---

## Implementation Architecture
Use modular TypeScript source files:
- `src/main.ts`
- `src/core/SceneState.ts`, `QualityPresets.ts`, `SeededRandom.ts`
- `src/utils/ProceduralTextures.ts`
- `src/ship/HullMath.ts`, `Hull.ts`, `Deck.ts`, `Rigging.ts`, `Sails.ts`, `ShipDynamics.ts`
- `src/ocean/Waves.ts`, `OceanMaterial.ts`, `Foam.ts`, `Wake.ts`
- `src/atmosphere/Sky.ts`
- `src/animation/Timeline.ts`
- `src/audio/ProceduralAudio.ts`
- `src/ui/Controls.ts`
- `src/shaders/*.glsl`

Use seeded procedural randomness, a single deterministic timeline clock, geometry instancing, shared buffers, and zero per-frame mesh allocations.

## Performance & Rendering
Target `1920×1080` at `45–60 FPS` on a capable desktop GPU with High visual quality permanently locked, sensible DPR capping, `4× MSAA` half-float render targets, `2048px` soft shadows covering the full giant vessel, and efficient single-pass GLSL shaders. Handle resize and WebGL context loss gracefully. Prevent z-fighting, flipped normals, transparent sorting glitches, `NaN` bloom squares, cloud step-banding, and shader errors.

## Testing & Visual Quality Assurance
Run `npm install`, `npm run dev`, and `npm run build` with zero TypeScript or bundler errors. Inspect the live 45-second cinematic in a real browser. Capture full-resolution `1920×1080` screenshots at **`5.0s, 13.5s, 19.5s, 24.5s, 31.2s, and 44.2s`**, plus a live-UI final frame confirming zero text and zero buttons, and verify `0` console/page errors. Critically inspect every frame for:
- Sculpted, curved, realistic 3-tier Baroque stern (zero boxy ledges or awkward silhouettes)
- Truly giant First-Rate flagship scale (3 gun decks, 4 sail tiers, imposing low-angle & nearby close-up framing)
- Pure sunset from start to finish with naturally darkening dusk exposure and glowing warm lanterns
- Ink-dark glossy sunset ocean water with crisp capillary facets (zero artificial neon-blue/cyan wave glow)
- Smooth velvety volumetric clouds with zero horizontal step-banding
- Rigorous marine/aerodynamic physics (deep-water dispersion, 12-station Archimedes buoyancy, apparent wind, aligned stern wake, analytic ballistic spray)

Do not stop after the first pass — inspect every capture at full resolution and iterate until every shot feels film-grade.

---

## Acceptance Checklist
- [ ] Complete 45-second slow, stately playable cinematic with zero broken shots
- [ ] Completely pure UI: zero text, zero buttons (sound button removed), permanently High quality
- [ ] Always-on procedural 45s Web Audio soundscape with silent autoplay unlock
- [ ] Giant First-Rate flagship (`~85 m`, 3 gun decks, 4 sail tiers) with Sobel normal-mapped PBR materials
- [ ] Sculpted 3-tier curved Baroque stern, wrap-around domed quarter galleries, gilded gable, and gimbaled lanterns
- [ ] Taut, wind-pressurized linen sails (no floppy drifting) + apparent-wind pennants & stern banner
- [ ] Natural ink-dark glossy sunset ocean water (zero artificial neon-blue glow) + 6-octave capillary facets
- [ ] Exact deep-water wave dispersion, `92 m` 3D localized Rogue Swell, sternpost-aligned wake, and analytic ballistic spray
- [ ] 12-station beam-weighted Archimedes buoyancy ODE with metacentric roll, wind heel, surge, and leeway
- [ ] Pure sunset from `0–45s` with physically falling dusk exposure, jittered volumetric clouds, and glowing lanterns
- [ ] Mix of heroic back views, intimate nearby hull/prow/deck close-ups, and grand wide sunset vistas
- [ ] Clean production build (`npm run build`) with `0` console/page errors and smooth desktop FPS
- [ ] Verified `1920×1080` screenshots at `5.0s, 13.5s, 19.5s, 24.5s, 31.2s, and 44.2s`

## Benchmark Scoring (100 Points)
| Category | Points |
| --- | ---: |
| Ocean realism (dark glossy optics, capillary ripples, sunset reflections, foam, wake, ballistic spray) | 30 |
| Giant flagship craftsmanship (sculpted curved stern, 3 gun decks, 4 sail tiers, normal maps, clean rigging) | 25 |
| Physics fidelity (deep-water dispersion, 12-station buoyancy ODE, apparent wind, ballistic spray) | 15 |
| Pure sunset dusk lighting, band-free volumetric clouds, and nearby + wide 45s camera tour | 15 |
| Always-on procedural audio synchronization and atmosphere | 5 |
| Technical reliability, zero-text/zero-button presentation, performance, and completeness | 10 |

Record elapsed build time, number of iterations, errors, FPS, and quota usage separately.

## Deliverables
Provide a complete runnable Vite/TypeScript/Three.js project, modular source, shader files, `package.json`, `README`, setup/build instructions, known limitations, and visual QA evidence. The app must run and build cleanly with:

```bash
npm install
npm run dev
npm run build
```

Do not provide only a screenshot, plan, pseudo-code, or static composition. Build, visually verify, and polish the finished animation.

## Final Creative Standard
The ocean must look deep, dark, heavy, glossy, and naturally illuminated by the sinking sunset sun — never artificial neon blue. The ship must feel ancient, colossal, handcrafted, and architectural from behind, up close, and afar. Every second of the 45-second voyage should feel calm, physically authentic, and 35mm film-grade, ending on an unforgettable glowing dusk silhouette with zero text or buttons to distract from the frame.
