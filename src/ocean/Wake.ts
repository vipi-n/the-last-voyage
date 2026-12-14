import * as THREE from 'three';
import { EnvironmentState, SHIP_SCALE } from '../core/SceneState';

/**
 * Physically Grounded Historical Stern Wake Spine:
 * Computes 16 historical sternpost/rudder positions directly from the vessel's true integrated
 * buoyancy/surge trajectory (aligned to exact scaled sternpost z = -21.0 * SHIP_SCALE),
 * with surface wind-drift advection along the shared global wind vector!
 */
export class WakeSystem {
  public readonly wakePoints: THREE.Vector4[];
  public readonly bowSheetGroup: THREE.Group;

  constructor() {
    this.wakePoints = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 1));
    this.bowSheetGroup = new THREE.Group();
  }

  public update(
    env: EnvironmentState,
    sampleTrajectoryAtTime: (t: number, outPos: THREE.Vector3) => void,
    _impactIntensity: number
  ): void {
    const tmp = new THREE.Vector3();
    const sternOffsetZ = 21.0 * SHIP_SCALE;
    // Surface wind-driven Ekman/Stokes drift (~2.5% of wind speed along windDir)
    const surfDriftSpeed = env.windSpeed * 0.025;

    for (let i = 0; i < 16; i++) {
      const f = i / 15;
      const age = Math.pow(f, 1.25) * 34.0;
      const pastT = env.time - age;
      sampleTrajectoryAtTime(pastT, tmp);

      const sternX = tmp.x + env.windDir.x * surfDriftSpeed * age;
      const sternZ = tmp.z - sternOffsetZ + env.windDir.y * surfDriftSpeed * age * 0.35;
      const widthScale = 1.0 + 0.12 * Math.sin(pastT * 0.65);
      this.wakePoints[i].set(sternX, sternZ, age, widthScale);
    }
  }

  public dispose(): void {
    // Purely shader-driven wake
  }
}
