import * as THREE from 'three';
import { RiggingBuildResult, YardSpec, StaysailSpec, LateenSpec } from './Rigging';
import { ShipTextureBundle } from '../utils/ProceduralTextures';
import { QualityConfig } from '../core/QualityPresets';
import { EnvironmentState } from '../core/SceneState';

export interface SailsBuildResult {
  group: THREE.Group;
  update: (env: EnvironmentState) => void;
  dispose: () => void;
}

function smoothstepWeight(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a high-subdivision square sail mesh anchored strictly along its yard (v = 0),
 * with curved bottom roach, deep natural belly, and constrained clew corners (v = 1, u = 0/1)
 * plus a vertex attribute `aClothWeight` (x = billow freedom, y = edge flutter, z = phase).
 */
function buildSquareSailGeometry(yard: YardSpec, segX: number, segY: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const clothAttrs: number[] = []; // (billowWeight, flutterWeight, phase)
  const indices: number[] = [];

  const dirX = Math.cos(yard.yaw);
  const dirZ = -Math.sin(yard.yaw);
  // Outward wind-billow normal (perpendicular to yard, pointing forward-starboard into wind flow)
  const normX = Math.sin(yard.yaw);
  const normZ = Math.cos(yard.yaw);

  const headY = yard.center.y - 0.14; // hangs cleanly right beneath yard spar
  const footY = yard.lowerBoundY;
  const height = Math.max(1.5, headY - footY);

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY; // 0 = head tied to yard, 1 = bottom foot
    const halfSpan = THREE.MathUtils.lerp(yard.halfLen * 0.94, yard.footHalfLen * 0.96, v);

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0 = starboard leech, 1 = port leech
      const s = u * 2 - 1; // -1..+1

      // Classic arched bottom roach (lifts bottom center ~11% for authentic sail cut)
      const roachLift = Math.pow(v, 1.8) * (1.0 - s * s) * height * 0.11;
      // Subtle concave leech curvature along vertical side edges
      const leechIn = Math.sin(v * Math.PI) * 0.045;
      const spanPos = s * halfSpan * (1.0 - leechIn);

      // Deep static baseline wind-filled belly (0 at top head, 0 at pinned bottom clews, rich curve in middle!)
      const verticalBelly = Math.sin(Math.pow(v, 0.78) * Math.PI);
      const horizBelly = Math.pow(Math.max(0, 1.0 - s * s), 0.62);
      // Bottom center foot billows forward even while corners are sheeted taut!
      const footBelly = Math.pow(v, 1.3) * (1.0 - s * s) * 0.62;
      const baseBelly = (verticalBelly * horizBelly * 0.88 + footBelly * 0.32) * yard.sailBillow;

      // Subtle vertical seam panel puckering (9 stitched canvas cloths)
      const seamPucker = Math.abs(Math.sin(u * Math.PI * 9.0)) * 0.065 * verticalBelly;

      const px = yard.center.x + dirX * spanPos + normX * (baseBelly + seamPucker);
      const py = headY - v * height + roachLift;
      const pz = yard.center.z + dirZ * spanPos + normZ * (baseBelly + seamPucker);

      positions.push(px, py, pz);
      uvs.push(u, v);

      // Dynamic motion weights:
      // Head (v=0) is ZERO (lashed tightly to yard!).
      // Bottom clew corners (v=1, |s|=1) have subtle elastic give (0.14) while center foot & leech edges fly freely!
      const cornerPin = 1.0 - Math.pow(v, 2.4) * Math.pow(Math.abs(s), 2.8) * 0.86;
      const billowW = Math.sin(Math.pow(v, 0.72) * Math.PI * 0.92) * cornerPin * (0.55 + 0.45 * (1.0 - s * s * 0.45));
      const footFree = Math.pow(v, 1.35) * (1.0 - Math.pow(Math.abs(s), 2.5) * 0.78);
      const leechFree = Math.sin(v * Math.PI) * Math.pow(Math.abs(s), 1.35);
      const flutterW = Math.max(footFree, leechFree) * cornerPin;
      clothAttrs.push(billowW, flutterW, yard.phaseOffset + u * 0.65);
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aCloth', new THREE.Float32BufferAttribute(clothAttrs, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a triangular billowing staysail or lateen sail anchored along edge A->B with sheeted clew C.
 */
function buildTriangularSailGeometry(
  pA: THREE.Vector3,
  pB: THREE.Vector3,
  pC: THREE.Vector3,
  billowDir: THREE.Vector3,
  billowAmt: number,
  phaseOffset: number,
  segs = 20
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const clothAttrs: number[] = [];
  const indices: number[] = [];

  const nDir = billowDir.clone().normalize();
  const pt = new THREE.Vector3();

  // Compute bounding span for straight planar woven-panel UVs (no curved radial UV warping!)
  const minZ = Math.min(pA.z, pB.z, pC.z);
  const maxZ = Math.max(pA.z, pB.z, pC.z);
  const minY = Math.min(pA.y, pB.y, pC.y);
  const maxY = Math.max(pA.y, pB.y, pC.y);
  const spanZ = Math.max(1.0, maxZ - minZ);
  const spanY = Math.max(1.0, maxY - minY);

  for (let iu = 0; iu <= segs; iu++) {
    const u = iu / segs; // 0 = along luff/yard A-B, 1 = clew C
    for (let iv = 0; iv <= segs; iv++) {
      const v = iv / segs; // 0 = A, 1 = B
      // Map unit square smoothly onto triangle (A, B, C) via barycentric interpolation
      const wA = (1 - u) * (1 - v);
      const wB = (1 - u) * v;
      const wC = u;

      pt.set(
        pA.x * wA + pB.x * wB + pC.x * wC,
        pA.y * wA + pB.y * wB + pC.y * wC,
        pA.z * wA + pB.z * wB + pC.z * wC
      );

      // Natural curved roach/hollow along free trailing edges so triangular sails feel like real tensioned fabric!
      const edgeHollow = Math.sin(u * Math.PI) * (1.0 - Math.sin(v * Math.PI) * 0.65) * 0.35;
      const centerMid = new THREE.Vector3().addVectors(pA, pB).add(pC).multiplyScalar(1 / 3);
      pt.lerp(centerMid, edgeHollow * 0.14);

      // Rich organic aerodynamic sail draft (0 along anchored stay/yard u=0 and at clew u=1)
      const draft = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * (0.85 + 0.35 * (1 - u));
      pt.addScaledVector(nDir, draft * billowAmt);

      positions.push(pt.x, pt.y, pt.z);
      uvs.push((pt.z - minZ) / spanZ, 1.0 - (pt.y - minY) / spanY);

      // Strong organic wind billow & free trailing leech/foot flutter while stay luff (u=0) stays locked!
      const stayLock = smoothstepWeight(0.0, 0.14, u);
      const clewPin = 1.0 - Math.pow(u, 3.4) * 0.78;
      const billowW = Math.sin(u * Math.PI * 0.92) * (0.42 + 0.58 * Math.sin(v * Math.PI)) * clewPin;
      const flutterW = stayLock * (0.48 + 0.52 * Math.pow(Math.abs(v - 0.5) * 2.0, 1.2)) * clewPin;
      clothAttrs.push(billowW, flutterW, phaseOffset + v * 0.9);
    }
  }

  for (let iu = 0; iu < segs; iu++) {
    for (let iv = 0; iv < segs; iv++) {
      const a = iu * (segs + 1) + iv;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aCloth', new THREE.Float32BufferAttribute(clothAttrs, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a custom PBR sailcloth material with:
 * - Shared wind-field vertex billowing, traveling ripples, & crisp edge flutter
 * - Warm backlit sunlight transmission (subsurface translucency!) through woven cream canvas
 */
function createSailMaterial(
  textures: ShipTextureBundle,
  sailUniforms: {
    uTime: { value: number };
    uGust: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uCloudBreak: { value: number };
    uSunset: { value: number };
  }
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: textures.sailCanvas.map,
    normalMap: textures.sailCanvas.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: new THREE.Color(0xefe5d2),
    roughness: 0.90,
    metalness: 0.0,
    side: THREE.DoubleSide
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSailTime = sailUniforms.uTime;
    shader.uniforms.uSailGust = sailUniforms.uGust;
    shader.uniforms.uSailSunDir = sailUniforms.uSunDir;
    shader.uniforms.uSailCloudBreak = sailUniforms.uCloudBreak;
    shader.uniforms.uSailSunset = sailUniforms.uSunset;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute vec3 aCloth;
         uniform float uSailTime;
         uniform float uSailGust;
         varying vec3 vSailWorldPos;
         varying vec3 vSailWorldNormal;
         varying float vSailThin;
         varying float vFoldShade;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         float bWN = aCloth.x;
         float fWN = aCloth.y;
         float phN = aCloth.z;

         // Restrained, taut heavy-canvas wind normal modulation (zero rubbery wobbling!)
         float wavePhase1 = uv.x * 8.5 + uv.y * 4.2 - uSailTime * 2.6 * uSailGust + phN * 1.9;
         float edgePhase  = uv.y * 14.0 - uv.x * 7.5 - uSailTime * 7.5 * uSailGust + phN * 2.7;

         float dSlopeX = cos(wavePhase1) * 0.14 * bWN - cos(edgePhase) * 0.08 * fWN;
         float dSlopeY = cos(wavePhase1) * 0.08 * bWN + cos(edgePhase) * 0.12 * fWN;
         objectNormal = normalize(objectNormal + vec3(dSlopeX, dSlopeY, 0.0) * 0.45);`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float bW = aCloth.x;
         float fW = aCloth.y;
         float ph = aCloth.z;

         // Heavy wind-pressurized taut canvas: slow steady gust breath + subtle crisp edge luffing ONLY!
         float gustBreath = (uSailGust - 0.95) * 0.42 + sin(uSailTime * 1.15 + ph) * 0.13;
         float wP1 = uv.x * 8.5 + uv.y * 4.2 - uSailTime * 2.6 * uSailGust + ph * 1.9;
         float eP  = uv.y * 14.0 - uv.x * 7.5 - uSailTime * 7.5 * uSailGust + ph * 2.7;

         float tautRipple = sin(wP1) * 0.075;
         float edgeLuff   = sin(eP) * 0.060 + sin(eP * 1.7 + 1.2) * 0.024;

         float disp = (gustBreath * 0.45 + tautRipple) * bW + edgeLuff * fW;
         transformed += objectNormal * disp;
         transformed.y += max(0.0, gustBreath) * 0.08 * bW;
         vSailThin = clamp(0.42 + 0.58 * bW, 0.2, 1.0);
         // Subtle radial cloth stress creases radiating from taut bottom clew corners!
         float cLeft  = length(uv - vec2(0.0, 1.0));
         float cRight = length(uv - vec2(1.0, 1.0));
         float angL = atan(1.0 - uv.y, max(uv.x, 0.001));
         float angR = atan(1.0 - uv.y, max(1.0 - uv.x, 0.001));
         float creaseL = sin(angL * 14.0) * exp(-cLeft * 3.4);
         float creaseR = sin(angR * 14.0) * exp(-cRight * 3.4);
         vFoldShade = sin(wP1) * 0.26 * bW + sin(eP) * 0.16 * fW + (creaseL + creaseR) * 0.22;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vSailWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vSailWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uSailSunDir;
         uniform float uSailCloudBreak;
         uniform float uSailSunset;
         varying vec3 vSailWorldPos;
         varying vec3 vSailWorldNormal;
         varying float vSailThin;
         varying float vFoldShade;`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Organic cloth tension creases + physically inspired backlit woven linen translucency!
         gl_FragColor.rgb *= (1.0 + clamp(vFoldShade * 0.24, -0.15, 0.15));

         vec3 V_sail = normalize(cameraPosition - vSailWorldPos);
         vec3 N_sail = normalize(vSailWorldNormal);
         if (!gl_FrontFacing) N_sail = -N_sail;

         float wrapBack = max(0.0, dot(-N_sail, uSailSunDir) * 0.55 + 0.45);
         float viewTrans = pow(clamp(dot(V_sail, -uSailSunDir), 0.0001, 1.0), 2.2);
         float sDuskSail = clamp((uSailSunset - 0.50) / 0.50, 0.0, 1.0);
         float duskFade = mix(0.76, 0.48, sDuskSail);
         float transStrength = (0.14 + 0.36 * uSailSunset) * (0.35 + 0.65 * viewTrans) * wrapBack * vSailThin * duskFade;

         vec3 linenGlow = mix(vec3(0.96, 0.58, 0.24), vec3(0.95, 0.32, 0.09), sDuskSail);
         vec3 warmAmbientLift = diffuseColor.rgb * mix(vec3(0.05, 0.035, 0.04), vec3(0.04, 0.02, 0.03), sDuskSail);
         gl_FragColor.rgb += warmAmbientLift + diffuseColor.rgb * linenGlow * transStrength * 0.56;
         #include <dithering_fragment>`
      );
  };

  mat.customProgramCacheKey = () => 'galleon-translucent-sail-v1';
  return mat;
}

export function createShipSails(
  textures: ShipTextureBundle,
  rigging: RiggingBuildResult,
  quality: QualityConfig
): SailsBuildResult {
  const group = new THREE.Group();
  const sailUniforms = {
    uTime: { value: 0 },
    uGust: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.25, 0.85).normalize() },
    uCloudBreak: { value: 0 },
    uSunset: { value: 0 }
  };

  const sailMat = createSailMaterial(textures, sailUniforms);
  const sheetRopeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x746046),
    roughness: 0.92
  });

  // 1. All Square Sails (Fore x3, Main x3, Mizzen Topsail, Spritsail)
  for (const yard of rigging.squareYards) {
    const geom = buildSquareSailGeometry(yard, quality.sailSegX, quality.sailSegY);
    const mesh = new THREE.Mesh(geom, sailMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Clewline / sheet ropes anchoring bottom corners cleanly down to lower yardarm / deck!
    const dirX = Math.cos(yard.yaw);
    const dirZ = -Math.sin(yard.yaw);
    for (const s of [-1, 1] as const) {
      const clewPos = new THREE.Vector3(
        yard.center.x + dirX * (s * yard.footHalfLen * 0.96),
        yard.lowerBoundY,
        yard.center.z + dirZ * (s * yard.footHalfLen * 0.96)
      );
      const anchorPos = new THREE.Vector3(
        clewPos.x * 0.72,
        Math.max(4.6, clewPos.y - 2.6),
        clewPos.z - 2.4
      );
      const vec = new THREE.Vector3().subVectors(anchorPos, clewPos);
      const rope = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, vec.length(), 4),
        sheetRopeMat
      );
      rope.position.lerpVectors(clewPos, anchorPos, 0.5);
      rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.normalize());
      group.add(rope);
    }
  }

  // 2. Iconic 17th-Century Triangular Mizzen Lateen Sail!
  const lateen: LateenSpec = rigging.mizzenLateen;
  const lateenGeom = buildTriangularSailGeometry(
    lateen.yardFore,
    lateen.yardAft,
    lateen.clew,
    new THREE.Vector3(-0.92, 0.12, 0.36), // billows gracefully leeward to starboard!
    2.4,
    4.6,
    24
  );
  const lateenMesh = new THREE.Mesh(lateenGeom, sailMat);
  lateenMesh.castShadow = true;
  lateenMesh.receiveShadow = true;
  group.add(lateenMesh);

  // 3. Three Triangular Staysails / Jibs Riding Strictly Along Forestays & Mainstay!
  rigging.staysails.forEach((st: StaysailSpec) => {
    const g = buildTriangularSailGeometry(
      st.head,
      st.tack,
      st.clew,
      new THREE.Vector3(-0.88, 0.16, 0.44),
      1.75,
      st.phaseOffset,
      20
    );
    const m = new THREE.Mesh(g, sailMat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  const update = (env: EnvironmentState) => {
    sailUniforms.uTime.value = env.time;
    sailUniforms.uGust.value = env.gustFactor;
    sailUniforms.uSunDir.value.copy(env.sunDirection);
    sailUniforms.uCloudBreak.value = env.cloudBreak;
    sailUniforms.uSunset.value = env.sunsetProgress;
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    sailMat.dispose();
    sheetRopeMat.dispose();
  };

  return { group, update, dispose };
}
