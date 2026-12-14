import * as THREE from 'three';
import {
  HULL_Z_STERN,
  HULL_Z_BOW,
  getKeelY,
  getSheerY,
  getHullHalfBeam,
  getHullPoint,
  getDeckY
} from './HullMath';
import { ShipTextureBundle } from '../utils/ProceduralTextures';
import { SeededRandom } from '../core/SeededRandom';

export interface HullBuildResult {
  group: THREE.Group;
  sternLanternGroup: THREE.Group;
  lanternLocalPos: THREE.Vector3;
  channelAnchors: {
    fore: { port: THREE.Vector3[]; starboard: THREE.Vector3[] };
    main: { port: THREE.Vector3[]; starboard: THREE.Vector3[] };
    mizzen: { port: THREE.Vector3[]; starboard: THREE.Vector3[] };
  };
  update: (
    time: number,
    rollAngle: number,
    pitchAngle: number,
    bowWaterY: number,
    sternWaterY: number,
    sunsetProgress: number,
    shipSpeed?: number,
    windDir?: THREE.Vector2,
    windSpeed?: number
  ) => void;
}

/**
 * Injects world-space dynamic wet-waterline darkening & glossy sheen into MeshStandardMaterial
 * so the dark oak hull looks drenched and glistening near the waves.
 */
function applyWetWaterlineShader(
  mat: THREE.MeshStandardMaterial,
  wetUniforms: {
    uTime: { value: number };
    uBowWaterY: { value: number };
    uSternWaterY: { value: number };
    uShipZ: { value: number };
  }
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetTime = wetUniforms.uTime;
    shader.uniforms.uBowWaterY = wetUniforms.uBowWaterY;
    shader.uniforms.uSternWaterY = wetUniforms.uSternWaterY;
    shader.uniforms.uShipZ = wetUniforms.uShipZ;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vHullWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vHullWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWetTime;
         uniform float uBowWaterY;
         uniform float uSternWaterY;
         uniform float uShipZ;
         varying vec3 vHullWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float alongFrac = clamp((vHullWorldPos.z - (uShipZ - 38.0)) / 78.0, 0.0, 1.0);
         float realWaveY = mix(uSternWaterY, uBowWaterY, alongFrac);
         float lapRipple = sin(vHullWorldPos.z * 0.18 - uWetTime * 2.2) * 0.24 + cos(vHullWorldPos.z * 0.45 + uWetTime * 1.5) * 0.14;
         float wetH = vHullWorldPos.y - (realWaveY + lapRipple);
         float wetMask = 1.0 - smoothstep(-0.20, 3.80, wetH);
         // Darken soaked oak planking in lockstep with real bow-to-stern wave elevation!
         diffuseColor.rgb *= mix(1.0, 0.46, wetMask);
         float deepSub = 1.0 - smoothstep(-2.4, 0.35, wetH);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.76, 0.72), deepSub * 0.38);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float alongFracR = clamp((vHullWorldPos.z - (uShipZ - 38.0)) / 78.0, 0.0, 1.0);
         float realWaveYR = mix(uSternWaterY, uBowWaterY, alongFracR);
         float wLapR = sin(vHullWorldPos.z * 0.18 - uWetTime * 2.2) * 0.24 + cos(vHullWorldPos.z * 0.45 + uWetTime * 1.5) * 0.14;
         float wetMaskR = 1.0 - smoothstep(-0.15, 3.40, vHullWorldPos.y - (realWaveYR + wLapR));
         roughnessFactor = mix(roughnessFactor, 0.13, wetMaskR * 0.90);`
      );
  };
  mat.customProgramCacheKey = () => 'galleon-wet-oak-v2';
}

/**
 * Builds the custom triangulated curved outer + inner displacement hull shell
 * following longitudinal plank courses with authentic tumblehome & sheer.
 */
function buildLoftedHullGeometry(): THREE.BufferGeometry {
  const segZ = 56;
  const segV = 26;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Build both port (+1) and starboard (-1) exterior shells
  for (const side of [1, -1] as const) {
    const baseVertex = positions.length / 3;

    for (let iz = 0; iz <= segZ; iz++) {
      const u = iz / segZ;
      const z = HULL_Z_STERN + u * (HULL_Z_BOW - HULL_Z_STERN);
      const keelY = getKeelY(z);
      const sheerY = getSheerY(z);

      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV;
        const y = keelY + v * (sheerY - keelY);
        const pt = getHullPoint(z, y, side);

        positions.push(pt.x, pt.y, pt.z);
        // Smooth sheer-following continuous plank strake UVs (planks NEVER bend sharply at deck steps!)
        const smoothSheer = 0.75 * Math.pow((u - 0.54) / 0.46, 2) + (u < 0.30 ? (0.30 - u) * 1.9 : 0);
        const plankV = (y - smoothSheer + 5.0) / 4.2;
        uvs.push(u * 4.4, plankV);
      }
    }

    for (let iz = 0; iz < segZ; iz++) {
      for (let iv = 0; iv < segV; iv++) {
        const a = baseVertex + iz * (segV + 1) + iv;
        const b = a + 1;
        const c = a + (segV + 1);
        const d = c + 1;
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  // Thick timber gunwale cap & inner bulwark wall above deck so ship feels massively built
  const wallThick = 0.42;
  for (const side of [1, -1] as const) {
    const baseVertex = positions.length / 3;
    for (let iz = 0; iz <= segZ; iz++) {
      const u = iz / segZ;
      const z = HULL_Z_STERN + u * (HULL_Z_BOW - HULL_Z_STERN);
      const deckY = getDeckY(z) - 0.15;
      const sheerY = getSheerY(z);

      const outerTop = getHullPoint(z, sheerY, side);
      const innerTop = {
        x: side * Math.max(0.05, Math.abs(outerTop.x) - wallThick),
        y: sheerY,
        z: outerTop.z
      };
      const innerBot = {
        x: side * Math.max(0.05, getHullHalfBeam(z, deckY) - wallThick),
        y: deckY,
        z: getHullPoint(z, deckY, side).z
      };

      positions.push(outerTop.x, outerTop.y, outerTop.z);
      uvs.push(u * 4.2, 0.0);
      positions.push(innerTop.x, innerTop.y, innerTop.z);
      uvs.push(u * 4.2, 0.14);
      positions.push(innerBot.x, innerBot.y, innerBot.z);
      uvs.push(u * 4.2, 0.55);
    }

    for (let iz = 0; iz < segZ; iz++) {
      for (let k = 0; k < 2; k++) {
        const a = baseVertex + iz * 3 + k;
        const b = a + 1;
        const c = a + 3;
        const d = c + 1;
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  // Curved Stern Transom closure (connects port and starboard at z = HULL_Z_STERN)
  {
    const baseVertex = positions.length / 3;
    const z = HULL_Z_STERN;
    const keelY = getKeelY(z);
    const sheerY = getSheerY(z);
    const cols = 12;
    const rows = 20;

    for (let ir = 0; ir <= rows; ir++) {
      const v = ir / rows;
      const y = keelY + v * (sheerY - keelY);
      const ptPort = getHullPoint(z, y, 1);
      const halfB = Math.abs(ptPort.x);

      for (let ic = 0; ic <= cols; ic++) {
        const fx = (ic / cols) * 2 - 1; // -1..+1
        // Gentle aft-convex camber across stern transom
        const camberZ = -Math.cos(fx * Math.PI * 0.5) * 0.58;
        positions.push(fx * halfB, y, ptPort.z + camberZ);
        uvs.push((fx * 0.5 + 0.5) * 1.6, v * 2.0);
      }
    }

    for (let ir = 0; ir < rows; ir++) {
      for (let ic = 0; ic < cols; ic++) {
        const a = baseVertex + ir * (cols + 1) + ic;
        const b = a + 1;
        const c = a + (cols + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds protruding curved horizontal oak wales (heavy rubbing strakes hugging the hull).
 */
function buildHullWales(material: THREE.Material, giltMat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const waleConfigs = [
    { yBase: 1.05, thickness: 0.14, height: 0.28, isGilt: false }, // Main lower rubbing strake
    { yBase: 2.38, thickness: 0.13, height: 0.24, isGilt: false }, // Middle wale between gun decks
    { yBase: 3.74, thickness: 0.11, height: 0.20, isGilt: false }, // Upper sheer wale
    { yBase: 4.55, thickness: 0.08, height: 0.12, isGilt: true }   // Authentic 17th-century gilded sheer molding!
  ];

  const steps = 48;
  for (const cfg of waleConfigs) {
    for (const side of [1, -1] as const) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const z = HULL_Z_STERN + 0.2 + u * (HULL_Z_BOW - HULL_Z_STERN - 0.5);
        const sheerLift = 0.85 * Math.pow((u - 0.54) / 0.46, 2) + (u < 0.3 ? (0.3 - u) * 2.2 : 0);
        const y = cfg.isGilt
          ? getSheerY(z) - 0.14
          : Math.min(getSheerY(z) - 0.35, cfg.yBase + sheerLift);
        const p = getHullPoint(z, y, side);
        pts.push(new THREE.Vector3(p.x + side * (cfg.thickness * 0.35), p.y, p.z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeom = new THREE.TubeGeometry(curve, 52, cfg.height * 0.48, 4, false);
      const mesh = new THREE.Mesh(tubeGeom, cfg.isGilt ? giltMat : material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return group;
}

/**
 * Builds keel, cutwater stempost, sweeping beakhead with gilded headrails, sternpost, and rudder.
 */
function buildKeelBowAndRudder(
  darkOakMat: THREE.Material,
  bronzeMat: THREE.Material,
  ironMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();

  // Main bottom keel beam
  const keelGeom = new THREE.BoxGeometry(0.68, 0.95, 36.5);
  const keel = new THREE.Mesh(keelGeom, darkOakMat);
  keel.position.set(0, -4.95, 0.2);
  group.add(keel);

  // Curved sweeping stempost / cutwater rising up to beakhead
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -4.8, 17.0),
    new THREE.Vector3(0, -2.5, 22.8),
    new THREE.Vector3(0, 0.8, 25.4),
    new THREE.Vector3(0, 3.8, 28.1),
    new THREE.Vector3(0, 5.5, 31.2)
  ]);
  const stemMesh = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 28, 0.36, 7, false), darkOakMat);
  stemMesh.castShadow = true;
  group.add(stemMesh);

  // Beakhead timber platform & grated deck projecting ahead of forecastle
  const beakLen = 6.2;
  const beakPlatform = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, beakLen), darkOakMat);
  beakPlatform.position.set(0, 5.05, 27.1);
  beakPlatform.rotation.x = -0.14;
  beakPlatform.castShadow = true;
  group.add(beakPlatform);

  // Sweeping gilded headrails flanking the beakhead (signature 17th-century silhouette!)
  for (const side of [1, -1] as const) {
    for (let railIdx = 0; railIdx < 2; railIdx++) {
      const yOff = railIdx * 0.72;
      const railCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 3.1, 5.4 + yOff, 22.8),
        new THREE.Vector3(side * 1.9, 5.3 + yOff * 0.9, 25.8),
        new THREE.Vector3(side * 0.95, 5.55 + yOff * 0.75, 28.8),
        new THREE.Vector3(side * 0.28, 5.75 + yOff * 0.5, 31.0)
      ]);
      const railMesh = new THREE.Mesh(
        new THREE.TubeGeometry(railCurve, 20, railIdx === 1 ? 0.11 : 0.09, 6, false),
        railIdx === 1 ? bronzeMat : darkOakMat
      );
      railMesh.castShadow = true;
      group.add(railMesh);
    }

    // Carved bronze trailboard scroll along bow cheek
    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 3.4, 4.1, 21.8),
      new THREE.Vector3(side * 2.0, 4.45, 24.8),
      new THREE.Vector3(side * 0.75, 4.8, 28.4)
    ]);
    const scrollMesh = new THREE.Mesh(new THREE.TubeGeometry(scrollCurve, 16, 0.14, 6, false), bronzeMat);
    group.add(scrollMesh);
  }

  // Sculpted Gilded Lion Figurehead at the prow tip (multi-part heraldic carving)
  const fig = new THREE.Group();
  fig.position.set(0, 5.65, 31.35);
  fig.rotation.x = 0.24;

  // Muscular torso & chest scroll
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.25, 6, 12), bronzeMat);
  torso.rotation.x = Math.PI * 0.42;
  torso.position.set(0, 0.15, 0.35);
  fig.add(torso);

  // Flowing sculpted mane (ring of carved bronze tufts)
  const maneCore = new THREE.Mesh(new THREE.SphereGeometry(0.54, 12, 10), bronzeMat);
  maneCore.scale.set(0.92, 1.05, 1.18);
  maneCore.position.set(0, 0.52, 1.02);
  fig.add(maneCore);

  // Lion head & proud muzzle
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), bronzeMat);
  head.scale.set(0.88, 0.94, 1.28);
  head.position.set(0, 0.62, 1.46);
  fig.add(head);

  // Crown crest
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.26, 7), bronzeMat);
  crown.position.set(0, 0.96, 1.42);
  fig.add(crown);

  // Raised heraldic forepaws gripping shield scroll
  for (const side of [1, -1] as const) {
    const paw = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.65, 5, 8), bronzeMat);
    paw.position.set(side * 0.30, 0.12, 1.18);
    paw.rotation.x = 1.05;
    paw.rotation.z = side * 0.18;
    fig.add(paw);
  }

  // Aft sternpost & sculpted tapered oak rudder tucked cleanly under the curved counter
  const sternPost = new THREE.Mesh(new THREE.BoxGeometry(0.58, 9.8, 0.68), darkOakMat);
  sternPost.position.set(0, -0.2, -21.35);
  sternPost.rotation.x = 0.16;
  group.add(sternPost);

  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.4, 1.45), darkOakMat);
  rudder.position.set(0, -2.3, -22.12);
  rudder.rotation.x = 0.16;
  group.add(rudder);

  for (let i = 0; i < 4; i++) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 1.65), ironMat);
    strap.position.set(0, -4.3 + i * 1.32, -21.90 + i * 0.20);
    group.add(strap);
  }

  group.add(fig);
  return group;
}

/**
 * Builds 28 recessed broadside gunports (2 decks × 7 per side) with hinged crimson-lined
 * open port lids, hanging lanyard ropes, and protruding weathered bronze cannon muzzles!
 */
function buildGunportsAndBroadsides(
  darkOakMat: THREE.Material,
  redWoodMat: THREE.Material,
  cannonMat: THREE.Material,
  ropeMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const rng = new SeededRandom(1688);

  // Three full broadside gun decks (46 guns -> unmistakable GIANT 100-gun First-Rate Ship-of-the-Line!)
  const deckRows = [
    { yBase: 1.18, zList: [-15.2, -11.4, -7.6, -3.8, 0.0, 3.8, 7.6, 11.4, 15.2], scale: 1.02 }, // Lower 32-pdr battery
    { yBase: 2.38, zList: [-13.6, -9.8, -6.0, -2.2, 1.6, 5.4, 9.2, 13.0], scale: 0.92 },        // Middle 24-pdr battery
    { yBase: 3.52, zList: [-12.0, -7.8, -3.6, 0.6, 4.8, 9.0, 13.2], scale: 0.80 }               // Upper 12-pdr battery
  ];

  // Authentic slim recessed port coaming & tapered blackened-bronze naval cannon with reinforcing rings & bore
  const frameGeom = new THREE.BoxGeometry(0.20, 0.86, 0.86);
  const darkRecessGeom = new THREE.BoxGeometry(0.22, 0.68, 0.68);
  const lidGeom = new THREE.BoxGeometry(0.09, 0.76, 0.76);
  const hingeGeom = new THREE.BoxGeometry(0.03, 0.52, 0.06);
  const barrelGeom = new THREE.CylinderGeometry(0.095, 0.145, 1.48, 12);
  barrelGeom.rotateZ(Math.PI * 0.5);
  const boreGeom = new THREE.CylinderGeometry(0.062, 0.062, 0.06, 10);
  boreGeom.rotateZ(Math.PI * 0.5);
  const reinforceRingGeom = new THREE.TorusGeometry(0.125, 0.022, 6, 12);
  reinforceRingGeom.rotateY(Math.PI * 0.5);
  const muzzleRingGeom = new THREE.TorusGeometry(0.115, 0.026, 6, 12);
  muzzleRingGeom.rotateY(Math.PI * 0.5);
  const giltBossGeom = new THREE.SphereGeometry(0.09, 7, 6);
  const lanyardGeom = new THREE.CylinderGeometry(0.014, 0.014, 0.64, 5);

  const darkHoleMat = new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 0.96 });
  const ironHingeMat = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.54, metalness: 0.86 });
  const giltAccentMat = new THREE.MeshStandardMaterial({ color: 0xb88b3a, roughness: 0.36, metalness: 0.82 });

  for (const row of deckRows) {
    for (const z of row.zList) {
      const u = (z - HULL_Z_STERN) / (HULL_Z_BOW - HULL_Z_STERN);
      const sheerLift = 0.82 * Math.pow((u - 0.54) / 0.46, 2) + (u < 0.3 ? (0.3 - u) * 2.1 : 0);
      const y = row.yBase + sheerLift;

      for (const side of [1, -1] as const) {
        const pt = getHullPoint(z, y, side);
        const ptUp = getHullPoint(z, y + 0.5, side);
        const ptFwd = getHullPoint(z + 0.5, y, side);

        const tUp = new THREE.Vector3(ptUp.x - pt.x, ptUp.y - pt.y, ptUp.z - pt.z).normalize();
        const tFwd = new THREE.Vector3(ptFwd.x - pt.x, ptFwd.y - pt.y, ptFwd.z - pt.z).normalize();
        const normal = new THREE.Vector3().crossVectors(tUp, tFwd).normalize();
        if (normal.x * side < 0) normal.negate();

        const portGroup = new THREE.Group();
        portGroup.position.set(pt.x, pt.y, pt.z);
        const mat4 = new THREE.Matrix4().makeBasis(
          normal,
          tUp,
          new THREE.Vector3().crossVectors(normal, tUp).normalize()
        );
        portGroup.quaternion.setFromRotationMatrix(mat4);
        portGroup.scale.setScalar(row.scale);

        const frame = new THREE.Mesh(frameGeom, darkOakMat);
        frame.position.x = -0.02;
        portGroup.add(frame);

        const hole = new THREE.Mesh(darkRecessGeom, darkHoleMat);
        hole.position.x = 0.01;
        portGroup.add(hole);

        // Hinged open port lid angled clearly outward above port with dark crimson underside + forged iron strap hinges
        const lidPivot = new THREE.Group();
        lidPivot.position.set(0.10, 0.40, 0);
        lidPivot.rotation.z = -1.12 + rng.range(-0.10, 0.08);
        const lid = new THREE.Mesh(lidGeom, redWoodMat);
        lid.position.set(0.05, -0.37, 0);
        lid.castShadow = true;
        lidPivot.add(lid);
        for (const hz of [-0.22, 0.22]) {
          const hinge = new THREE.Mesh(hingeGeom, ironHingeMat);
          hinge.position.set(0.10, -0.34, hz);
          lidPivot.add(hinge);
        }
        portGroup.add(lidPivot);

        // Twin raising lanyard ropes running from port lid rings back into hull upper ports
        for (const lz of [-0.20, 0.20]) {
          const lanyard = new THREE.Mesh(lanyardGeom, ropeMat);
          lanyard.position.set(0.27, 0.53, lz);
          lanyard.rotation.z = 0.68;
          portGroup.add(lanyard);
        }

        // Gilded 17th-century ornamental rosette wreath crowning upper battery gunports
        if (row.scale < 0.95) {
          const boss = new THREE.Mesh(giltBossGeom, giltAccentMat);
          boss.scale.set(0.45, 1.0, 1.0);
          boss.position.set(0.10, 0.64, 0);
          portGroup.add(boss);
        }

        // Oxidized dark cast-iron / blackened-bronze naval cannon barrel with recessed bore shadow
        const barrel = new THREE.Mesh(barrelGeom, cannonMat);
        barrel.position.set(0.42, -0.04, 0);
        barrel.rotation.z = 0.03 + rng.range(-0.02, 0.02);
        barrel.castShadow = true;
        portGroup.add(barrel);

        const bore = new THREE.Mesh(boreGeom, darkHoleMat);
        bore.position.set(1.16, -0.02, 0);
        portGroup.add(bore);

        const ringMid = new THREE.Mesh(reinforceRingGeom, cannonMat);
        ringMid.position.set(0.55, -0.03, 0);
        portGroup.add(ringMid);

        const muzzleRing = new THREE.Mesh(muzzleRingGeom, cannonMat);
        muzzleRing.position.set(1.12, -0.02, 0);
        portGroup.add(muzzleRing);

        group.add(portGroup);
      }
    }
  }

  return group;
}

/**
 * Builds a museum-grade, curved, tapered 17th-century Royal Ship-of-the-Line Sterncastle:
 * - Graceful convex-curved raked transom with authentic inward tumblehome (ZERO flat boxes!)
 * - 3 harmonious arched panoramic window galleries hugging the exact curved stern contour
 * - Sweeping curved gilded cornices & arch-sheer moldings wrapping smoothly around stern corners
 * - Sculpted carved oak baroque taffrail gable arch (no giant round coin medallion!)
 * - Integrated curved wrap-around quarter galleries with domed oak cupolas
 * - 3 slender wrought-bronze hexagonal admiralty lanterns on graceful curved swan-neck irons
 * - Long flowing weathered burgundy-and-gold stern pennant on raked ensign staff
 */
function buildSterncastle(
  darkOakMat: THREE.Material,
  bronzeMat: THREE.Material,
  windowMat: THREE.Material
): {
  group: THREE.Group;
  lanternGroup: THREE.Group;
  lanternCenter: THREE.Vector3;
  ensignUniforms: { uTime: { value: number } };
  sternEnsign: THREE.Mesh;
  swingingCages: THREE.Group[];
} {
  const group = new THREE.Group();
  const zStern = HULL_Z_STERN;

  // Helper evaluating exact curved transom point (x, y, z) at height y and normalized span fx in [-1..+1]
  // Follows exact hull half-beam + gentle elliptical convex aft camber + upward center arch-sheer!
  const sternSurfacePt = (y: number, fx: number, zOut = 0.0, archLift = 0.24): THREE.Vector3 => {
    const edge = getHullPoint(zStern, Math.min(y, 10.2), 1);
    const halfB = Math.abs(edge.x) * (y > 9.4 ? Math.max(0.76, 1.0 - (y - 9.4) * 0.08) : 1.0);
    const camberZ = -Math.cos(fx * Math.PI * 0.5) * 0.62;
    const archY = Math.cos(fx * Math.PI * 0.5) * archLift;
    return new THREE.Vector3(fx * halfB, y + archY, edge.z + camberZ - zOut);
  };

  // Helper to build a sleek curved horizontal oak or gilded molding bar hugging the stern curve
  // AND wrapping cleanly forward onto the port & starboard quarter flanks!
  const addCurvedSternMolding = (
    y: number,
    radius: number,
    zOut: number,
    archLift: number,
    mat: THREE.Material,
    wrapForward = 2.6
  ) => {
    const pts: THREE.Vector3[] = [];
    // Port flank wrap-in
    if (wrapForward > 0) {
      const pWrap = getHullPoint(zStern + wrapForward, Math.min(y, 9.9), 1);
      pts.push(new THREE.Vector3(pWrap.x + 0.14, y - 0.08, pWrap.z));
    }
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const fx = 1.0 - (i / segs) * 2.0; // +1 (port) -> -1 (starboard)
      pts.push(sternSurfacePt(y, fx, zOut, archLift));
    }
    // Starboard flank wrap-in
    if (wrapForward > 0) {
      const sWrap = getHullPoint(zStern + wrapForward, Math.min(y, 9.9), -1);
      pts.push(new THREE.Vector3(sWrap.x - 0.14, y - 0.08, sWrap.z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, radius, 6, false), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // 1. Curved Lower Counter Moldings & Subtle Dark-Oak Stern-Chaser Ports (y = 2.2 .. 4.1)
  addCurvedSternMolding(3.95, 0.13, 0.12, 0.18, darkOakMat, 3.2);
  addCurvedSternMolding(4.14, 0.065, 0.18, 0.18, bronzeMat, 3.0);

  const sternHoleMat = new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 0.96 });
  const sternCannonMat = new THREE.MeshStandardMaterial({ color: 0x342d25, roughness: 0.44, metalness: 0.80 });
  for (const fx of [-0.42, 0.42]) {
    const p = sternSurfacePt(2.85, fx, 0.05, 0.10);
    const portG = new THREE.Group();
    portG.position.copy(p);
    portG.rotation.y = -fx * 0.24;
    portG.rotation.x = 0.16;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.72, 0.18), darkOakMat);
    portG.add(frame);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.54, 0.22), sternHoleMat);
    hole.position.z = -0.02;
    portG.add(hole);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.15, 10), sternCannonMat);
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, -0.02, -0.35);
    portG.add(barrel);
    group.add(portG);
  }

  // 2. THREE Harmonious Curved Panoramic Window Galleries (true Ship-of-the-Line stern cathedral!)
  const tiers = [
    { y: 4.88, height: 1.18, winCount: 6, archLift: 0.20, zOut: 0.10 }, // Lower wardroom gallery
    { y: 6.52, height: 1.38, winCount: 6, archLift: 0.26, zOut: 0.14 }, // Grand Admiral's Great Cabin
    { y: 8.22, height: 1.16, winCount: 5, archLift: 0.30, zOut: 0.12 }  // Upper Poop Cabin Gallery
  ];

  for (const tier of tiers) {
    // Sleek curved oak sill & delicate gilded lower fascia rail wrapping cleanly into the hull sides
    addCurvedSternMolding(tier.y - tier.height * 0.54, 0.15, tier.zOut + 0.12, tier.archLift, darkOakMat, 3.6);
    addCurvedSternMolding(tier.y - tier.height * 0.50, 0.055, tier.zOut + 0.25, tier.archLift, bronzeMat, 3.5);
    // Upper curved eyebrow cornice above every window tier
    addCurvedSternMolding(tier.y + tier.height * 0.54, 0.12, tier.zOut + 0.14, tier.archLift, darkOakMat, 3.6);
    addCurvedSternMolding(tier.y + tier.height * 0.58, 0.052, tier.zOut + 0.22, tier.archLift, bronzeMat, 3.4);

    // Delicate open-work curved gallery balustrade only along the Grand Admiral's walk (middle tier)
    if (tier.y > 6.0 && tier.y < 7.0) {
      addCurvedSternMolding(tier.y - tier.height * 0.52 + 0.42, 0.042, tier.zOut + 0.36, tier.archLift, bronzeMat, 2.2);
      const bCount = 14;
      for (let b = 0; b <= bCount; b++) {
        const fx = -0.88 + (b / bCount) * 1.76;
        const bp = sternSurfacePt(tier.y - tier.height * 0.52 + 0.20, fx, tier.zOut + 0.34, tier.archLift);
        const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.40, 6), bronzeMat);
        bal.position.copy(bp);
        group.add(bal);
      }
    }

    // Panoramic curved leaded-glass windows fitted snugly along the convex transom
    const spanFx = 0.86;
    const edgePt = getHullPoint(zStern, tier.y, 1);
    const totalArcW = Math.abs(edgePt.x) * 2.0 * spanFx;
    const winW = (totalArcW / tier.winCount) * 0.80;

    for (let i = 0; i < tier.winCount; i++) {
      const fx = -spanFx + ((i + 0.5) / tier.winCount) * (spanFx * 2.0);
      const p = sternSurfacePt(tier.y, fx, tier.zOut + 0.04, tier.archLift);
      const yaw = Math.PI - fx * 0.34;

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(winW, tier.height * 0.82), windowMat);
      pane.position.copy(p);
      pane.rotation.order = 'YXZ';
      pane.rotation.y = yaw;
      pane.rotation.x = 0.18;
      group.add(pane);

      // Subtle dark-oak mullion arch frame crowning each tall window
      const arch = new THREE.Mesh(new THREE.TorusGeometry(winW * 0.46, 0.042, 6, 12, Math.PI), bronzeMat);
      arch.position.copy(p).add(new THREE.Vector3(0, tier.height * 0.34, -0.04));
      arch.rotation.y = yaw;
      group.add(arch);
    }

    // Slender fluted dark-oak & bronze pilasters separating every window bay
    for (let i = 0; i <= tier.winCount; i++) {
      const fx = -spanFx + (i / tier.winCount) * (spanFx * 2.0);
      const p = sternSurfacePt(tier.y, fx, tier.zOut + 0.08, tier.archLift);
      const isOuter = i === 0 || i === tier.winCount;
      const pil = new THREE.Mesh(
        new THREE.BoxGeometry(isOuter ? 0.22 : 0.13, tier.height + 0.10, isOuter ? 0.24 : 0.16),
        isOuter ? darkOakMat : bronzeMat
      );
      pil.position.copy(p);
      pil.rotation.y = -fx * 0.34;
      pil.rotation.x = 0.18;
      group.add(pil);
    }
  }

  // 3. Sculpted Carved Baroque Taffrail Arch Wall (graceful sweeping cathedral gable — NO flat gold coin!)
  const taffSegs = 20;
  const taffPos: number[] = [];
  const taffIdx: number[] = [];
  for (let i = 0; i <= taffSegs; i++) {
    const fx = -1.0 + (i / taffSegs) * 2.0; // -1..+1
    const basePt = sternSurfacePt(8.88, fx * 0.94, 0.10, 0.28);
    // Graceful Baroque double-ogee / curved crest silhouette peaking cleanly at centerline
    const archCrest = Math.pow(Math.cos(fx * Math.PI * 0.5), 1.35) * 1.48 + 0.22 * Math.cos(fx * Math.PI * 1.5);
    const topPt = sternSurfacePt(9.05 + Math.max(0.12, archCrest), fx * 0.88, 0.14, 0.20);
    taffPos.push(basePt.x, basePt.y, basePt.z);
    taffPos.push(topPt.x, topPt.y, topPt.z);
  }
  for (let i = 0; i < taffSegs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    taffIdx.push(a, c, b, b, c, d);
  }
  const taffGeom = new THREE.BufferGeometry();
  taffGeom.setAttribute('position', new THREE.Float32BufferAttribute(taffPos, 3));
  taffGeom.setIndex(taffIdx);
  taffGeom.computeVertexNormals();
  const taffWall = new THREE.Mesh(taffGeom, darkOakMat);
  taffWall.material = darkOakMat.clone();
  (taffWall.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  taffWall.castShadow = true;
  group.add(taffWall);

  // Sweeping gilded crown arch molding outlining the sculpted taffrail gable
  const crownPts: THREE.Vector3[] = [];
  for (let i = 0; i <= taffSegs; i++) {
    const fx = -1.0 + (i / taffSegs) * 2.0;
    const archCrest = Math.pow(Math.cos(fx * Math.PI * 0.5), 1.35) * 1.48 + 0.22 * Math.cos(fx * Math.PI * 1.5);
    crownPts.push(sternSurfacePt(9.08 + Math.max(0.12, archCrest), fx * 0.88, 0.18, 0.20));
  }
  const crownCurve = new THREE.CatmullRomCurve3(crownPts);
  const crownRail = new THREE.Mesh(new THREE.TubeGeometry(crownCurve, 32, 0.13, 8, false), bronzeMat);
  crownRail.castShadow = true;
  group.add(crownRail);

  // Subtle carved gilded heraldic shield & volute scrolls set cleanly INTO the dark-oak taffrail gable
  const crestPt = sternSurfacePt(9.72, 0.0, 0.22, 0.18);
  const shield = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.88, 6), bronzeMat);
  shield.scale.set(1.0, 1.0, 0.30);
  shield.rotation.x = Math.PI;
  shield.position.copy(crestPt);
  group.add(shield);

  for (const side of [-1, 1] as const) {
    const scCurve = new THREE.CatmullRomCurve3([
      sternSurfacePt(9.55, side * 0.16, 0.22, 0.20),
      sternSurfacePt(9.95, side * 0.36, 0.22, 0.20),
      sternSurfacePt(9.45, side * 0.62, 0.20, 0.22)
    ]);
    const scroll = new THREE.Mesh(new THREE.TubeGeometry(scCurve, 14, 0.065, 6, false), bronzeMat);
    group.add(scroll);
  }

  // 4. Seamless Wrap-Around Curved Quarter Galleries (blending smoothly into both stern corners!)
  for (const side of [1, -1] as const) {
    const qg = new THREE.Group();
    const pMid = getHullPoint(-19.5, 6.6, side);
    qg.position.set(pMid.x + side * 0.16, 6.6, pMid.z - 0.15);
    qg.rotation.y = side * -0.18;
    qg.rotation.z = side * 0.16;

    // Tapered sculptural curved oak gallery bay (not a flat box!)
    const qBody = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.56, 4.35, 10), darkOakMat);
    qBody.scale.set(0.55, 1.0, 2.55);
    qBody.castShadow = true;
    qg.add(qBody);

    // Graceful domed baroque cupola roof & tapered carved drop-finial beneath
    const qRoof = new THREE.Mesh(new THREE.SphereGeometry(0.66, 12, 8), darkOakMat);
    qRoof.scale.set(0.56, 0.95, 2.50);
    qRoof.position.y = 2.25;
    qg.add(qRoof);

    const qFinial = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.85, 8), darkOakMat);
    qFinial.scale.set(0.54, 1.0, 2.35);
    qFinial.rotation.x = Math.PI;
    qFinial.position.y = -3.05;
    qg.add(qFinial);

    // 3 matching tiers of slender leaded side-gallery windows
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const wPane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.82), windowMat);
        wPane.position.set(side * 0.37, -1.25 + r * 1.25, -0.85 + c * 0.85);
        wPane.rotation.y = side * Math.PI * 0.5;
        qg.add(wPane);
      }
    }
    for (let c = 0; c <= 3; c++) {
      const qPil = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.9, 0.08), bronzeMat);
      qPil.position.set(side * 0.38, 0.0, -1.28 + c * 0.85);
      qg.add(qPil);
    }
    group.add(qg);
  }

  // 5. Three Elegant Slender Hexagonal Admiralty Stern Lanterns on Rigidly Bolted Curved Swan-Neck Brackets!
  // Only the hanging lantern cages sway physically like damped plumb pendulums — brackets stay bolted solid!
  const taffTopPt = sternSurfacePt(10.65, 0.0, 0.25, 0.18);
  const lanternGroup = new THREE.Group();
  const lanternCenter = new THREE.Vector3(0, taffTopPt.y + 0.95, taffTopPt.z - 0.38);
  lanternGroup.position.copy(lanternCenter);

  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffd588,
    emissive: 0xff9830,
    emissiveIntensity: 3.1,
    roughness: 0.22,
    metalness: 0.1
  });

  const lanternSpecs = [
    { x: 0, y: 0.52, z: -0.22, scale: 1.15 },
    { x: -1.85, y: -0.05, z: 0.18, scale: 0.84 },
    { x: 1.85, y: -0.05, z: 0.18, scale: 0.84 }
  ];

  const swingingCages: THREE.Group[] = [];

  for (const ls of lanternSpecs) {
    const lMount = new THREE.Group();
    lMount.position.set(ls.x, ls.y, ls.z);
    lMount.scale.setScalar(ls.scale);

    // Rigid forged S-curved swan-neck iron bracket bolted directly into the stern transom!
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -1.25, 0.72),
      new THREE.Vector3(0, -1.05, 0.22),
      new THREE.Vector3(0, -0.68, 0.0)
    ]);
    const bracket = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 10, 0.048, 6, false), bronzeMat);
    lMount.add(bracket);

    // Pivoted lantern cage (pivots from base gimbal ring so it never detaches from the bracket!)
    const cage = new THREE.Group();
    cage.position.set(0, -0.62, 0);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.92, 6), lanternGlassMat);
    glass.position.y = 0.62;
    cage.add(glass);

    const cupola = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.56, 6), bronzeMat);
    cupola.position.y = 1.32;
    cage.add(cupola);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), bronzeMat);
    finial.position.y = 1.64;
    cage.add(finial);

    const baseCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.34, 6), bronzeMat);
    baseCap.rotation.x = Math.PI;
    baseCap.position.y = 0.0;
    cage.add(baseCap);

    for (let m = 0; m < 6; m++) {
      const ang = (m / 6) * Math.PI * 2;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.96, 4), bronzeMat);
      bar.position.set(Math.cos(ang) * 0.29, 0.62, Math.sin(ang) * 0.29);
      cage.add(bar);
    }

    lMount.add(cage);
    swingingCages.push(cage);
    lanternGroup.add(lMount);
  }
  group.add(lanternGroup);

  // 6. Raked Poop Ensign Staff + Graceful Flowing Weathered Deep-Burgundy Royal Swallowtail Banner!
  const staffBase = new THREE.Vector3(0, 9.8, taffTopPt.z + 0.55);
  const staffTip = new THREE.Vector3(0, 15.6, taffTopPt.z - 2.35);
  const staffVec = new THREE.Vector3().subVectors(staffTip, staffBase);
  const ensignStaff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, staffVec.length(), 8), darkOakMat);
  ensignStaff.position.lerpVectors(staffBase, staffTip, 0.5);
  ensignStaff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), staffVec.clone().normalize());
  group.add(ensignStaff);

  const staffFinial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), bronzeMat);
  staffFinial.position.copy(staffTip);
  group.add(staffFinial);

  // Graceful tapered flowing weathered burgundy & antique-gold maritime banner (NOT a flat red/white square!)
  const ensignGeom = new THREE.PlaneGeometry(5.6, 1.55, 22, 6);
  ensignGeom.translate(2.8, -0.78, 0);
  const ePos = ensignGeom.attributes.position;
  for (let i = 0; i < ePos.count; i++) {
    const x = ePos.getX(i);
    const y = ePos.getY(i);
    const u = x / 5.6;
    ePos.setY(i, y * (1.0 - u * 0.42));
  }
  ensignGeom.computeVertexNormals();

  const ensignUniforms = { uTime: { value: 0 } };
  const ensignMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: ensignUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = pow(uv.x, 1.2);
        float wv = sin(uv.x * 8.5 - uTime * 6.4) * 0.42 + sin(uv.x * 16.5 + uv.y * 3.5 - uTime * 11.0) * 0.14;
        p.z += wv * w;
        p.y += cos(uv.x * 5.0 - uTime * 4.2) * 0.18 * w - 0.16 * w;
        vWave = cos(uv.x * 8.5 - uTime * 6.4) * w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vWave;
      void main() {
        // Elegant swallowtail fork notch at tip
        if (vUv.x > 0.80 && abs(vUv.y - 0.5) < (vUv.x - 0.80) * 1.45) discard;
        // Rich weathered burgundy velvet + subtle antique gold edge trim (blends organically with sunset!)
        vec3 burgundy = vec3(0.42, 0.075, 0.085);
        vec3 agedGold = vec3(0.76, 0.54, 0.22);
        bool isTrim = vUv.y < 0.08 || vUv.y > 0.92;
        bool isFleur = length((vUv - vec2(0.16, 0.50)) * vec2(2.6, 1.0)) < 0.14;
        vec3 col = (isTrim || isFleur) ? agedGold : burgundy;
        float shade = (0.72 + 0.28 * (0.5 + 0.5 * vWave)) * (0.85 + 0.15 * (1.0 - vUv.x));
        gl_FragColor = vec4(col * shade, 1.0);
      }
    `
  });
  const sternEnsign = new THREE.Mesh(ensignGeom, ensignMat);
  sternEnsign.position.copy(staffTip).add(new THREE.Vector3(0, -0.10, 0.06));
  sternEnsign.rotation.y = Math.atan2(-0.94, -0.34);
  group.add(sternEnsign);

  return { group, lanternGroup, lanternCenter, ensignUniforms, sternEnsign, swingingCages };
}

/**
 * Builds projecting wooden chainplate channels along both sides of the hull
 * where the lower shrouds anchor cleanly to the ship's structure.
 */
function buildChainplateChannels(
  darkOakMat: THREE.Material,
  ironMat: THREE.Material
): {
  group: THREE.Group;
  anchors: HullBuildResult['channelAnchors'];
} {
  const group = new THREE.Group();
  const anchors: HullBuildResult['channelAnchors'] = {
    fore: { port: [], starboard: [] },
    main: { port: [], starboard: [] },
    mizzen: { port: [], starboard: [] }
  };

  const stations: Array<{
    key: 'fore' | 'main' | 'mizzen';
    zCenter: number;
    length: number;
    shroudCount: number;
  }> = [
    { key: 'fore', zCenter: 12.6, length: 4.4, shroudCount: 4 },
    { key: 'main', zCenter: -2.0, length: 5.2, shroudCount: 5 },
    { key: 'mizzen', zCenter: -15.2, length: 3.2, shroudCount: 3 }
  ];

  for (const st of stations) {
    const yCh = getDeckY(st.zCenter) + 0.55;
    for (const side of [1, -1] as const) {
      const pt = getHullPoint(st.zCenter, yCh, side);
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, st.length), darkOakMat);
      board.position.set(pt.x + side * 0.36, yCh, st.zCenter);
      board.castShadow = true;
      group.add(board);

      const targetList = side === 1 ? anchors[st.key].port : anchors[st.key].starboard;
      for (let i = 0; i < st.shroudCount; i++) {
        const f = st.shroudCount > 1 ? i / (st.shroudCount - 1) - 0.5 : 0;
        const zA = st.zCenter + f * (st.length - 0.6);
        const ptA = getHullPoint(zA, yCh, side);
        const xA = ptA.x + side * 0.68;

        // Deadeye & iron chainplate strap running down hull planking
        const deadeye = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 8), darkOakMat);
        deadeye.rotation.z = Math.PI * 0.5;
        deadeye.position.set(xA, yCh + 0.16, zA);
        group.add(deadeye);

        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.35, 0.08), ironMat);
        strap.position.set(ptA.x + side * 0.16, yCh - 0.65, zA);
        group.add(strap);

        targetList.push(new THREE.Vector3(xA, yCh + 0.22, zA));
      }
    }
  }

  return { group, anchors };
}

export function createShipHull(textures: ShipTextureBundle): HullBuildResult {
  const group = new THREE.Group();
  const wetUniforms = {
    uTime: { value: 0 },
    uBowWaterY: { value: 0 },
    uSternWaterY: { value: 0 },
    uShipZ: { value: 0 }
  };

  // Aged dark-oak exterior hull material with true Sobel tangent-space normal map & glossy wet waterline!
  const hullOakMat = new THREE.MeshStandardMaterial({
    map: textures.hullPlanks.map,
    normalMap: textures.hullPlanks.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.hullPlanks.roughnessMap,
    roughness: 0.82,
    metalness: 0.05,
    side: THREE.DoubleSide
  });
  applyWetWaterlineShader(hullOakMat, wetUniforms);

  // Darker tarred oak for wales, keel, gunport frames, and trim
  const darkOakMat = new THREE.MeshStandardMaterial({
    map: textures.hullPlanks.map,
    normalMap: textures.hullPlanks.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: new THREE.Color(0x523a29),
    roughness: 0.78,
    metalness: 0.06
  });
  applyWetWaterlineShader(darkOakMat, wetUniforms);

  // Authentic 17th-century crimson-ochre gunport lid interior paint
  const redWoodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6e231c),
    roughness: 0.78,
    metalness: 0.05
  });

  // Weathered antique bronze & gilt carvings with crisp normal map
  const bronzeMat = new THREE.MeshStandardMaterial({
    map: textures.bronze.map,
    normalMap: textures.bronze.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.bronze.roughnessMap,
    roughness: 0.38,
    metalness: 0.82
  });

  // Forged dark wrought iron for straps & fittings
  const ironMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x232528),
    roughness: 0.56,
    metalness: 0.85
  });

  // Oxidized dark blackened-bronze / gunmetal naval cannon barrels (authentic historical ordnance!)
  const cannonMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x3a3228),
    roughness: 0.42,
    metalness: 0.82
  });

  const ropeMat = new THREE.MeshStandardMaterial({
    map: textures.rope.map,
    normalMap: textures.rope.normalMap,
    roughness: 0.92,
    metalness: 0.0
  });

  // Realistic dark glossy leaded glass stern windows (reflects sunset sky + subtle warm cabin glow!)
  const sternWindowMat = new THREE.MeshStandardMaterial({
    map: textures.sternWindow.map,
    emissiveMap: textures.sternWindow.emissiveMap,
    roughnessMap: textures.sternWindow.roughnessMap,
    emissive: new THREE.Color(0xf09a3e),
    emissiveIntensity: 0.62,
    roughness: 0.16,
    metalness: 0.36
  });

  // 1. Main lofted displacement hull shell
  const hullMesh = new THREE.Mesh(buildLoftedHullGeometry(), hullOakMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  group.add(hullMesh);

  // 2. Curved rubbing wales + gilded 17th-century sheer molding rail
  group.add(buildHullWales(darkOakMat, bronzeMat));

  // 3. Keel, stempost, beakhead, headrails, carved lion figurehead, sternpost & rudder
  group.add(buildKeelBowAndRudder(darkOakMat, bronzeMat, ironMat));

  // 4. 28 open broadside gunports + red lids + blackened-bronze cannons
  group.add(buildGunportsAndBroadsides(darkOakMat, redWoodMat, cannonMat, ropeMat));

  // 5. Multi-tiered sterncastle, quarter galleries, glowing windows & swinging stern lanterns
  const stern = buildSterncastle(darkOakMat, bronzeMat, sternWindowMat);
  group.add(stern.group);

  // 6. Chainplate channels for shroud attachments
  const channels = buildChainplateChannels(darkOakMat, ironMat);
  group.add(channels.group);

  // True physical secondary dynamics:
  // - Wet oak waterline tracks actual instantaneous bow/stern wave heights
  // - Stern ensign streams strictly along true apparent wind (v_true_wind - v_ship)
  // - Admiralty lantern cages sway subtly in gimbal mounts while iron brackets stay rigidly bolted!
  const update = (
    time: number,
    rollAngle: number,
    pitchAngle: number,
    bowWaterY: number,
    sternWaterY: number,
    sunsetProgress: number,
    shipSpeed = 3.4,
    windDir?: THREE.Vector2,
    windSpeed = 13.8
  ) => {
    wetUniforms.uTime.value = time;
    wetUniforms.uBowWaterY.value = bowWaterY;
    wetUniforms.uSternWaterY.value = sternWaterY;
    wetUniforms.uShipZ.value = group.parent ? group.parent.position.z : 0;
    stern.ensignUniforms.uTime.value = time;

    // Align stern banner to physical APPARENT wind vector (v_wind - v_ship)
    if (windDir) {
      const appX = windDir.x * windSpeed;
      const appZ = windDir.y * windSpeed - shipSpeed;
      stern.sternEnsign.rotation.y = Math.atan2(-appZ, appX);
    }

    // Subtle damped pendulum gimbal sway on lantern cages only (brackets remain rigidly attached!)
    for (let i = 0; i < stern.swingingCages.length; i++) {
      const ph = i * 1.1;
      stern.swingingCages[i].rotation.z = -rollAngle * 0.22 + Math.sin(time * 2.4 + ph) * 0.022;
      stern.swingingCages[i].rotation.x = -pitchAngle * 0.18 + Math.cos(time * 1.9 + ph) * 0.016;
    }

    const candleFlicker = 0.94 + 0.06 * Math.sin(time * 8.4) * Math.cos(time * 3.7);
    sternWindowMat.emissiveIntensity = (0.75 + 0.95 * sunsetProgress) * candleFlicker;
  };

  return {
    group,
    sternLanternGroup: stern.lanternGroup,
    lanternLocalPos: stern.lanternCenter.clone(),
    channelAnchors: channels.anchors,
    update
  };
}
