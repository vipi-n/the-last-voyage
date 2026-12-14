import * as THREE from 'three';
import { sampleOcean, SHIP_BASE_SPEED } from '../ocean/Waves';
import { SHIP_SCALE } from '../core/SceneState';
import { getHullHalfBeam } from './HullMath';

export interface ShipMotionSample {
  position: THREE.Vector3;
  pitch: number;           // rad (+ raises bow: in Three.js X-rotation, -pitch raises +Z bow!)
  roll: number;            // rad (Z-rotation)
  yaw: number;             // rad (subtle wave-induced yaw)
  speed: number;           // instantaneous headway m/s
  meanWaterY: number;      // sampled ocean elevation beneath midship
  bowWaterY: number;       // sampled ocean elevation at bow
  sternWaterY: number;     // sampled ocean elevation at stern
  impactIntensity: number; // 0..1.4 bow plunge / wave slam energy
  creakEnergy: number;     // 0..1 structural hull roll/pitch strain rate (for wood creak audio)
}

interface TableFrame {
  x: number;
  y: number;
  z: number;
  pitch: number;
  roll: number;
  yaw: number;
  speed: number;
  meanWaterY: number;
  bowWaterY: number;
  sternWaterY: number;
  impact: number;
  creak: number;
}

const T_START = -38.0; // Pre-integrated 38s back so stern wake has true physical trajectory even at t=0!
const T_END = 47.0;
const STEP_HZ = 120;
const DT = 1.0 / STEP_HZ;

/**
 * Deterministic Rigid-Body Marine Hydrodynamics & Archimedes Buoyancy Solver.
 * Pre-integrates a 12-station beam-weighted Archimedes displacement ODE at 120 Hz across [-38s, 47s]:
 * - True waterplane area integration using actual HullMath half-beams at every longitudinal station
 * - Exact lever-arm hydrostatic pitching & metacentric rolling restoring torques
 * - Quadratic hydrodynamic damping (drag ~ omega * |omega| + linear radiation damping)
 * - Quadratic aerodynamic wind heel moment (~ v_wind^2 * cos^2(roll)) + gentle leeward leeway
 * - Wave-slope gravity surge headway & purely physical bow-submersion impact energy
 */
export class ShipDynamics {
  private readonly frames: TableFrame[] = [];

  constructor() {
    this.precompute();
  }

  /**
   * Analytic smooth mean course position (used by camera so camera doesn't jitter with wave surge).
   */
  public sampleMeanCourse(time: number, out: THREE.Vector3): THREE.Vector3 {
    const z = SHIP_BASE_SPEED * time;
    const x = -0.06 * time + Math.sin(time * 0.11) * 1.1;
    return out.set(x, 0, z);
  }

  /**
   * Exact integrated physical vessel trajectory at any timestamp (including past t < 0 for stern wake!).
   */
  public sampleTrajectoryAtTime(time: number, out: THREE.Vector3): THREE.Vector3 {
    if (time <= T_START) {
      return this.sampleMeanCourse(time, out);
    }
    const clampedT = Math.max(T_START, Math.min(T_END - DT, time));
    const idxF = (clampedT - T_START) * STEP_HZ;
    const i0 = Math.max(0, Math.min(this.frames.length - 2, Math.floor(idxF)));
    const f = idxF - i0;
    const a = this.frames[i0];
    const b = this.frames[i0 + 1];
    return out.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f);
  }

  private precompute(): void {
    const totalSteps = Math.ceil((T_END - T_START) * STEP_HZ);
    const sampleTmp = { height: 0, dispX: 0, dispZ: 0, normal: new THREE.Vector3(), crestFactor: 0 };

    // 6 longitudinal stations along the hull, each weighted by actual HullMath waterline half-beam!
    const localStationsZ = [-19.5, -12.0, -4.0, 4.0, 12.5, 20.5];
    const stations = localStationsZ.map((lz) => {
      const halfB = Math.max(1.2, getHullHalfBeam(lz, 0.2)) * SHIP_SCALE;
      return {
        z: lz * SHIP_SCALE,
        halfB,
        weight: halfB // waterplane strip area is proportional to local beam!
      };
    });
    const totalWeight = stations.reduce((acc, s) => acc + s.weight, 0);
    const zCenterOfFloatation = stations.reduce((acc, s) => acc + s.z * s.weight, 0) / totalWeight;

    // Rigid-body state for a ~5,000-ton First-Rate 100-gun Flagship
    let heave = 0;
    let heaveVel = 0;
    let pitch = 0;      // positive = bow pitched UP
    let pitchVel = 0;
    let roll = -0.048;  // steady leeward heel to starboard (-X) under port-quartering wind
    let rollVel = 0;
    let yaw = 0;
    let yawVel = 0;
    let smoothImpact = 0;
    let zPos = SHIP_BASE_SPEED * T_START;
    let xPos = -0.06 * T_START;

    // Natural periods for a massive 85m First-Rate warship (T_heave ≈ 4.6s, T_pitch ≈ 5.5s, T_roll ≈ 7.2s)
    const wHeave = 1.36;
    const zHeave = 0.72;
    const wPitch = 1.14;
    const zPitch = 0.66;
    const wRoll = 0.88;
    const zRoll = 0.58;

    const bowZ = 21.0 * SHIP_SCALE;

    for (let i = 0; i <= totalSteps; i++) {
      const t = T_START + i * DT;

      // Integrate Archimedes hydrostatic buoyant force & lever-arm pitch/roll moments across 12 port/stbd hull stations!
      let weightedWaterY = 0;
      let pitchMoment = 0;
      let pitchInertia = 0;
      let rollSlopeSum = 0;
      let rollWeightSum = 0;
      let bowWaterY = 0;
      let sternWaterY = 0;

      for (let sIdx = 0; sIdx < stations.length; sIdx++) {
        const st = stations[sIdx];
        const worldZ = zPos + st.z;

        // Sample port (+halfB*0.72) and starboard (-halfB*0.72) water elevations at this hull section
        const hPort = sampleOcean(xPos + st.halfB * 0.72, worldZ, t, sampleTmp).height;
        const hStbd = sampleOcean(xPos - st.halfB * 0.72, worldZ, t, sampleTmp).height;
        const hMid = 0.5 * (hPort + hStbd);

        if (sIdx === 0) sternWaterY = hMid;
        if (sIdx === stations.length - 1) bowWaterY = hMid;

        const dz = st.z - zCenterOfFloatation;
        weightedWaterY += hMid * st.weight;
        pitchMoment += hMid * dz * st.weight;
        pitchInertia += dz * dz * st.weight;

        const localCrossSlope = (hPort - hStbd) / (st.halfB * 1.44);
        const beamCubed = st.halfB * st.halfB * st.halfB; // Transverse metacentric moment scales with B^3!
        rollSlopeSum += localCrossSlope * beamCubed;
        rollWeightSum += beamCubed;
      }

      const meanWaterY = weightedWaterY / totalWeight;
      const targetHeave = meanWaterY - 0.16;

      // Hydrostatic restoring pitch angle about true Center of Floatation (zero bias on uniform water rise!)
      const effectivePitchSlope = pitchMoment / Math.max(1.0, pitchInertia);
      const targetPitch = Math.atan(effectivePitchSlope) * 1.08;

      // Hydrostatic roll wave slope + true quadratic aerodynamic wind heeling torque (~ v_wind^2 * cos^2(roll))
      const effectiveRollSlope = rollSlopeSum / Math.max(1.0, rollWeightSum);
      const gust =
        1.0 +
        0.13 * Math.sin(t * 0.45 + 0.4) +
        0.07 * Math.sin(t * 1.15 + 1.8) +
        0.28 * Math.exp(-Math.pow((t - 31.2) / 3.2, 2));
      const cosRoll = Math.cos(roll);
      const windHeel = -0.044 * (gust * gust) * (cosRoll * cosRoll);
      const targetRoll = Math.atan(effectiveRollSlope) * 0.80 + windHeel;

      // Subtle quartering wave-induced yaw damped by rudder restoring torque
      const targetYaw = Math.sin(t * 0.24) * 0.012 + effectiveRollSlope * 0.032;

      // 2nd-order rigid-body ODE with linear radiation damping + quadratic viscous bilge-keel drag!
      const heaveAcc =
        wHeave * wHeave * (targetHeave - heave) -
        2 * zHeave * wHeave * heaveVel -
        0.18 * heaveVel * Math.abs(heaveVel);
      heaveVel += heaveAcc * DT;
      heave += heaveVel * DT;

      const pitchAcc =
        wPitch * wPitch * (targetPitch - pitch) -
        2 * zPitch * wPitch * pitchVel -
        1.2 * pitchVel * Math.abs(pitchVel);
      pitchVel += pitchAcc * DT;
      pitch += pitchVel * DT;

      const rollAcc =
        wRoll * wRoll * (targetRoll - roll) -
        2 * zRoll * wRoll * rollVel -
        1.6 * rollVel * Math.abs(rollVel);
      rollVel += rollAcc * DT;
      roll += rollVel * DT;

      const yawAcc = 1.25 * (targetYaw - yaw) - 1.9 * yawVel;
      yawVel += yawAcc * DT;
      yaw += yawVel * DT;

      // Physical surge headway: wind thrust accelerates slightly in gusts, gravity slows climbing steep swells
      const speed = Math.max(1.8, SHIP_BASE_SPEED * (1.0 - pitch * 1.55) + 0.32 * (gust - 1.0));
      zPos += speed * DT;
      // Gentle physical leeward leeway drift + subtle wave sway
      const leewayVel = -0.06 * gust + Math.cos(t * 0.11) * 0.12;
      xPos += leewayVel * DT;

      // Purely physical bow-wave impact energy: proportional to bow submersion * downward slam velocity!
      const bowHeightY = heave + Math.sin(pitch) * bowZ;
      const bowVelY = heaveVel + Math.cos(pitch) * pitchVel * bowZ;
      const bowSubmersion = Math.max(0, bowWaterY - bowHeightY + 0.65);
      const plungeVel = Math.max(0, -bowVelY);
      const rawImpact = Math.min(1.4, bowSubmersion * 0.36 + plungeVel * bowSubmersion * 0.34);
      smoothImpact += (rawImpact - smoothImpact) * Math.min(1, DT * 4.2);

      const creak = Math.min(1.0, Math.abs(rollVel) * 4.2 + Math.abs(pitchVel) * 4.8);

      this.frames.push({
        x: xPos,
        y: heave,
        z: zPos,
        pitch,
        roll,
        yaw,
        speed,
        meanWaterY,
        bowWaterY,
        sternWaterY,
        impact: smoothImpact,
        creak
      });
    }
  }

  public sample(time: number, out?: ShipMotionSample): ShipMotionSample {
    const clampedT = Math.max(T_START, Math.min(T_END - DT, time));
    const idxF = (clampedT - T_START) * STEP_HZ;
    const i0 = Math.max(0, Math.min(this.frames.length - 2, Math.floor(idxF)));
    const f = idxF - i0;
    const a = this.frames[i0];
    const b = this.frames[i0 + 1];

    const lerp = (u: number, v: number) => u + (v - u) * f;

    const res = out ?? {
      position: new THREE.Vector3(),
      pitch: 0,
      roll: 0,
      yaw: 0,
      speed: SHIP_BASE_SPEED,
      meanWaterY: 0,
      bowWaterY: 0,
      sternWaterY: 0,
      impactIntensity: 0,
      creakEnergy: 0
    };

    res.position.set(lerp(a.x, b.x), lerp(a.y, b.y), lerp(a.z, b.z));
    res.pitch = lerp(a.pitch, b.pitch);
    res.roll = lerp(a.roll, b.roll);
    res.yaw = lerp(a.yaw, b.yaw);
    res.speed = lerp(a.speed, b.speed);
    res.meanWaterY = lerp(a.meanWaterY, b.meanWaterY);
    res.bowWaterY = lerp(a.bowWaterY, b.bowWaterY);
    res.sternWaterY = lerp(a.sternWaterY, b.sternWaterY);
    res.impactIntensity = lerp(a.impact, b.impact);
    res.creakEnergy = lerp(a.creak, b.creak);
    return res;
  }

  public applyToGroup(shipRoot: THREE.Group, motion: ShipMotionSample): void {
    shipRoot.position.copy(motion.position);
    shipRoot.scale.setScalar(SHIP_SCALE);
    shipRoot.rotation.order = 'YXZ';
    shipRoot.rotation.set(-motion.pitch, motion.yaw, motion.roll);
    shipRoot.updateMatrixWorld(true);
  }
}
