/**
 * Authoritative 17th-century three-masted galleon parametric hull equations.
 * Shared by Hull.ts, Deck.ts, Rigging.ts, and ocean shader hull-masking so that
 * planks, wales, gunports, decks, shrouds, and water contact align with millimeter precision.
 *
 * Local ship coordinate system (meters):
 *   +Z = Forward (Bow)     z ∈ [-21.5, +24.5] (hull length = 46.0m)
 *   -Z = Aft (Stern)
 *   +Y = Up                keel y = -5.0m, waterline y ≈ 0.0m, poop taffrail y ≈ +10.2m
 *   +X = Port (Left)
 *   -X = Starboard (Right)
 */

export const HULL_Z_STERN = -21.5;
export const HULL_Z_BOW = 24.5;
export const HULL_LENGTH = HULL_Z_BOW - HULL_Z_STERN; // 46.0m
export const HULL_MAX_HALF_BEAM = 6.7; // 13.4m total beam at widest wale
export const HULL_KEEL_Y = -5.0;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Normalized longitudinal parameter u ∈ [0, 1] where 0 = stern transom, 1 = bow stem.
 */
export function zToU(z: number): number {
  return clamp((z - HULL_Z_STERN) / HULL_LENGTH, 0, 1);
}

export function uToZ(u: number): number {
  return HULL_Z_STERN + clamp(u, 0, 1) * HULL_LENGTH;
}

/**
 * Keel bottom Y elevation along longitudinal coordinate z.
 * Slight upward curve (forefoot) at the bow and skeg rise at the sternpost.
 */
export function getKeelY(z: number): number {
  const u = zToU(z);
  const bowRise = Math.pow(Math.max(0, (u - 0.78) / 0.22), 2.3) * 4.4;
  const sternRise = Math.pow(Math.max(0, (0.14 - u) / 0.14), 2.0) * 1.1;
  return HULL_KEEL_Y + bowRise + sternRise;
}

/**
 * Upper gunwale / bulwark top Y profile along z (authentic dramatic galleon sheer!).
 * Low waist midship, rising forward to forecastle, rising steeply aft to multi-tiered sterncastle.
 */
export function getSheerY(z: number): number {
  const u = zToU(z);
  // Base sheer curve (lowest near u = 0.54)
  const midSheer = 4.65 + 1.15 * Math.pow((u - 0.54) / 0.46, 2);

  // Forecastle step forward of z = +11.5 (u ≈ 0.717)
  const forecastle = 1.45 * smoothstep(0.69, 0.74, u);

  // Quarterdeck step aft of z = -3.5 (u ≈ 0.391)
  const quarterdeck = 1.65 * (1.0 - smoothstep(0.36, 0.42, u));

  // Poop / sterncastle upper tier aft of z = -12.5 (u ≈ 0.196)
  const poopdeck = 2.45 * (1.0 - smoothstep(0.16, 0.23, u));

  return midSheer + forecastle + quarterdeck + poopdeck;
}

/**
 * Main walkable deck height at longitudinal z (follows stepped galleon deck architecture).
 */
export function getDeckY(z: number): number {
  if (z < -12.8) {
    // Poop deck
    const slope = (-12.8 - z) * 0.085;
    return 8.15 + slope;
  }
  if (z < -3.2) {
    // Quarterdeck
    const slope = (-3.2 - z) * 0.065;
    return 5.65 + slope;
  }
  if (z > 11.2) {
    // Forecastle deck
    const slope = (z - 11.2) * 0.055;
    return 5.60 + slope;
  }
  // Main waist deck with subtle sheer
  return 3.75 + 0.004 * (z - 3.5) * (z - 3.5);
}

/**
 * Longitudinal beam envelope (0..1) at the widest hull height (near waterline / main wale).
 * Full rounded bow shoulder (cod's head), broad midship, tapering gracefully aft (mackerel tail),
 * terminating at a substantial transom width at the stern.
 */
export function getLongitudinalBeamFactor(z: number): number {
  const u = zToU(z);
  if (u >= 0.999) return 0.0;

  // Bow taper (u from 0.58 to 1.0): classic full galleon bow curving sharply to stem
  const bowTaper = u > 0.56 ? Math.pow(1.0 - Math.pow((u - 0.56) / 0.44, 1.85), 0.56) : 1.0;

  // Stern taper (u from 0.0 to 0.56): narrows cleanly to 0.62 transom width at waterline
  const sternTaper = u < 0.56 ? 0.62 + 0.38 * Math.pow(u / 0.56, 0.68) : 1.0;

  return clamp(bowTaper * sternTaper, 0, 1);
}

/**
 * Half-beam (X distance from centerline) of the outer hull at longitudinal position `z`
 * and vertical elevation `y`.
 *
 * Captures three iconic 17th-century galleon traits:
 * 1. Rounded bilge & wineglass-like underwater entry near keel
 * 2. Maximum breadth just above the waterline (main wale, y ≈ +0.8m)
 * 3. Pronounced inward **tumblehome** above the main wale so the upper decks & sterncastle lean inward!
 */
export function getHullHalfBeam(z: number, y: number): number {
  const keelY = getKeelY(z);
  const sheerY = getSheerY(z);
  if (y < keelY - 0.05) return 0;

  const u = zToU(z);
  const maxB = HULL_MAX_HALF_BEAM * getLongitudinalBeamFactor(z);
  if (maxB <= 0.01) return 0;

  const widestY = 0.85 + 0.55 * (1.0 - smoothstep(0.0, 0.35, u)); // widest strake rises slightly aft

  if (y <= widestY) {
    // Underwater & lower hull bilge curve
    const hFrac = clamp((y - keelY) / Math.max(0.5, widestY - keelY), 0, 1);
    // Sharper V-entry at bow and sternpost; fuller rounded bilge midship
    const fullness = 0.44 + 0.24 * Math.sin(u * Math.PI);
    const bilge = Math.pow(Math.sin(hFrac * Math.PI * 0.5), 1.0 - fullness * 0.52);
    // Slight wineglass hollow right near keel at stern
    const hollow = u < 0.28 ? (1.0 - u / 0.28) * 0.28 * Math.pow(1.0 - hFrac, 2.2) : 0;
    return Math.max(0.08, maxB * Math.max(0.02, bilge - hollow));
  } else {
    // Above main wale: authentic inward tumblehome!
    const topSpan = Math.max(1.5, sheerY - widestY);
    const tFrac = clamp((y - widestY) / topSpan, 0, 1.15);

    // Stronger tumblehome at midship & sterncastle (~28-34% narrowing), gentler flare right at bow!
    const bowFlare = smoothstep(0.76, 0.96, u);
    const tumbleStrength = (0.28 + 0.08 * (1.0 - u)) * (1.0 - bowFlare * 1.15);
    const profile = 1.0 - tumbleStrength * Math.pow(tFrac, 1.32);

    return Math.max(0.06, maxB * profile);
  }
}

/**
 * Forward stem overhang curve (z offset as y rises near the bow, giving the galleon its sweeping prow).
 */
export function getStemZOffset(z: number, y: number): number {
  const u = zToU(z);
  if (u < 0.72) return 0;
  const bowWeight = smoothstep(0.72, 1.0, u);
  const heightAboveKeel = Math.max(0, y - (-2.0));
  return bowWeight * Math.pow(heightAboveKeel / 8.0, 1.45) * 3.1;
}

/**
 * Aft stern rake (sternpost and transom rake gracefully aft as y rises).
 */
export function getSternZOffset(z: number, y: number): number {
  const u = zToU(z);
  if (u > 0.24) return 0;
  const sternWeight = 1.0 - smoothstep(0.0, 0.24, u);
  const heightAboveWater = Math.max(-1.0, y);
  return -sternWeight * heightAboveWater * 0.22;
}

/**
 * Full 3D hull surface point for longitudinal coordinate `z`, elevation `y`, and side (`+1` port, `-1` starboard).
 */
export function getHullPoint(z: number, y: number, side: 1 | -1): { x: number; y: number; z: number } {
  const halfBeam = getHullHalfBeam(z, y);
  const zActual = z + getStemZOffset(z, y) + getSternZOffset(z, y);
  return {
    x: side * halfBeam,
    y,
    z: zActual
  };
}
