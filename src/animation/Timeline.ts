import * as THREE from 'three';
import gsap from 'gsap';
import { DURATION } from '../core/SceneState';
import { sampleOcean } from '../ocean/Waves';

export interface CameraState {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  roll: number;
  shotLabel: string;
}

interface RigKey {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  fov: number;
  roll: number;
}

const SHOT_LABELS: Array<{ until: number; label: string }> = [
  { until: 10.0, label: 'I. STERN CLOSE-UP REVEAL' },
  { until: 20.5, label: 'II. NEARBY BROADSIDE & PROW' },
  { until: 28.0, label: 'III. DECKS & GOLDEN SAILS' },
  { until: 36.0, label: 'IV. THE ROGUE SWELL' },
  { until: 45.1, label: 'V. INTO THE SUNSET' }
];

/**
 * 45-Second Cinema Camera Choreography mixing INTIMATE NEARBY HERO PASSES with
 * MONUMENTAL WIDE FULL-VESSEL VISTAS of the 1.85x Giant First-Rate Flagship:
 *  - 0–10s:   Grand rear sunset reveal gliding RIGHT UP BEHIND the ornate curved 3-tier stern!
 *  - 10–20.5s: Ultra-cinematic low waterline NEARBY flyby (~13m off hull) past all 3 gun decks,
 *              wet oak planks, cannons, anchor, churning bow foam & carved golden lion figurehead!
 *  - 20.5–28s: Nearby elevated bow-quarter sweep overlooking crowded planked decks, longboat,
 *              deck lanterns, capstan & towering 4-tier sunset-lit linen sails!
 *  - 28–36s:   Heroic low bow-on tracking of the giant prow slamming through the Rogue Swell!
 *  - 36–45s:   Grand meditative wide rear-quarter sunset pullback into deep molten dusk!
 */
export class CinematicTimeline {
  private readonly tl: gsap.core.Timeline;
  private readonly rig: RigKey;
  private readonly oceanSample = {
    height: 0,
    dispX: 0,
    dispZ: 0,
    normal: new THREE.Vector3(),
    crestFactor: 0
  };

  constructor() {
    // 0.0s: Grand rear-quarter view establishing giant flagship & sinking sunset orb
    this.rig = {
      px: -34.0,
      py: 18.0,
      pz: -130.0,
      tx: 2.0,
      ty: 31.5,
      tz: -4.0,
      fov: 49.0,
      roll: 0.0
    };

    this.tl = gsap.timeline({ paused: true });

    // 0.0 -> 5.2s: Glide smoothly RIGHT UP BEHIND the sculpted 3-tier curved Baroque stern (NEARBY BACK VIEW!)
    this.tl.to(
      this.rig,
      {
        px: 11.5,
        py: 14.5,
        pz: -73.0,
        tx: 0.0,
        ty: 16.5,
        tz: -34.0,
        fov: 45.5,
        roll: 0.0,
        duration: 5.2,
        ease: 'sine.inOut'
      },
      0.0
    );

    // 5.2 -> 10.0s: Intimate sweep around the starboard-stern quarter revealing the colossal dark-oak hull
    this.tl.to(
      this.rig,
      {
        px: -34.0,
        py: 10.5,
        pz: -46.0,
        tx: -4.0,
        ty: 12.5,
        tz: 2.0,
        fov: 45.5,
        roll: -0.005,
        duration: 4.8,
        ease: 'sine.inOut'
      },
      5.2
    );

    // 10.0 -> 16.5s: ULTRA-CINEMATIC NEARBY LOW WATERLINE GLIDE right beside the 3 stacked gun decks!
    this.tl.to(
      this.rig,
      {
        px: -28.0,
        py: 8.2,
        pz: 26.0,
        tx: -3.0,
        ty: 11.5,
        tz: 18.0,
        fov: 46.5,
        roll: 0.004,
        duration: 6.5,
        ease: 'sine.inOut'
      },
      10.0
    );

    // 16.5 -> 20.8s: Nearby prow & golden lion figurehead close-up slicing through glossy dark sunset swells!
    this.tl.to(
      this.rig,
      {
        px: -27.5,
        py: 12.5,
        pz: 64.0,
        tx: 0.0,
        ty: 13.8,
        tz: 22.0,
        fov: 46.5,
        roll: 0.005,
        duration: 4.3,
        ease: 'sine.inOut'
      },
      16.5
    );

    // 20.8 -> 28.0s: Nearby elevated bow-quarter glide overlooking crowded planked decks, longboat, lanterns & towering sails!
    this.tl.to(
      this.rig,
      {
        px: -48.0,
        py: 26.5,
        pz: 66.0,
        tx: 0.0,
        ty: 18.5,
        tz: 0.0,
        fov: 48.5,
        roll: 0.004,
        duration: 7.2,
        ease: 'sine.inOut'
      },
      20.8
    );

    // 28.0 -> 31.8s: Sweep smoothly ahead of the giant prow for the Rogue Swell surge & sunlit bow spray!
    this.tl.to(
      this.rig,
      {
        px: -68.0,
        py: 15.5,
        pz: 100.0,
        tx: 0.0,
        ty: 26.5,
        tz: 14.0,
        fov: 49.5,
        roll: -0.008,
        duration: 3.8,
        ease: 'sine.inOut'
      },
      28.0
    );

    // 31.8 -> 36.2s: Monumental bow-quarter hold tracking the giant flagship plunging through the swell
    this.tl.to(
      this.rig,
      {
        px: -92.0,
        py: 18.5,
        pz: 46.0,
        tx: 0.0,
        ty: 30.0,
        tz: 10.0,
        fov: 49.5,
        roll: -0.003,
        duration: 4.4,
        ease: 'sine.inOut'
      },
      31.8
    );

    // 36.2 -> 40.6s: Sweeping aft-quarter pullback as deep sunset twilight settles across the sea
    this.tl.to(
      this.rig,
      {
        px: -102.0,
        py: 22.0,
        pz: -70.0,
        tx: 8.0,
        ty: 31.5,
        tz: 10.0,
        fov: 49.0,
        roll: 0.0,
        duration: 4.4,
        ease: 'sine.inOut'
      },
      36.2
    );

    // 40.6 -> 45.0s: Grand rear-quarter sunset finale framing the entire giant ship & glowing stern into dusk!
    this.tl.to(
      this.rig,
      {
        px: -66.0,
        py: 24.5,
        pz: -136.0,
        tx: 16.0,
        ty: 31.5,
        tz: 12.0,
        fov: 48.5,
        roll: 0.0,
        duration: 4.4,
        ease: 'power1.out'
      },
      40.6
    );
  }

  public evaluate(
    time: number,
    shipCoursePos: THREE.Vector3,
    shipActualHeave: number,
    out?: CameraState
  ): CameraState {
    const t = Math.max(0, Math.min(DURATION, time));
    this.tl.time(t);

    const state = out ?? {
      position: new THREE.Vector3(),
      target: new THREE.Vector3(),
      fov: 48,
      roll: 0,
      shotLabel: 'I. STERN CLOSE-UP REVEAL'
    };

    const breathX = Math.sin(t * 0.42) * 0.20;
    const breathY = Math.cos(t * 0.34) * 0.16;
    const heaveFollow = shipActualHeave * 0.28;

    state.position.set(
      shipCoursePos.x + this.rig.px + breathX,
      this.rig.py + breathY + heaveFollow * 0.30,
      shipCoursePos.z + this.rig.pz
    );

    state.target.set(
      shipCoursePos.x + this.rig.tx,
      this.rig.ty + heaveFollow * 0.55,
      shipCoursePos.z + this.rig.tz
    );

    // Strict wave-surface safety clearance
    sampleOcean(state.position.x, state.position.z, t, this.oceanSample);
    const minSafeY = this.oceanSample.height + 3.0;
    if (state.position.y < minSafeY) {
      state.position.y = minSafeY;
    }

    state.fov = this.rig.fov;
    state.roll = this.rig.roll;
    state.shotLabel =
      SHOT_LABELS.find((s) => t < s.until)?.label ?? 'V. INTO THE SUNSET';

    return state;
  }

  public applyToCamera(camera: THREE.PerspectiveCamera, state: CameraState): void {
    camera.position.copy(state.position);
    if (Math.abs(camera.fov - state.fov) > 0.01) {
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(state.target);
    if (Math.abs(state.roll) > 0.0001) {
      camera.rotateZ(state.roll);
    }
  }
}
