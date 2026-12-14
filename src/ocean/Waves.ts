import * as THREE from 'three';

export interface GerstnerComponent {
  dirX: number;
  dirZ: number;
  amplitude: number;
  wavelength: number;
  steepness: number;
  speed: number;
  phase: number;
}

export interface OceanSample {
  height: number;
  dispX: number;
  dispZ: number;
  normal: THREE.Vector3;
  crestFactor: number; // 0..1+ Jacobian compression / crestiness
}

const GRAVITY = 9.81;
const TWO_PI = Math.PI * 2;

/**
 * 8 non-harmonic directional Gerstner wave components tuned for a monumental 46m galleon.
 * Waves roll diagonally from ahead-port toward aft-starboard, interfering organically
 * without parallel sine-band artifacts or vertical spikes.
 */
function makeComponent(
  angleDeg: number,
  wavelength: number,
  amplitude: number,
  steepness: number,
  phase: number,
  speedScale = 1.0
): GerstnerComponent {
  const rad = (angleDeg * Math.PI) / 180;
  const k = TWO_PI / wavelength;
  const speed = Math.sqrt(GRAVITY / k) * speedScale;
  return {
    dirX: Math.sin(rad),
    dirZ: Math.cos(rad),
    amplitude,
    wavelength,
    steepness,
    speed,
    phase
  };
}

// Exact deep-water gravity-wave dispersion (c = sqrt(g / k) = sqrt(g * lambda / 2pi)) on every component!
// Angles are wave propagation direction (180° = traveling toward -Z, head-on into ship heading +Z)
export const GERSTNER_WAVES: GerstnerComponent[] = [
  makeComponent(196, 118.0, 1.16, 0.24, 0.40, 1.00), // Primary heavy Atlantic swell (c = 13.57 m/s)
  makeComponent(168, 78.0,  0.82, 0.24, 2.15, 1.00), // Cross-swell (c = 11.03 m/s)
  makeComponent(214, 54.0,  0.54, 0.23, 4.30, 1.00), // Secondary rolling swell (c = 9.18 m/s)
  makeComponent(152, 36.0,  0.34, 0.22, 1.05, 1.00), // Mid-wavelength chop (c = 7.50 m/s)
  makeComponent(229, 23.5,  0.22, 0.21, 5.10, 1.00), // Oblique wind wave (c = 6.06 m/s)
  makeComponent(184, 15.4,  0.14, 0.20, 3.25, 1.00), // Steep medium chop (c = 4.90 m/s)
  makeComponent(141, 10.3,  0.085, 0.18, 0.72, 1.00), // Cross-chop (c = 4.01 m/s)
  makeComponent(244, 6.9,   0.052, 0.17, 2.84, 1.00)  // Fine gravity wavelets (c = 3.28 m/s)
];

// Deterministic ship mean forward cruise speed (m/s) along +Z (~6.6 knots for a heavy 17th-century First-Rate)
export const SHIP_BASE_SPEED = 3.4;

/**
 * Hero Rogue Swell (28–35s in 45s timeline): Localized 3D Gaussian-enveloped gravity wave packet
 * obeying exact deep-water dispersion (c = sqrt(g*λ/2π) = 11.99 m/s for λ = 92m).
 * Aligned with the GIANT 1.85x flagship bow (z ≈ 140m at t=31.2s) for a true physical bow rise & plunge!
 */
export const HERO_SWELL = {
  dirX: -0.22,
  dirZ: -0.9755, // normalized
  wavelength: 92.0,
  amplitude: 3.15,
  steepness: 0.36,
  speed: Math.sqrt((GRAVITY * 92.0) / TWO_PI), // exact deep-water phase speed ≈ 11.99 m/s
  peakTime: 31.2,
  // Giant 1.85x flagship center at t=31.2 is z ≈ 106m, bow at z ≈ 144m
  targetX: 0.0,
  targetZ: 141.0,
  envelopeSigma: 58.0
};

export function getHeroSwellUniforms(): {
  uHeroDirSpeed: THREE.Vector4;
  uHeroParams: THREE.Vector4;
  uHeroTarget: THREE.Vector4;
} {
  return {
    uHeroDirSpeed: new THREE.Vector4(
      HERO_SWELL.dirX,
      HERO_SWELL.dirZ,
      HERO_SWELL.speed,
      HERO_SWELL.peakTime
    ),
    uHeroParams: new THREE.Vector4(
      HERO_SWELL.wavelength,
      HERO_SWELL.amplitude,
      HERO_SWELL.steepness,
      HERO_SWELL.envelopeSigma
    ),
    uHeroTarget: new THREE.Vector4(HERO_SWELL.targetX, HERO_SWELL.targetZ, 0, 0)
  };
}

/**
 * Exports packed Vector4 arrays for GPU ocean shader matching CPU GERSTNER_WAVES identically.
 * waveA[i] = (dirX, dirZ, amplitude, wavelength)
 * waveB[i] = (steepness, speed, phase, 0)
 */
export function getGerstnerUniformArrays(): {
  waveA: THREE.Vector4[];
  waveB: THREE.Vector4[];
} {
  const waveA: THREE.Vector4[] = [];
  const waveB: THREE.Vector4[] = [];
  for (const w of GERSTNER_WAVES) {
    waveA.push(new THREE.Vector4(w.dirX, w.dirZ, w.amplitude, w.wavelength));
    waveB.push(new THREE.Vector4(w.steepness, w.speed, w.phase, 0));
  }
  return { waveA, waveB };
}

/**
 * Evaluates raw Gerstner + Hero Swell displacement & tangent derivatives at undisturbed (x0, z0, t).
 */
function evaluateDisplacedRaw(
  x0: number,
  z0: number,
  time: number,
  out: {
    dx: number;
    dy: number;
    dz: number;
    txX: number;
    txY: number;
    txZ: number;
    tzX: number;
    tzY: number;
    tzZ: number;
    crest: number;
  }
): void {
  let dx = 0;
  let dy = 0;
  let dz = 0;

  // Tangent vectors dP/dx0 and dP/dz0
  let txX = 1;
  let txY = 0;
  let txZ = 0;

  let tzX = 0;
  let tzY = 0;
  let tzZ = 1;

  let crest = 0;

  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    const k = TWO_PI / w.wavelength;
    const f = k * (w.dirX * x0 + w.dirZ * z0 - w.speed * time) + w.phase;
    const s = Math.sin(f);
    const c = Math.cos(f);
    const a = w.amplitude;
    const q = w.steepness / (k * a * GERSTNER_WAVES.length * 0.55);
    const qa = q * a;

    dx += w.dirX * (qa * c);
    dy += a * s;
    dz += w.dirZ * (qa * c);

    const wa = k * a;
    const qwa = q * wa;

    txX -= w.dirX * w.dirX * qwa * s;
    txY += w.dirX * wa * c;
    txZ -= w.dirX * w.dirZ * qwa * s;

    tzX -= w.dirX * w.dirZ * qwa * s;
    tzY += w.dirZ * wa * c;
    tzZ -= w.dirZ * w.dirZ * qwa * s;

    crest += Math.max(0, s) * w.steepness * (a / 0.85);
  }

  // Hero Rogue Swell 3D short-crested localized wave mountain (exact match to ocean.vert.glsl!)
  const h = HERO_SWELL;
  const relX = x0 - h.targetX;
  const relZ = z0 - h.targetZ;
  const distAlong = relX * h.dirX + relZ * h.dirZ - h.speed * (time - h.peakTime);
  // Transverse distance perpendicular to wave direction keeps swell realistically 3D (no infinite straight bar!)
  const crossDist = -relX * h.dirZ + relZ * h.dirX;
  const envAlong = Math.exp(-(distAlong * distAlong) / (h.envelopeSigma * h.envelopeSigma));
  const envCross = Math.exp(-(crossDist * crossDist) / (68.0 * 68.0));
  const env = envAlong * envCross;

  if (env > 0.0005) {
    const kH = TWO_PI / h.wavelength;
    // Cosine crest at distAlong = 0, deep troughs flanking at ±wavelength/2
    const phaseH = kH * distAlong;
    const cosH = Math.cos(phaseH);
    const sinH = Math.sin(phaseH);
    const aH = h.amplitude * env;
    const qaH = (h.steepness / kH) * env;

    // Horizontal pinch toward crest (-sinH) and vertical crest (+cosH)
    dx -= h.dirX * qaH * sinH;
    dy += aH * cosH;
    dz -= h.dirZ * qaH * sinH;

    // Derivative wrt distAlong including Gaussian envelope
    const dEnv = env * (-2.0 * distAlong / (h.envelopeSigma * h.envelopeSigma));
    const dY_ds = dEnv * h.amplitude * cosH - aH * kH * sinH;
    const dH_ds = -(dEnv * (h.steepness / kH) * sinH + qaH * kH * cosH);

    txX += h.dirX * h.dirX * dH_ds;
    txY += h.dirX * dY_ds;
    txZ += h.dirX * h.dirZ * dH_ds;

    tzX += h.dirZ * h.dirX * dH_ds;
    tzY += h.dirZ * dY_ds;
    tzZ += h.dirZ * h.dirZ * dH_ds;

    crest += Math.max(0, cosH) * env * 1.35;
  }

  out.dx = dx;
  out.dy = dy;
  out.dz = dz;
  out.txX = txX;
  out.txY = txY;
  out.txZ = txZ;
  out.tzX = tzX;
  out.tzY = tzY;
  out.tzZ = tzZ;
  out.crest = crest;
}

const _raw = {
  dx: 0,
  dy: 0,
  dz: 0,
  txX: 1,
  txY: 0,
  txZ: 0,
  tzX: 0,
  tzY: 0,
  tzZ: 1,
  crest: 0
};

/**
 * Samples the displaced ocean surface at an exact world-space (worldX, worldZ) coordinate
 * using 2 fixed-point iterations to invert horizontal Gerstner displacement so CPU height
 * matches the GPU displaced mesh accurately even on steep swells.
 */
export function sampleOcean(worldX: number, worldZ: number, time: number, out?: OceanSample): OceanSample {
  let x0 = worldX;
  let z0 = worldZ;

  // 2 iterations of inverse Gerstner horizontal mapping
  for (let iter = 0; iter < 2; iter++) {
    evaluateDisplacedRaw(x0, z0, time, _raw);
    x0 = worldX - _raw.dx;
    z0 = worldZ - _raw.dz;
  }
  evaluateDisplacedRaw(x0, z0, time, _raw);

  // Normal = normalize(cross(tz, tx)) for Y-up right-handed coordinates
  const nx = _raw.tzY * _raw.txZ - _raw.tzZ * _raw.txY;
  const ny = _raw.tzZ * _raw.txX - _raw.tzX * _raw.txZ;
  const nz = _raw.tzX * _raw.txY - _raw.tzY * _raw.txX;
  const len = Math.hypot(nx, ny, nz) || 1;

  const result = out ?? {
    height: 0,
    dispX: 0,
    dispZ: 0,
    normal: new THREE.Vector3(0, 1, 0),
    crestFactor: 0
  };

  result.height = _raw.dy;
  result.dispX = _raw.dx;
  result.dispZ = _raw.dz;
  result.normal.set(nx / len, ny / len, nz / len);
  result.crestFactor = Math.max(0, Math.min(2.0, _raw.crest));
  return result;
}
