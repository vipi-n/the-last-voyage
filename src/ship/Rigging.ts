import * as THREE from 'three';
import { HullBuildResult } from './Hull';
import { getDeckY } from './HullMath';
import { ShipTextureBundle } from '../utils/ProceduralTextures';
import { EnvironmentState } from '../core/SceneState';

export interface YardSpec {
  id: string;
  center: THREE.Vector3;
  halfLen: number;
  yaw: number; // braced angle around Y
  portTip: THREE.Vector3;
  starboardTip: THREE.Vector3;
  lowerBoundY: number; // bottom foot target Y for square sail
  footHalfLen: number;
  sailBillow: number;
  phaseOffset: number;
}

export interface StaysailSpec {
  id: string;
  head: THREE.Vector3;
  tack: THREE.Vector3;
  clew: THREE.Vector3;
  phaseOffset: number;
}

export interface LateenSpec {
  yardFore: THREE.Vector3;
  yardAft: THREE.Vector3;
  clew: THREE.Vector3;
}

export interface RiggingBuildResult {
  group: THREE.Group;
  squareYards: YardSpec[];
  staysails: StaysailSpec[];
  mizzenLateen: LateenSpec;
  update: (env: EnvironmentState, shipSpeed?: number) => void;
}

interface RopeSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
  sag: number;
  isStanding: boolean;
}

/**
 * Computes point along a raked mast centerline at height y.
 */
function mastPoint(baseZ: number, baseY: number, rakeRad: number, y: number): THREE.Vector3 {
  const dy = y - baseY;
  return new THREE.Vector3(0, y, baseZ - Math.sin(rakeRad) * dy);
}

/**
 * Builds a single high-performance merged 3D tube geometry for hundreds of rigging ropes,
 * storing endpoint-clamped vibration & catenary sag weights so anchors NEVER detach!
 */
function buildMergedRopesMesh(
  segments: RopeSegment[],
  material: THREE.Material,
  radialSegs = 4,
  lengthSegs = 6
): THREE.Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const vibWeights: number[] = [];
  const phases: number[] = [];
  const indices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(1, 0, 0);
  const dir = new THREE.Vector3();
  const sideA = new THREE.Vector3();
  const sideB = new THREE.Vector3();
  const center = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  let vertOffset = 0;

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    dir.subVectors(seg.b, seg.a);
    const totalLen = dir.length();
    if (totalLen < 0.05) continue;
    dir.divideScalar(totalLen);

    const ref = Math.abs(dir.y) > 0.92 ? altUp : up;
    sideA.crossVectors(dir, ref).normalize();
    sideB.crossVectors(dir, sideA).normalize();

    const phase = (sIdx * 1.6180339) % 6.28318;

    for (let il = 0; il <= lengthSegs; il++) {
      const t = il / lengthSegs;
      const arch = 4.0 * t * (1.0 - t); // 0 at exact anchor ends, 1 at center!
      center.lerpVectors(seg.a, seg.b, t);
      center.y -= seg.sag * arch;

      for (let ir = 0; ir <= radialSegs; ir++) {
        const ang = (ir / radialSegs) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);

        nrm.set(
          sideA.x * ca + sideB.x * sa,
          sideA.y * ca + sideB.y * sa,
          sideA.z * ca + sideB.z * sa
        );

        positions.push(
          center.x + nrm.x * seg.radius,
          center.y + nrm.y * seg.radius,
          center.z + nrm.z * seg.radius
        );
        normals.push(nrm.x, nrm.y, nrm.z);
        uvs.push(ir / radialSegs, t * totalLen * 0.5);
        vibWeights.push(arch * Math.min(1.0, totalLen * 0.06));
        phases.push(phase);
      }
    }

    const ringStride = radialSegs + 1;
    for (let il = 0; il < lengthSegs; il++) {
      for (let ir = 0; ir < radialSegs; ir++) {
        const i0 = vertOffset + il * ringStride + ir;
        const i1 = i0 + 1;
        const i2 = i0 + ringStride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    vertOffset += (lengthSegs + 1) * ringStride;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aVib', new THREE.Float32BufferAttribute(vibWeights, 1));
  geom.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));
  geom.setIndex(indices);

  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = false; // avoids noisy thin-rope shadow acne while keeping crisp silhouette
  return mesh;
}

/**
 * Adds a wooden mast fighting top (crow's nest) with timber ribs, platform, and protective rail.
 */
function buildFightingTop(radius: number, woodMat: THREE.Material, darkMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();

  // Platform deck with classic rounded forward rim & straight aft edge
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.92, 0.22, 12), woodMat);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Under-support trestletrees & crossbeams
  for (const s of [-0.45, 0.45]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, radius * 1.9), darkMat);
    beam.position.set(s * radius, -0.22, 0);
    g.add(beam);
  }

  // Rim railing around fighting top
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.94, 0.08, 6, 16), darkMat);
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.68;
  g.add(rim);

  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.66, 5), darkMat);
    post.position.set(Math.cos(ang) * radius * 0.94, 0.35, Math.sin(ang) * radius * 0.94);
    g.add(post);
  }
  return g;
}

/**
 * Builds a tapered wooden horizontal yard with octagonal center sling & yardarm cleats.
 */
function buildTaperedYard(halfLen: number, centerRadius: number, woodMat: THREE.Material, ironMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const tipRadius = centerRadius * 0.42;

  for (const side of [1, -1] as const) {
    const halfSpar = new THREE.Mesh(
      new THREE.CylinderGeometry(tipRadius, centerRadius, halfLen, 9),
      woodMat
    );
    halfSpar.rotation.z = side === 1 ? -Math.PI * 0.5 : Math.PI * 0.5;
    halfSpar.position.x = side * halfLen * 0.5;
    halfSpar.castShadow = true;
    g.add(halfSpar);

    // Yardarm iron band
    const band = new THREE.Mesh(new THREE.CylinderGeometry(tipRadius * 1.25, tipRadius * 1.25, 0.14, 8), ironMat);
    band.rotation.z = Math.PI * 0.5;
    band.position.x = side * (halfLen * 0.92);
    g.add(band);
  }

  // Center iron truss sling collar
  const sling = new THREE.Mesh(new THREE.CylinderGeometry(centerRadius * 1.18, centerRadius * 1.18, 0.42, 8), ironMat);
  sling.rotation.z = Math.PI * 0.5;
  g.add(sling);

  return g;
}

/**
 * Builds a fluttering swallowtail crimson/gold masthead pennant driven by shared wind.
 */
function buildPennantMesh(length: number, width: number, colorHex: number, pennantUniforms: { uTime: { value: number }; uGust: { value: number } }): THREE.Mesh {
  const geom = new THREE.PlaneGeometry(length, width, 16, 2);
  // Shift so x = 0 is anchored to masthead truck and pennant streams along -Z/+X downwind
  geom.translate(length * 0.5, 0, 0);

  // Taper to classic forked swallowtail tip
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / length;
    const taper = 1.0 - u * 0.72;
    pos.setY(i, y * taper);
  }
  geom.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: pennantUniforms.uTime,
      uGust: pennantUniforms.uGust,
      uColor: { value: new THREE.Color(colorHex) }
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uGust;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = pow(uv.x, 1.2);
        float snap = sin(uv.x * 9.5 - uTime * 7.8 * uGust) * 0.34 + sin(uv.x * 18.0 - uTime * 13.5 * uGust) * 0.12;
        p.z += snap * w;
        p.y += cos(uv.x * 6.5 - uTime * 5.4 * uGust) * 0.12 * w - 0.10 * w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        // Swallowtail notch cutout at tip
        if (vUv.x > 0.84 && abs(vUv.y - 0.5) < (vUv.x - 0.84) * 1.4) discard;
        // Subtle woven gold cross stripe near hoist
        vec3 col = uColor;
        if (vUv.x < 0.24 && (abs(vUv.y - 0.5) < 0.12 || abs(vUv.x - 0.12) < 0.035)) {
          col = vec3(0.84, 0.67, 0.32);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  return new THREE.Mesh(geom, mat);
}

export function createShipRigging(
  textures: ShipTextureBundle,
  channels: HullBuildResult['channelAnchors']
): RiggingBuildResult {
  const group = new THREE.Group();
  const ropes: RopeSegment[] = [];
  const squareYards: YardSpec[] = [];
  const staysails: StaysailSpec[] = [];
  const pennantMeshes: THREE.Mesh[] = [];

  // Warm weathered spruce/pine spar timber with true longitudinal wood normal map (never flat black sticks!)
  const sparWoodMat = new THREE.MeshStandardMaterial({
    map: textures.sparWood.map,
    normalMap: textures.sparWood.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.sparWood.roughnessMap,
    roughness: 0.74,
    metalness: 0.04
  });

  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: textures.sparWood.map,
    normalMap: textures.sparWood.normalMap,
    color: new THREE.Color(0x6e513a),
    roughness: 0.82,
    metalness: 0.05
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x222427),
    roughness: 0.55,
    metalness: 0.85
  });

  const giltFinialMat = new THREE.MeshStandardMaterial({
    map: textures.bronze.map,
    roughness: 0.32,
    metalness: 0.85
  });

  const blockGeom = new THREE.BoxGeometry(0.16, 0.26, 0.12);

  const ropeUniforms = {
    uTime: { value: 0 },
    uGust: { value: 1.0 }
  };

  const makeRopeMat = (hex: number, rough: number) => {
    const mat = new THREE.MeshStandardMaterial({
      map: textures.rope.map,
      color: new THREE.Color(hex),
      roughness: rough,
      metalness: 0.02
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRopeTime = ropeUniforms.uTime;
      shader.uniforms.uRopeGust = ropeUniforms.uGust;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aVib;
           attribute float aPhase;
           uniform float uRopeTime;
           uniform float uRopeGust;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float strum = sin(uRopeTime * 4.2 + aPhase) * 0.045 + sin(uRopeTime * 11.5 + aPhase * 2.3) * 0.015;
           transformed.x += strum * aVib * uRopeGust;
           transformed.z += cos(uRopeTime * 3.6 + aPhase) * 0.028 * aVib * uRopeGust;`
        );
    };
    mat.customProgramCacheKey = () => `rigging-rope-${hex}`;
    return mat;
  };

  const standingRopeMat = makeRopeMat(0x46392c, 0.94); // weathered dark tarred hemp (never harsh black bars!)
  const runningRopeMat = makeRopeMat(0x766450, 0.90);  // natural bleached hemp cordage

  // Helper to push a rope segment
  const addRope = (a: THREE.Vector3, b: THREE.Vector3, radius: number, sag = 0.08, isStanding = true) => {
    ropes.push({ a: a.clone(), b: b.clone(), radius, sag, isStanding });
  };

  // Braced yard yaw angle (+0.26 rad puts port yardarm slightly aft, starboard slightly forward,
  // filling all sails gracefully under quartering port-aft wind!)
  const braceYaw = 0.25;

  // Define the 3 monumental tapered First-Rate masts carrying 4 towering tiers of sails (with Royal sails!)
  const mastConfigs = [
    {
      key: 'fore' as const,
      z: 13.5,
      baseY: getDeckY(13.5) - 0.5,
      rake: 0.025,
      lowerTopY: 18.2,
      topmastTopY: 29.2,
      truckY: 40.5,
      baseR: 0.54,
      topRadius: 2.15,
      yards: [
        { id: 'fore_course', y: 16.6, halfLen: 8.8, lowerY: 7.5, footHalfLen: 8.3, billow: 2.45, phase: 0.2 },
        { id: 'fore_topsail', y: 27.2, halfLen: 6.8, lowerY: 17.8, footHalfLen: 8.0, billow: 2.05, phase: 1.4 },
        { id: 'fore_topgallant', y: 34.4, halfLen: 4.8, lowerY: 28.0, footHalfLen: 6.1, billow: 1.50, phase: 2.7 },
        { id: 'fore_royal', y: 39.2, halfLen: 3.1, lowerY: 35.0, footHalfLen: 4.1, billow: 1.05, phase: 3.9 }
      ]
    },
    {
      key: 'main' as const,
      z: -1.0,
      baseY: getDeckY(-1.0) - 0.5,
      rake: 0.042,
      lowerTopY: 21.0,
      topmastTopY: 33.8,
      truckY: 46.8,
      baseR: 0.66,
      topRadius: 2.55,
      yards: [
        { id: 'main_course', y: 19.2, halfLen: 10.6, lowerY: 7.9, footHalfLen: 10.0, billow: 2.95, phase: 0.8 },
        { id: 'main_topsail', y: 31.6, halfLen: 8.1, lowerY: 20.4, footHalfLen: 9.5, billow: 2.40, phase: 2.1 },
        { id: 'main_topgallant', y: 39.8, halfLen: 5.6, lowerY: 32.4, footHalfLen: 7.1, billow: 1.70, phase: 3.5 },
        { id: 'main_royal', y: 45.2, halfLen: 3.6, lowerY: 40.4, footHalfLen: 4.8, billow: 1.20, phase: 4.8 }
      ]
    },
    {
      key: 'mizzen' as const,
      z: -14.5,
      baseY: getDeckY(-14.5) - 0.5,
      rake: 0.065,
      lowerTopY: 19.0,
      topmastTopY: 28.4,
      truckY: 36.8,
      baseR: 0.46,
      topRadius: 1.80,
      yards: [
        { id: 'mizzen_topsail', y: 26.8, halfLen: 5.4, lowerY: 19.4, footHalfLen: 6.4, billow: 1.70, phase: 4.1 },
        { id: 'mizzen_topgallant', y: 33.6, halfLen: 3.6, lowerY: 27.4, footHalfLen: 4.6, billow: 1.20, phase: 5.3 }
      ]
    }
  ];

  const mastTopPoints: Record<string, { lower: THREE.Vector3; mid: THREE.Vector3; truck: THREE.Vector3 }> = {};

  for (const mc of mastConfigs) {
    const pBase = mastPoint(mc.z, mc.baseY, mc.rake, mc.baseY);
    const pLowerTop = mastPoint(mc.z, mc.baseY, mc.rake, mc.lowerTopY);
    const pMidTop = mastPoint(mc.z, mc.baseY, mc.rake, mc.topmastTopY);
    const pTruck = mastPoint(mc.z, mc.baseY, mc.rake, mc.truckY);
    mastTopPoints[mc.key] = { lower: pLowerTop, mid: pMidTop, truck: pTruck };

    // 3-section stepped tapered mast (lower mast, doubled topmast, topgallant mast)
    const sections = [
      { a: pBase, b: pLowerTop.clone().add(new THREE.Vector3(0, 1.2, 0)), rBot: mc.baseR, rTop: mc.baseR * 0.72 },
      { a: pLowerTop.clone().add(new THREE.Vector3(0, -0.4, 0.22)), b: pMidTop.clone().add(new THREE.Vector3(0, 0.8, 0.22)), rBot: mc.baseR * 0.62, rTop: mc.baseR * 0.42 },
      { a: pMidTop.clone().add(new THREE.Vector3(0, -0.3, 0.36)), b: pTruck.clone().add(new THREE.Vector3(0, 0, 0.36)), rBot: mc.baseR * 0.36, rTop: mc.baseR * 0.17 }
    ];

    for (const sec of sections) {
      const vec = new THREE.Vector3().subVectors(sec.b, sec.a);
      const len = vec.length();
      const spar = new THREE.Mesh(new THREE.CylinderGeometry(sec.rTop, sec.rBot, len, 12), sparWoodMat);
      spar.position.lerpVectors(sec.a, sec.b, 0.5);
      spar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.clone().normalize());
      spar.castShadow = true;
      spar.receiveShadow = true;
      group.add(spar);
    }

    // Iron mast hoops banding lower mast
    for (let h = 1; h <= 6; h++) {
      const f = h / 7;
      const pHoop = new THREE.Vector3().lerpVectors(pBase, pLowerTop, f);
      const rH = THREE.MathUtils.lerp(mc.baseR, mc.baseR * 0.72, f) * 1.06;
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(rH, rH, 0.14, 10), ironMat);
      hoop.position.copy(pHoop);
      hoop.rotation.x = -mc.rake;
      group.add(hoop);
    }

    // Fighting Top (Crow's Nest) at lower masthead
    const fightTop = buildFightingTop(mc.topRadius, sparWoodMat, darkWoodMat);
    fightTop.position.copy(pLowerTop);
    group.add(fightTop);

    // Topmast Crosstrees (spreading topmast shrouds!)
    for (const cz of [-0.35, 0.35]) {
      const ct = new THREE.Mesh(new THREE.BoxGeometry(mc.topRadius * 1.55, 0.14, 0.16), darkWoodMat);
      ct.position.copy(pMidTop).add(new THREE.Vector3(0, 0, cz));
      group.add(ct);
    }

    // Gilded Masthead Truck Finial & Fluttering Crimson/Gold Swallowtail Pennant!
    const truckBall = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), giltFinialMat);
    truckBall.position.copy(pTruck).add(new THREE.Vector3(0, 0.12, 0.36));
    group.add(truckBall);

    const pennantLen = mc.key === 'main' ? 7.8 : mc.key === 'fore' ? 5.6 : 4.8;
    const pennant = buildPennantMesh(pennantLen, 0.62, 0x8f2219, ropeUniforms);
    pennant.position.copy(pTruck).add(new THREE.Vector3(0, 0.18, 0.36));
    pennant.rotation.y = Math.atan2(-0.94, -0.34);
    pennantMeshes.push(pennant);
    group.add(pennant);

    // Clean, Uncluttered, Historically Grounded Shrouds & Ratlines (delicate realistic cordage thickness!)
    const ch = channels[mc.key];
    for (const side of [1, -1] as const) {
      const baseAnchors = side === 1 ? ch.port : ch.starboard;
      const topAnchors: THREE.Vector3[] = [];
      const topRimY = pLowerTop.y - 0.15;

      // Lower shrouds from hull channel deadeyes up to masthead under fighting top
      for (let i = 0; i < baseAnchors.length; i++) {
        const f = baseAnchors.length > 1 ? i / (baseAnchors.length - 1) - 0.5 : 0;
        const topPt = new THREE.Vector3(
          side * (mc.baseR * 0.9),
          topRimY,
          pLowerTop.z + f * 1.15
        );
        topAnchors.push(topPt);
        addRope(baseAnchors[i], topPt, 0.022, 0.03, true);
      }

      // Clean evenly spaced ratline rungs (authentic climbing spacing without spiderweb clutter!)
      const ratlineRows = mc.key === 'mizzen' ? 7 : 10;
      for (let r = 1; r < ratlineRows; r++) {
        const frac = r / ratlineRows;
        const pStart = new THREE.Vector3().lerpVectors(baseAnchors[0], topAnchors[0], frac);
        const pEnd = new THREE.Vector3().lerpVectors(
          baseAnchors[baseAnchors.length - 1],
          topAnchors[topAnchors.length - 1],
          frac
        );
        addRope(pStart, pEnd, 0.0085, 0.008, true);
      }

      // Upper Topmast Shrouds (3 clean lines per side) + 6 clean upper ratlines
      const upperCount = 3;
      const upperBases: THREE.Vector3[] = [];
      const upperTops: THREE.Vector3[] = [];
      for (let i = 0; i < upperCount; i++) {
        const f = i / (upperCount - 1) - 0.5;
        const bPt = new THREE.Vector3(side * (mc.topRadius * 0.92), pLowerTop.y + 0.12, pLowerTop.z + f * 1.25);
        const tPt = new THREE.Vector3(side * 0.24, pMidTop.y - 0.1, pMidTop.z + f * 0.60);
        upperBases.push(bPt);
        upperTops.push(tPt);
        addRope(bPt, tPt, 0.016, 0.02, true);
      }
      for (let r = 1; r < 6; r++) {
        const frac = r / 6;
        const pStart = new THREE.Vector3().lerpVectors(upperBases[0], upperTops[0], frac);
        const pEnd = new THREE.Vector3().lerpVectors(upperBases[upperCount - 1], upperTops[upperCount - 1], frac);
        addRope(pStart, pEnd, 0.007, 0.006, true);
      }

      // Single clean topgallant shroud & single aft standing backstay
      const crossTip = new THREE.Vector3(side * mc.topRadius * 0.76, pMidTop.y, pMidTop.z);
      addRope(crossTip, pTruck.clone().add(new THREE.Vector3(side * 0.1, -0.4, 0.3)), 0.012, 0.015, true);
      const aftAnchor = baseAnchors[0].clone().add(new THREE.Vector3(0, 0, -1.0));
      addRope(pMidTop.clone().add(new THREE.Vector3(side * 0.18, 0, 0)), aftAnchor, 0.015, 0.12, true);
    }

    // Horizontal Tapered Yards + Clean Essential Yard Lifts (zero cluttered strings crossing sails!)
    for (const yd of mc.yards) {
      const yCenter = mastPoint(mc.z, mc.baseY, mc.rake, yd.y);
      yCenter.z += 0.62;

      const yardMesh = buildTaperedYard(yd.halfLen, 0.14 + yd.halfLen * 0.016, sparWoodMat, ironMat);
      yardMesh.position.copy(yCenter);
      yardMesh.rotation.y = braceYaw;
      group.add(yardMesh);

      const dirX = Math.cos(braceYaw);
      const dirZ = -Math.sin(braceYaw);
      const portTip = new THREE.Vector3(
        yCenter.x + dirX * yd.halfLen,
        yCenter.y,
        yCenter.z + dirZ * yd.halfLen
      );
      const stbdTip = new THREE.Vector3(
        yCenter.x - dirX * yd.halfLen,
        yCenter.y,
        yCenter.z - dirZ * yd.halfLen
      );

      // Clean yard lifts supporting port & starboard yardarms from masthead above + wooden pulley blocks!
      const liftMastY = Math.min(mc.truckY - 0.3, yd.y + Math.max(2.6, yd.halfLen * 0.55));
      const liftMastPt = mastPoint(mc.z, mc.baseY, mc.rake, liftMastY);
      addRope(liftMastPt, portTip, 0.012, 0.06, false);
      addRope(liftMastPt, stbdTip, 0.012, 0.06, false);

      for (const tip of [portTip, stbdTip]) {
        const blk = new THREE.Mesh(blockGeom, darkWoodMat);
        blk.position.copy(tip).add(new THREE.Vector3(0, -0.14, 0));
        group.add(blk);
      }

      squareYards.push({
        id: yd.id,
        center: yCenter,
        halfLen: yd.halfLen,
        yaw: braceYaw,
        portTip,
        starboardTip: stbdTip,
        lowerBoundY: yd.lowerY,
        footHalfLen: yd.footHalfLen,
        sailBillow: yd.billow,
        phaseOffset: yd.phase
      });
    }
  }

  // Bowsprit + Spritsail Yard + Spritsail Topmast (Jackstaff)
  const bowspritStart = new THREE.Vector3(0, 5.4, 21.8);
  const bowspritEnd = new THREE.Vector3(0, 14.4, 38.6);
  const bsVec = new THREE.Vector3().subVectors(bowspritEnd, bowspritStart);
  const bowspritMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.48, bsVec.length(), 10),
    sparWoodMat
  );
  bowspritMesh.position.lerpVectors(bowspritStart, bowspritEnd, 0.5);
  bowspritMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), bsVec.clone().normalize());
  bowspritMesh.castShadow = true;
  group.add(bowspritMesh);

  // Classic 17th-century vertical Spritsail Topmast / Jackstaff near bowsprit tip
  const jackBase = new THREE.Vector3(0, 13.7, 37.3);
  const jackTop = new THREE.Vector3(0, 19.6, 37.3);
  const jackMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.9, 8), sparWoodMat);
  jackMesh.position.lerpVectors(jackBase, jackTop, 0.5);
  group.add(jackMesh);

  const bowPennant = buildPennantMesh(3.8, 0.48, 0x99261b, ropeUniforms);
  bowPennant.position.copy(jackTop);
  bowPennant.rotation.y = Math.atan2(-0.94, -0.34);
  pennantMeshes.push(bowPennant);
  group.add(bowPennant);

  // Spritsail Yard slung beneath bowsprit!
  const spritCenter = new THREE.Vector3(0, 10.75, 32.0);
  const spritHalfLen = 5.1;
  const spritYard = buildTaperedYard(spritHalfLen, 0.15, sparWoodMat, ironMat);
  spritYard.position.copy(spritCenter);
  spritYard.rotation.y = braceYaw * 0.7;
  group.add(spritYard);

  const sDirX = Math.cos(braceYaw * 0.7);
  const sDirZ = -Math.sin(braceYaw * 0.7);
  const spritPort = new THREE.Vector3(sDirX * spritHalfLen, spritCenter.y, spritCenter.z + sDirZ * spritHalfLen);
  const spritStbd = new THREE.Vector3(-sDirX * spritHalfLen, spritCenter.y, spritCenter.z - sDirZ * spritHalfLen);

  // Clean bobstay & spritsail lifts
  addRope(new THREE.Vector3(0, 2.2, 26.2), new THREE.Vector3(0, 10.6, 31.8), 0.032, 0.04, true);
  addRope(jackTop, spritPort, 0.011, 0.06, false);
  addRope(jackTop, spritStbd, 0.011, 0.06, false);

  squareYards.push({
    id: 'spritsail',
    center: spritCenter,
    halfLen: spritHalfLen,
    yaw: braceYaw * 0.7,
    portTip: spritPort,
    starboardTip: spritStbd,
    lowerBoundY: 5.8,
    footHalfLen: 4.7,
    sailBillow: 1.55,
    phaseOffset: 5.0
  });

  // Iconic 17th-Century Angled Mizzen Lateen Yard!
  const lateenFore = new THREE.Vector3(-0.42, 11.4, -7.8);
  const lateenAft = new THREE.Vector3(-0.42, 25.0, -22.8);
  const lateenVec = new THREE.Vector3().subVectors(lateenAft, lateenFore);
  const lateenYard = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.22, lateenVec.length(), 9),
    sparWoodMat
  );
  lateenYard.position.lerpVectors(lateenFore, lateenAft, 0.5);
  lateenYard.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lateenVec.clone().normalize());
  lateenYard.castShadow = true;
  group.add(lateenYard);

  // Lateen yard halyards, vang & sheet anchoring to poop taffrail
  addRope(mastTopPoints.mizzen.mid, lateenAft, 0.024, 0.14, false);
  addRope(mastTopPoints.mizzen.lower, new THREE.Vector3(-0.42, 17.6, -14.6), 0.032, 0.05, false);
  addRope(lateenAft, new THREE.Vector3(2.4, 9.6, -21.2), 0.02, 0.28, false);
  addRope(lateenAft, new THREE.Vector3(-2.4, 9.6, -21.2), 0.02, 0.28, false);

  const mizzenLateen: LateenSpec = {
    yardFore: lateenFore,
    yardAft: lateenAft,
    clew: new THREE.Vector3(-1.35, 11.1, -21.5)
  };
  addRope(mizzenLateen.clew, new THREE.Vector3(-1.5, 9.6, -22.1), 0.022, 0.05, false);

  // Clean essential longitudinal standing stays (slim realistic hawser diameters!)
  const bowStayA = new THREE.Vector3(0, 9.8, 30.2);
  const bowStayB = new THREE.Vector3(0, 12.6, 35.4);
  const bowStayC = new THREE.Vector3(0, 14.3, 38.4);

  addRope(mastTopPoints.fore.lower, bowStayA, 0.038, 0.14, true);
  addRope(mastTopPoints.fore.mid, bowStayB, 0.026, 0.18, true);
  addRope(mastTopPoints.fore.truck, bowStayC, 0.018, 0.22, true);

  addRope(mastTopPoints.main.lower, new THREE.Vector3(0, 7.6, 17.8), 0.044, 0.18, true);
  addRope(mastTopPoints.main.mid, mastTopPoints.fore.lower.clone().add(new THREE.Vector3(0, 0.4, 0)), 0.026, 0.16, true);
  addRope(mastTopPoints.main.truck, mastTopPoints.fore.mid.clone().add(new THREE.Vector3(0, 0.3, 0)), 0.018, 0.18, true);

  addRope(mastTopPoints.mizzen.lower, new THREE.Vector3(0, 8.2, -1.0), 0.032, 0.12, true);
  addRope(mastTopPoints.mizzen.mid, mastTopPoints.main.lower.clone().add(new THREE.Vector3(0, 0.5, 0)), 0.022, 0.14, true);

  // Define 3 Graceful Triangular Staysails / Jibs Riding Strictly Along the Real Stays!
  staysails.push(
    {
      id: 'jib',
      head: mastTopPoints.fore.mid.clone().lerp(bowStayB, 0.12),
      tack: bowStayB.clone().lerp(mastTopPoints.fore.mid, 0.08),
      clew: new THREE.Vector3(-2.6, 12.2, 23.4),
      phaseOffset: 1.1
    },
    {
      id: 'fore_staysail',
      head: mastTopPoints.fore.lower.clone().lerp(bowStayA, 0.10),
      tack: bowStayA.clone().lerp(mastTopPoints.fore.lower, 0.06),
      clew: new THREE.Vector3(-2.4, 9.6, 18.8),
      phaseOffset: 2.3
    },
    {
      id: 'main_topmast_staysail',
      head: mastTopPoints.main.mid.clone().lerp(mastTopPoints.fore.lower, 0.08),
      tack: mastTopPoints.fore.lower.clone().lerp(mastTopPoints.main.mid, 0.12),
      clew: new THREE.Vector3(-2.6, 19.6, 4.8),
      phaseOffset: 3.7
    }
  );

  // Anchor every staysail clew with a delicate running sheet rope to the deck / fighting top
  addRope(staysails[0].clew, new THREE.Vector3(-3.4, 6.4, 18.0), 0.012, 0.12, false);
  addRope(staysails[1].clew, new THREE.Vector3(-3.6, 6.2, 14.5), 0.012, 0.10, false);
  addRope(staysails[2].clew, new THREE.Vector3(-2.0, 17.5, -1.0), 0.012, 0.12, false);

  // Build just 2 ultra-fast merged rope meshes (standing + running rigging)
  const standingSegments = ropes.filter((r) => r.isStanding);
  const runningSegments = ropes.filter((r) => !r.isStanding);

  group.add(buildMergedRopesMesh(standingSegments, standingRopeMat, 4, 6));
  group.add(buildMergedRopesMesh(runningSegments, runningRopeMat, 4, 6));

  const update = (env: EnvironmentState, shipSpeed = 3.4) => {
    ropeUniforms.uTime.value = env.time;
    ropeUniforms.uGust.value = env.gustFactor;
    // Align every masthead pennant strictly along true APPARENT wind (v_true_wind - v_ship)!
    const appX = env.windDir.x * env.windSpeed;
    const appZ = env.windDir.y * env.windSpeed - shipSpeed;
    const appYaw = Math.atan2(-appZ, appX);
    for (let i = 0; i < pennantMeshes.length; i++) {
      pennantMeshes[i].rotation.y = appYaw;
    }
  };

  return {
    group,
    squareYards,
    staysails,
    mizzenLateen,
    update
  };
}
