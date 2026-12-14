import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { DURATION, evaluateEnvironment, EnvironmentState } from './core/SceneState';
import { QUALITY_PRESETS } from './core/QualityPresets';
import { createShipTextures } from './utils/ProceduralTextures';
import { SkyAndLighting } from './atmosphere/Sky';
import { OceanSurface } from './ocean/OceanMaterial';
import { WakeSystem } from './ocean/Wake';
import { SpraySystem } from './ocean/Foam';
import { createShipHull } from './ship/Hull';
import { createShipDecks } from './ship/Deck';
import { createShipRigging } from './ship/Rigging';
import { createShipSails } from './ship/Sails';
import { ShipDynamics, ShipMotionSample } from './ship/ShipDynamics';
import { CinematicTimeline, CameraState } from './animation/Timeline';
import { ProceduralAudio } from './audio/ProceduralAudio';
import { HudControls } from './ui/Controls';

declare global {
  interface Window {
    __VOYAGE__?: {
      seek: (t: number) => void;
      setPaused: (paused: boolean) => void;
      setCleanCapture: (clean: boolean) => void;
      getStats: () => {
        time: number;
        fps: number;
        drawCalls: number;
        triangles: number;
        shipPos: [number, number, number];
        shipPitchDeg: number;
        shipRollDeg: number;
        cameraPos: [number, number, number];
        shotLabel: string;
      };
    };
  }
}

/**
 * Subtle 35mm cinema post-grade: restrained S-curve film contrast, cool-shadow / warm-highlight
 * split toning, gentle optical lens vignette, and whisper-fine organic film grain.
 */
const FilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uCloudBreak: { value: 0 },
    uSunset: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uCloudBreak;
    uniform float uSunset;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle cinema split-toning: deep cool Atlantic/twilight shadows, warm golden-amber highlights
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = mix(vec3(0.93, 0.99, 1.05), vec3(0.93, 0.93, 1.06), uSunset);
      vec3 highTint = mix(vec3(1.01, 1.00, 0.98), vec3(1.07, 0.96, 0.87), max(uCloudBreak * 0.42, uSunset));
      col *= mix(shadowTint, highTint, smoothstep(0.06, 0.70, lum));

      // Gentle filmic S-curve micro-contrast + subtle natural vibrance lift
      col = mix(col, col * col * (3.0 - 2.0 * clamp(col, 0.0, 1.0)), 0.16);
      float satL = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(satL), col, 1.06 + 0.06 * uSunset);

      // Subtle optical lens vignette
      vec2 centered = (vUv - 0.5) * vec2(1.18, 1.0);
      float vig = 1.0 - smoothstep(0.44, 1.08, dot(centered, centered)) * 0.26;
      col *= vig;

      // Whisper-fine 35mm organic grain
      float grain = (hash12(gl_FragCoord.xy + fract(uTime * 13.7) * 512.0) - 0.5) * 0.011;
      col += grain;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `
};

function parseUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const startTime = Math.max(0, Math.min(DURATION, parseFloat(params.get('t') ?? '0') || 0));
  const startPaused = params.get('paused') === '1';
  const hideUI = params.get('hideUI') === '1';
  return { startTime, startPaused, hideUI };
}

function init(): void {
  const { startTime, startPaused, hideUI } = parseUrlParams();
  // Always locked to High cinematic quality (no quality switcher or options clutter!)
  const qualityConfig = QUALITY_PRESETS.high;

  const viewportFrame = document.getElementById('viewport-frame')!;
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
  const lostBanner = document.getElementById('webgl-lost-banner')!;

  // 1. WebGL Renderer with ACES Filmic tone mapping & soft shadows
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityConfig.maxDpr));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.35, 5200);

  // 2. Filmic Post-Processing Pipeline (MSAA Half-Float RT + Restrained Optical Bloom + 35mm Grade)
  // Add a lightweight NaN/Inf sanitizer pass before bloom so Metal/ANGLE bloom mipmaps can NEVER turn black!
  const SanitizeShader = {
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        vec3 rgb = c.rgb;
        if (any(isnan(rgb)) || any(isinf(rgb))) rgb = vec3(0.04, 0.06, 0.08);
        gl_FragColor = vec4(clamp(rgb, vec3(0.0), vec3(6.0)), 1.0);
      }
    `
  };

  const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: 4
  });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new ShaderPass(SanitizeShader));

  // Strictly thresholded bloom (> 1.25): ONLY blazing sun, stern lanterns & pinpoint sun glints catch soft halation
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.20,
    0.45,
    1.28
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(FilmicGradeShader);
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());

  // 3. Build 1024px Procedural Textures & Monumental 17th-Century Three-Masted Galleon
  const textures = createShipTextures(
    Math.min(qualityConfig.anisotropy, renderer.capabilities.getMaxAnisotropy())
  );

  const shipRoot = new THREE.Group();
  const hull = createShipHull(textures);
  const decks = createShipDecks(textures);
  const rigging = createShipRigging(textures, hull.channelAnchors);
  const sails = createShipSails(textures, rigging, qualityConfig);
  const wake = new WakeSystem();

  shipRoot.add(hull.group);
  shipRoot.add(decks);
  shipRoot.add(rigging.group);
  shipRoot.add(sails.group);
  shipRoot.add(wake.bowSheetGroup);
  scene.add(shipRoot);

  // 4. Build Sky, Volumetric Storm Clouds, Photorealistic Ocean Surface & Shattered-Water Spray
  const sky = new SkyAndLighting(scene, renderer, qualityConfig);
  const ocean = new OceanSurface(qualityConfig);
  scene.add(ocean.mesh);

  const spray = new SpraySystem(qualityConfig);
  scene.add(spray.mesh);

  // 5. Deterministic 30-Second Dynamics, Stately Camera Choreography & Procedural Audio
  const dynamics = new ShipDynamics();
  const timeline = new CinematicTimeline();
  const audio = new ProceduralAudio();

  const envState: EnvironmentState = evaluateEnvironment(0);
  const shipMotion: ShipMotionSample = dynamics.sample(0);
  const camState: CameraState = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 44,
    roll: 0,
    shotLabel: 'I. EMERGENCE'
  };
  const coursePos = new THREE.Vector3();
  const shipInvMatrix = new THREE.Matrix4();
  const lanternWorldPos = new THREE.Vector3();
  const deckLanternLocalPos = new THREE.Vector3(0, 7.6, -9.2);
  const deckLanternWorldPos = new THREE.Vector3();

  let currentTime = startTime;
  let playing = !startPaused;
  let contextLost = false;
  let lastPerfMs = performance.now();
  let fpsAccum = 0;
  let fpsFrames = 0;
  let measuredFps = 60;

  const resize = () => {
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, qualityConfig.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    contextLost = true;
    lostBanner.classList.remove('hidden');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    lostBanner.classList.add('hidden');
    renderDeterministicFrame(currentTime);
  });

  const renderDeterministicFrame = (t: number) => {
    if (contextLost) return;

    evaluateEnvironment(t, envState);
    dynamics.sample(t, shipMotion);
    dynamics.applyToGroup(shipRoot, shipMotion);
    dynamics.sampleMeanCourse(t, coursePos);

    shipInvMatrix.copy(shipRoot.matrixWorld).invert();
    lanternWorldPos.copy(hull.lanternLocalPos).applyMatrix4(shipRoot.matrixWorld);
    deckLanternWorldPos.copy(deckLanternLocalPos).applyMatrix4(shipRoot.matrixWorld);

    timeline.evaluate(t, coursePos, shipMotion.position.y, camState);
    timeline.applyToCamera(camera, camState);

    hull.update(
      t,
      shipMotion.roll,
      shipMotion.pitch,
      shipMotion.bowWaterY,
      shipMotion.sternWaterY,
      envState.sunsetProgress,
      shipMotion.speed,
      envState.windDir,
      envState.windSpeed
    );
    rigging.update(envState, shipMotion.speed);
    sails.update(envState);

    wake.update(
      envState,
      (pastT, outPos) => dynamics.sampleTrajectoryAtTime(pastT, outPos),
      shipMotion.impactIntensity
    );
    ocean.update(
      envState,
      shipMotion.position,
      shipInvMatrix,
      lanternWorldPos,
      shipMotion.speed,
      shipMotion.impactIntensity,
      wake.wakePoints
    );
    spray.update(envState, shipRoot.matrixWorld, shipMotion.impactIntensity, shipMotion.speed);
    sky.update(scene, envState, camera.position, shipMotion.position, lanternWorldPos, deckLanternWorldPos);

    gradePass.uniforms.uTime.value = t;
    gradePass.uniforms.uCloudBreak.value = envState.cloudBreak;
    gradePass.uniforms.uSunset.value = envState.sunsetProgress;
    renderer.toneMappingExposure = envState.exposure;

    composer.render();

    audio.update(envState, shipMotion, playing);
  };

  // Always-on procedural maritime soundscape: starts immediately on load, and automatically
  // unlocks on the first pointer/key/touch interaction if browser autoplay initially suspends audio.
  const ensureAudioOn = () => {
    audio.enable().then(() => {
      audio.setPaused(!playing);
      if (audio.isRunning()) {
        window.removeEventListener('pointerdown', ensureAudioOn, true);
        window.removeEventListener('click', ensureAudioOn, true);
        window.removeEventListener('keydown', ensureAudioOn, true);
        window.removeEventListener('touchstart', ensureAudioOn, true);
      }
    }).catch(() => undefined);
  };
  ensureAudioOn();
  window.addEventListener('pointerdown', ensureAudioOn, true);
  window.addEventListener('click', ensureAudioOn, true);
  window.addEventListener('keydown', ensureAudioOn, true);
  window.addEventListener('touchstart', ensureAudioOn, true);

  // Pure zero-button cinema controls (silent keyboard shortcuts: Space, R, F)
  const controls = new HudControls({
    onTogglePlay: () => {
      if (!playing && currentTime >= DURATION - 0.02) {
        currentTime = 0;
      }
      playing = !playing;
      audio.setPaused(!playing);
      lastPerfMs = performance.now();
    },
    onRestart: () => {
      currentTime = 0;
      playing = true;
      audio.setPaused(false);
      renderDeterministicFrame(currentTime);
      controls.updateProgress(currentTime);
    },
    onToggleFullscreen: () => {
      if (!document.fullscreenElement) {
        viewportFrame.requestFullscreen?.().catch(() => undefined);
      } else {
        document.exitFullscreen?.().catch(() => undefined);
      }
    }
  });

  if (hideUI) {
    controls.setCleanCaptureMode(true);
  }

  // Deterministic QA & inspection API
  window.__VOYAGE__ = {
    seek: (t: number) => {
      currentTime = Math.max(0, Math.min(DURATION, t));
      renderDeterministicFrame(currentTime);
      controls.updateProgress(currentTime);
    },
    setPaused: (p: boolean) => {
      playing = !p;
      audio.setPaused(p);
    },
    setCleanCapture: (clean: boolean) => {
      controls.setCleanCaptureMode(clean);
    },
    getStats: () => ({
      time: currentTime,
      fps: measuredFps,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      shipPos: [shipMotion.position.x, shipMotion.position.y, shipMotion.position.z],
      shipPitchDeg: THREE.MathUtils.radToDeg(shipMotion.pitch),
      shipRollDeg: THREE.MathUtils.radToDeg(shipMotion.roll),
      cameraPos: [camera.position.x, camera.position.y, camera.position.z],
      shotLabel: camState.shotLabel
    })
  };

  renderDeterministicFrame(currentTime);
  controls.updateProgress(currentTime);

  const animate = (nowMs: number) => {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, Math.max(0.0, (nowMs - lastPerfMs) / 1000));
    lastPerfMs = nowMs;

    if (dt > 0.0001) {
      fpsAccum += 1 / dt;
      fpsFrames++;
      if (fpsFrames >= 20) {
        measuredFps = fpsAccum / fpsFrames;
        fpsAccum = 0;
        fpsFrames = 0;
      }
    }

    if (playing) {
      currentTime += dt;
      if (currentTime >= DURATION) {
        currentTime = 0;
      }
      renderDeterministicFrame(currentTime);
      controls.updateProgress(currentTime);
    }
  };

  requestAnimationFrame(animate);
}

init();
