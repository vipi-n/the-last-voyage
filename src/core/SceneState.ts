import * as THREE from 'three';
import { smoothstep } from './SeededRandom';

export const DURATION = 45.0;

/**
 * Global GIANT First-Rate Flagship scale (1.85x -> ~85m hull length, ~84m mainmast height!).
 * Shared consistently by shipRoot, ShipDynamics hydrostatic stations, shadow frustum & wake.
 */
export const SHIP_SCALE = 1.85;

export interface EnvironmentState {
  time: number;
  sunDirection: THREE.Vector3;
  sunElevation: number;
  cloudBreak: number;     // 0.62..1.0 open glowing sunset sky with sculpted flanking storm clouds
  sunsetProgress: number; // 0.56..1.0 PURE SUNSET from start to finish (golden -> rose-amber -> molten crimson!)
  mistDensity: number;    // warm luminous sunset atmospheric haze
  windDir: THREE.Vector2; // normalized XZ wind direction (quartering port-aft -> starboard-bow)
  windSpeed: number;      // meters/sec
  gustFactor: number;     // 0.85..1.42 wind gust envelope
  exposure: number;
}

const _sunDir = new THREE.Vector3();
const _windDir = new THREE.Vector2(-0.34, 0.94).normalize();

/**
 * Deterministic 45-second PURE SUNSET atmospheric & solar trajectory (ZERO cold daytime!).
 * From the very first frame (t = 0s), the colossal galleon sails in radiant golden sunset light
 * that slowly deepens across 45 seconds into rich rose-amber and molten crimson-violet dusk:
 *  - 0–15s:  Warm Golden Sunset (sun ~8.4° -> ~6.3°, sunsetProgress 0.56 -> 0.70)
 *  - 15–30s: Rich Amber-Rose Sunset (sun ~6.3° -> ~4.0°, sunsetProgress 0.70 -> 0.86)
 *  - 30–45s: Deep Molten Crimson-Gold Twilight (sun ~4.0° -> ~1.7° kissing horizon, sunsetProgress 0.86 -> 1.00)
 */
export function evaluateEnvironment(time: number, out?: EnvironmentState): EnvironmentState {
  const t = Math.max(0, Math.min(DURATION, time));
  const u = t / DURATION;

  // Clouds are dramatically parted for rich sunset light throughout the entire 45 seconds
  const cloudBreak = 0.64 + 0.36 * smoothstep(0.0, 38.0, t);

  // Pure sunset from second 0 -> slowly deepens into burning twilight without ever showing cold day!
  const sunsetProgress = 0.56 + 0.44 * (0.55 * u + 0.45 * smoothstep(10.0, 44.5, t));

  // Luminous golden-violet sunset horizon haze (no muddy grey fog!)
  const mistDensity = 0.56 + 0.16 * smoothstep(24.0, 45.0, t);

  // Low sunset solar arc directly ahead-port of the galleon (+Z, +X) so rear/back views
  // frame the colossal ship sailing straight toward the glowing sunset orb!
  // t=0: ~8.4° (0.147 rad) -> t=22: ~5.2° (0.091 rad) -> t=45: ~1.8° (0.031 rad, kissing horizon!)
  const azimuth = 0.44 - 0.10 * smoothstep(0.0, 45.0, t);
  const elevation = 0.147 - 0.116 * Math.pow(u, 1.05);

  const cosEl = Math.cos(elevation);
  _sunDir.set(
    Math.sin(azimuth) * cosEl,
    Math.sin(elevation),
    Math.cos(azimuth) * cosEl
  ).normalize();

  // Shared physical wind field (quartering from port-aft, squall gust peaks during 28-34s Rogue Swell)
  const gust =
    1.0 +
    0.13 * Math.sin(t * 0.45 + 0.4) +
    0.07 * Math.sin(t * 1.15 + 1.8) +
    0.28 * Math.exp(-Math.pow((t - 31.2) / 3.2, 2));

  const windSpeed = 13.8 * gust;
  // Physically falling sunset exposure: rich golden dusk at t=0 -> deep atmospheric twilight at t=45s!
  const exposure = 0.86 - 0.17 * smoothstep(4.0, 45.0, t);

  if (out) {
    out.time = t;
    out.sunDirection.copy(_sunDir);
    out.sunElevation = elevation;
    out.cloudBreak = cloudBreak;
    out.sunsetProgress = sunsetProgress;
    out.mistDensity = mistDensity;
    out.windDir.copy(_windDir);
    out.windSpeed = windSpeed;
    out.gustFactor = gust;
    out.exposure = exposure;
    return out;
  }

  return {
    time: t,
    sunDirection: _sunDir.clone(),
    sunElevation: elevation,
    cloudBreak,
    sunsetProgress,
    mistDensity,
    windDir: _windDir.clone(),
    windSpeed,
    gustFactor: gust,
    exposure
  };
}
