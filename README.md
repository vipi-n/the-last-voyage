# The Last Voyage

A **100% procedural, zero-external-asset 45-second real-time 3D cinematic** of a giant 17th-century three-masted wooden flagship galleon sailing across a dark open ocean into a deepening sunset. Built entirely in code with **Three.js, TypeScript, GLSL, GSAP, Vite, and the Web Audio API** — no downloaded 3D models, stock textures, photographs, or prerecorded audio.

![The Last Voyage — 17th-century three-masted wooden galleon sailing into a molten crimson sunset](media/06-sunset-horizon.png)

*All screenshots below are live 1920×1080 WebGL captures straight from the running Three.js build.*

---

## Screenshots

| Baroque Sterncastle Close-Up (`5.0s`) | Low Waterline Broadside Flyby (`13.5s`) |
|---|---|
| ![Baroque Sterncastle Close-Up](media/01-stern-closeup.png) | ![Low Waterline Broadside Flyby](media/02-broadside-waterline.png) |

| Prow & Backlit Linen Sails (`19.5s`) | Elevated Decks & Rigging Pass (`24.5s`) |
|---|---|
| ![Prow & Backlit Linen Sails](media/03-prow-sails.png) | ![Elevated Decks & Rigging Pass](media/04-decks-sails.png) |

| Rogue Swell Impact (`31.2s`) | Sunset Horizon Finale (`44.2s`) |
|---|---|
| ![Rogue Swell Impact](media/05-rogue-swell.png) | ![Sunset Horizon Finale](media/06-sunset-horizon.png) |

---

## Highlights

- **Monumental First-Rate Galleon (`~85 m` hull, `~84 m` mainmast):** Procedurally lofted dark-oak tumblehome hull with 3 full broadside gun decks, blackened-bronze cannons, carved golden lion figurehead, stowed anchors and longboat, forecastle belfry, capstan, helm wheel, and a sculpted 3-tier curved Baroque sterncastle with glowing diamond-leaded cabin windows and gimbaled wrought-bronze admiralty lanterns.
- **100% Procedural PBR Textures & Normal Maps:** Seeded 1024px canvas albedo, roughness, and Sobel tangent-space normal maps for staggered weathered oak planking, bleached deck planks, spruce spars, double-stitched heavy linen sails, antique bronze, hemp cordage, and leaded cabin glass.
- **Dark Glossy Sunset Ocean & Physics:** 8 directional deep-water Gerstner swells plus a localized 3D Rogue Swell (CPU/GPU parity), 6-octave anisotropic capillary ripples, Schlick Fresnel reflections, 3-lobe GGX sunset glitter, sternpost-aligned Kelvin wake, and ballistic bow spray.
- **Marine & Aerodynamic Simulation:** Pre-integrated 120 Hz multi-station Archimedes buoyancy rigid-body ODE with metacentric roll, wind heeling torque, surge/leeway, taut wind-filled 4-tier sails, and apparent-wind-aligned pennants.
- **Deepening Pure-Sunset Atmosphere:** Continuous 45-second solar descent (`~8.4° → ~1.8°`) with jittered volumetric sunset clouds, falling dusk exposure, 4-stage procedural PMREM reflections, and a 35mm filmic post-processing grade.
- **Always-On Procedural Web Audio:** Synthesized stereo ocean rumble, layered maritime wind, shroud whistling harmonics, oak timber groans driven by hull roll/pitch strain, Rogue Swell impact spray, and a distant cast-bronze ship's bell.

See [PROMPT.md](PROMPT.md) for the complete build specification.

---

## Quick Start

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (default: `http://localhost:5174/`). Click anywhere or press a key if your browser pauses autoplay audio.

### Production Build & Preview

```bash
npm run build
npm run preview
```

### Automated Visual QA Capture (Optional)

Captures 1920×1080 checkpoint frames and measures live FPS via headless Chromium/Chrome (set `CHROME_PATH` if Chrome is in a custom location):

```bash
npm run qa
```

---

## Controls & URL Parameters

The viewport runs in full-bleed cinema mode (no buttons or text overlays, with a subtle 2px bottom progress hairline):

| Control | Action |
|---|---|
| **`Space`** | Play / Pause |
| **`R`** | Restart the 45-second voyage |
| **`F`** | Toggle fullscreen |
| **Click / Keypress** | Unlocks Web Audio if blocked by browser autoplay policy |

Deterministic URL query parameters for inspecting any exact timestamp:

```text
?t=31.2&paused=1&hideUI=1
```

---

## 45-Second Storyboard

| Act | Time | Focus |
|---|---|---|
| **I. Stern Close-Up Reveal** | `0.0–10.0s` | Rear-quarter sunset reveal gliding up behind the sculpted 3-tier Baroque sterncastle and glowing admiralty lanterns |
| **II. Nearby Broadside & Prow** | `10.0–20.8s` | Low waterline flyby past all three gun decks, wet oak planking, cannons, stowed anchor, bow foam, and figurehead |
| **III. Decks & Golden Sails** | `20.8–28.0s` | Elevated bow-quarter sweep over lantern-lit planked decks, longboat, belfry, rigging, and 4-tier backlit sails |
| **IV. The Rogue Swell** | `28.0–36.0s` | Commanding bow-quarter tracking as the localized 3D Rogue Swell slams into the prow with ballistic spray |
| **V. Into the Sunset** | `36.0–45.0s` | Wide rear-quarter pullback into deep crimson-amber twilight as the galleon sails toward the horizon |

---

## Project Structure

```text
├── index.html
├── package.json
├── PROMPT.md
├── media/                         # 1920×1080 real-time WebGL screenshots
├── scripts/
│   └── capture_qa.mjs             # Automated headless Chromium visual QA script
└── src/
    ├── main.ts                    # Renderer, EffectComposer, 35mm filmic grade & main loop
    ├── style.css                  # Full-bleed cinema viewport & hairline progress bar
    ├── animation/
    │   └── Timeline.ts            # 45-second GSAP 5-act camera choreography
    ├── atmosphere/
    │   └── Sky.ts                 # Volumetric sunset sky dome, PMREM IBL & lantern lighting
    ├── audio/
    │   └── ProceduralAudio.ts     # Web Audio API maritime soundscape synthesizer
    ├── capture/
    │   └── Recorder.ts            # Optional snapshot / MediaRecorder helper
    ├── core/
    │   ├── QualityPresets.ts      # High-quality LOD & shadow configuration
    │   ├── SceneState.ts          # Deterministic 45s timeline, solar arc, wind & exposure
    │   └── SeededRandom.ts        # Deterministic Mulberry32 PRNG & 2D fBm noise
    ├── ocean/
    │   ├── Foam.ts                # GPU-instanced ballistic bow spray droplets
    │   ├── OceanMaterial.ts       # Radial-LOD ocean mesh & shader uniforms
    │   ├── Wake.ts                # Sternpost-aligned 16-point turbulent wake spine
    │   └── Waves.ts               # 8 Gerstner swells + localized 3D Rogue Swell (CPU/GPU parity)
    ├── shaders/
    │   ├── ocean.vert.glsl        # Gerstner + Rogue Swell displacement & hull cutout
    │   ├── ocean.frag.glsl        # Fresnel, capillary facets, GGX glitter, wake & foam lace
    │   ├── sky.vert.glsl          # Sky dome vertex shader
    │   ├── sky.frag.glsl          # Volumetric sunset clouds & atmospheric sun shafts
    │   └── skyCommon.glsl         # Shared sky, twilight palette & horizon mist functions
    ├── ship/
    │   ├── Deck.ts                # Multi-level cambered decks, cannons, longboat, belfry & props
    │   ├── Hull.ts                # Lofted hull, 3 gun decks, Baroque stern & lanterns
    │   ├── HullMath.ts            # Parametric hull geometry equations
    │   ├── Rigging.ts             # 3 tapered masts, fighting tops, shrouds, ratlines & pennants
    │   ├── Sails.ts               # 4-tier dynamic wind-pressurized linen sails
    │   └── ShipDynamics.ts        # Pre-integrated 120 Hz Archimedes buoyancy rigid-body ODE
    ├── ui/
    │   └── Controls.ts            # Silent keyboard shortcuts & hairline progress bar
    └── utils/
        └── ProceduralTextures.ts  # Seeded 1024px canvas PBR & Sobel normal maps
```

---

## License

MIT — see [LICENSE](LICENSE).
