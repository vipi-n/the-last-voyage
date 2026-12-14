import * as THREE from 'three';
import { getDeckY, getHullHalfBeam, getHullPoint } from './HullMath';
import { ShipTextureBundle } from '../utils/ProceduralTextures';
import { SeededRandom } from '../core/SeededRandom';

/**
 * Builds a curved planked deck surface spanning [zStart, zEnd] cleanly fitted to the inner hull beam.
 */
function buildCurvedDeckSurface(
  zStart: number,
  zEnd: number,
  inset: number,
  material: THREE.Material
): THREE.Mesh {
  const segZ = 18;
  const segX = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const fz = iz / segZ;
    const z = zStart + fz * (zEnd - zStart);
    const baseY = getDeckY(z);
    const pt = getHullPoint(z, baseY, 1);
    const halfW = Math.max(0.25, Math.abs(pt.x) - inset);

    for (let ix = 0; ix <= segX; ix++) {
      const fx = (ix / segX) * 2 - 1; // -1..+1
      // Authentic subtle deck camber (crowning upward toward centerline for drainage)
      const camber = (1.0 - fx * fx) * 0.16;
      positions.push(fx * halfW, baseY + camber, pt.z);
      uvs.push(fz * (Math.abs(zEnd - zStart) / 6.0), (fx * 0.5 + 0.5) * 2.4);
    }
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/**
 * Builds an ornate turned-baluster railing across a deck break or gunwale edge.
 */
function buildTransverseRail(
  z: number,
  y: number,
  xLeft: number,
  xRight: number,
  woodMat: THREE.Material,
  bronzeMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const span = xRight - xLeft;
  if (span < 0.4) return g;

  const railH = 1.02;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(span, 0.11, 0.15), woodMat);
  topBar.position.set((xLeft + xRight) * 0.5, y + railH, z);
  topBar.castShadow = true;
  g.add(topBar);

  const botBar = new THREE.Mesh(new THREE.BoxGeometry(span, 0.09, 0.13), woodMat);
  botBar.position.set((xLeft + xRight) * 0.5, y + 0.12, z);
  g.add(botBar);

  const count = Math.max(3, Math.floor(span / 0.42));
  const balGeom = new THREE.CylinderGeometry(0.032, 0.045, railH - 0.14, 6);
  for (let i = 0; i <= count; i++) {
    const x = xLeft + (i / count) * span;
    const isPost = i === 0 || i === count;
    const post = new THREE.Mesh(
      isPost ? new THREE.BoxGeometry(0.14, railH + 0.08, 0.14) : balGeom,
      woodMat
    );
    post.position.set(x, y + railH * 0.52, z);
    g.add(post);

    if (isPost) {
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), bronzeMat);
      finial.position.set(x, y + railH + 0.14, z);
      g.add(finial);
    }
  }
  return g;
}

/**
 * Builds stepped wooden companionway stairs with stringers & handrails between two deck levels.
 */
function buildCompanionwayStairs(
  x: number,
  zLow: number,
  yLow: number,
  zHigh: number,
  yHigh: number,
  woodMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  const steps = 8;
  const width = 1.08;
  const dz = zHigh - zLow;
  const dy = yHigh - yLow;

  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps;
    const tread = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, 0.28), woodMat);
    tread.position.set(x, yLow + dy * f, zLow + dz * f);
    tread.castShadow = true;
    tread.receiveShadow = true;
    g.add(tread);
  }

  // Side stringers & handrails
  const len = Math.hypot(dz, dy);
  const angle = Math.atan2(dy, dz);
  for (const s of [-1, 1] as const) {
    const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.22, len), woodMat);
    stringer.position.set(x + s * (width * 0.52), (yLow + yHigh) * 0.5, (zLow + zHigh) * 0.5);
    stringer.rotation.x = -angle;
    g.add(stringer);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), woodMat);
    rail.position.set(x + s * (width * 0.52), (yLow + yHigh) * 0.5 + 0.85, (zLow + zHigh) * 0.5);
    rail.rotation.x = -angle;
    g.add(rail);
  }
  return g;
}

/**
 * Builds a wooden naval deck cannon on a stepped gun carriage with wheels & bronze barrel.
 */
function buildDeckCannon(
  woodMat: THREE.Material,
  bronzeMat: THREE.Material,
  ironMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // Stepped wooden carriage cheeks
  for (const s of [-1, 1] as const) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.14), woodMat);
    cheek.position.set(0, 0.34, s * 0.26);
    cheek.castShadow = true;
    g.add(cheek);

    // Front & rear wooden truck wheels
    for (const wx of [-0.38, 0.38]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.10, 10), ironMat);
      wheel.rotation.x = Math.PI * 0.5;
      wheel.position.set(wx, 0.16, s * 0.34);
      g.add(wheel);
    }
  }

  // Transom axle blocks
  const axle = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.18, 0.55), woodMat);
  axle.position.set(0, 0.22, 0);
  g.add(axle);

  // Tapered bronze cannon barrel + cascabel knob
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.155, 1.85, 10), bronzeMat);
  barrel.rotation.z = -Math.PI * 0.5;
  barrel.position.set(0.28, 0.56, 0);
  barrel.castShadow = true;
  g.add(barrel);

  const cascabel = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), bronzeMat);
  cascabel.position.set(-0.72, 0.56, 0);
  g.add(cascabel);

  return g;
}

/**
 * Builds a heavy forged-iron 17th-century bower anchor stowed at the bow cathead,
 * complete with timber anchor stock, curved flukes, and iron chain links entering the hawsehole.
 */
function buildStowedAnchor(
  side: 1 | -1,
  woodMat: THREE.Material,
  ironMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();

  // Cathead timber projecting outward from forecastle bow
  const cathead = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 0.34), woodMat);
  cathead.position.set(side * 3.85, 6.45, 20.4);
  cathead.rotation.z = side * 0.18;
  cathead.rotation.y = side * -0.28;
  cathead.castShadow = true;
  g.add(cathead);

  // Anchor assembly hanging just below cathead along bow planking
  const anchor = new THREE.Group();
  anchor.position.set(side * 4.75, 5.15, 20.6);
  anchor.rotation.z = side * 0.22;
  anchor.rotation.y = side * 0.32;

  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 2.7, 8), ironMat);
  shank.position.y = -0.9;
  anchor.add(shank);

  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 2.1), woodMat);
  stock.position.y = 0.28;
  anchor.add(stock);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 6, 12), ironMat);
  ring.position.y = 0.62;
  anchor.add(ring);

  // Curved anchor arms & spade flukes
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -1.65, -1.05),
    new THREE.Vector3(0, -2.35, -0.45),
    new THREE.Vector3(0, -2.42, 0),
    new THREE.Vector3(0, -2.35, 0.45),
    new THREE.Vector3(0, -1.65, 1.05)
  ]);
  const arms = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 16, 0.09, 6, false), ironMat);
  anchor.add(arms);

  for (const s of [-1, 1] as const) {
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 4), ironMat);
    fluke.position.set(0, -1.55, s * 1.12);
    fluke.rotation.x = s * 0.35;
    anchor.add(fluke);
  }
  g.add(anchor);

  // Heavy iron anchor chain links curving from anchor ring into bow hawsehole
  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 4.6, 5.75, 20.7),
    new THREE.Vector3(side * 3.9, 4.95, 21.8),
    new THREE.Vector3(side * 2.5, 4.75, 23.0)
  ]);
  const linkGeom = new THREE.TorusGeometry(0.11, 0.036, 5, 10);
  for (let i = 0; i <= 14; i++) {
    const pt = chainCurve.getPoint(i / 14);
    const link = new THREE.Mesh(linkGeom, ironMat);
    link.position.copy(pt);
    link.rotation.y = (i % 2) * Math.PI * 0.5;
    link.rotation.x = 0.4;
    g.add(link);
  }

  return g;
}

/**
 * Builds the ship's stowed wooden longboat resting on midship skids with thwarts & oars.
 */
function buildStowedLongboat(woodMat: THREE.Material, darkWoodMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const segZ = 14;
  const segV = 8;
  const len = 6.2;
  const maxW = 1.15;
  const depth = 0.82;

  const positions: number[] = [];
  const indices: number[] = [];

  for (const side of [1, -1] as const) {
    const base = positions.length / 3;
    for (let iz = 0; iz <= segZ; iz++) {
      const f = iz / segZ;
      const z = (f - 0.5) * len;
      const wEnv = Math.sin(f * Math.PI);
      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV;
        const x = side * maxW * Math.pow(wEnv, 0.65) * Math.sin(v * Math.PI * 0.5);
        const y = v * depth + Math.pow(f - 0.5, 2) * 0.45;
        positions.push(x, y, z);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let iv = 0; iv < segV; iv++) {
        const a = base + iz * (segV + 1) + iv;
        const b = a + 1;
        const c = a + (segV + 1);
        const d = c + 1;
        if (side === 1) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    }
  }

  const hullGeom = new THREE.BufferGeometry();
  hullGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hullGeom.setIndex(indices);
  hullGeom.computeVertexNormals();

  const boatHull = new THREE.Mesh(hullGeom, woodMat);
  boatHull.castShadow = true;
  boatHull.receiveShadow = true;
  g.add(boatHull);

  // Wooden bench thwarts & stowed oars inside boat
  for (let i = -2; i <= 2; i++) {
    const thwart = new THREE.Mesh(new THREE.BoxGeometry(1.75 - Math.abs(i) * 0.28, 0.07, 0.28), darkWoodMat);
    thwart.position.set(0, 0.58, i * 0.95);
    g.add(thwart);
  }
  for (const ox of [-0.35, -0.18, 0.22, 0.38]) {
    const oar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 4.4, 5), darkWoodMat);
    oar.rotation.x = Math.PI * 0.5;
    oar.position.set(ox, 0.67, 0.1);
    g.add(oar);
  }

  // Timber deck skids supporting the longboat
  for (const sz of [-1.7, 1.7]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.36, 0.24), darkWoodMat);
    skid.position.set(0, 0.12, sz);
    g.add(skid);
  }

  return g;
}

export function createShipDecks(textures: ShipTextureBundle): THREE.Group {
  const group = new THREE.Group();
  const rng = new SeededRandom(1675);

  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.deckPlanks.map,
    normalMap: textures.deckPlanks.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: textures.deckPlanks.roughnessMap,
    roughness: 0.82,
    metalness: 0.03
  });

  const darkOakMat = new THREE.MeshStandardMaterial({
    map: textures.hullPlanks.map,
    normalMap: textures.hullPlanks.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: new THREE.Color(0x664934),
    roughness: 0.80,
    metalness: 0.05
  });

  const crateWoodMat = new THREE.MeshStandardMaterial({
    map: textures.deckPlanks.map,
    normalMap: textures.deckPlanks.normalMap,
    color: new THREE.Color(0x9a7852),
    roughness: 0.86,
    metalness: 0.02
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    map: textures.bronze.map,
    normalMap: textures.bronze.normalMap,
    roughnessMap: textures.bronze.roughnessMap,
    roughness: 0.38,
    metalness: 0.80
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x28292c),
    roughness: 0.58,
    metalness: 0.84
  });

  const ropeMat = new THREE.MeshStandardMaterial({
    map: textures.rope.map,
    normalMap: textures.rope.normalMap,
    roughness: 0.92,
    metalness: 0.0
  });

  const cabinWindowMat = new THREE.MeshStandardMaterial({
    map: textures.sternWindow.map,
    emissiveMap: textures.sternWindow.emissiveMap,
    emissive: new THREE.Color(0xffb55a),
    emissiveIntensity: 1.5,
    roughness: 0.28
  });

  // 1. Four Stepped Curved Planked Deck Levels
  group.add(buildCurvedDeckSurface(-3.4, 11.4, 0.35, deckMat));   // Main waist deck
  group.add(buildCurvedDeckSurface(11.1, 23.6, 0.35, deckMat));   // Forecastle deck
  group.add(buildCurvedDeckSurface(-13.0, -3.1, 0.35, deckMat));  // Quarterdeck
  group.add(buildCurvedDeckSurface(-21.3, -12.6, 0.35, deckMat)); // Poop deck

  // 2. Decorative Bulkhead Walls at Forecastle, Quarterdeck, and Poop Breaks
  const bulkheads = [
    { z: 11.2, yBot: 3.75, yTop: 5.72, hasWin: true },
    { z: -3.2, yBot: 3.75, yTop: 5.75, hasWin: true },
    { z: -12.8, yBot: 6.25, yTop: 8.25, hasWin: true }
  ];
  for (const bh of bulkheads) {
    const w = getHullHalfBeam(bh.z, bh.yTop) * 1.92;
    const h = bh.yTop - bh.yBot;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.34), darkOakMat);
    wall.position.set(0, bh.yBot + h * 0.5, bh.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // Ornate cabin doorway & flanking warm cabin windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, h * 0.78, 0.40), darkOakMat);
    door.position.set(0, bh.yBot + h * 0.42, bh.z);
    group.add(door);

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.32, h * 0.84, 0.38), bronzeMat);
    doorFrame.position.set(0, bh.yBot + h * 0.43, bh.z);
    group.add(doorFrame);

    if (bh.hasWin) {
      for (const s of [-1, 1] as const) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.95, h * 0.46, 0.40), cabinWindowMat);
        win.position.set(s * Math.min(2.3, w * 0.28), bh.yBot + h * 0.55, bh.z);
        group.add(win);
      }
    }
  }

  // 3. Turned-Baluster Railings Across Deck Breaks
  const qW = getHullHalfBeam(-3.2, 5.7) - 0.55;
  group.add(buildTransverseRail(-3.2, 5.72, -qW, -1.65, darkOakMat, bronzeMat));
  group.add(buildTransverseRail(-3.2, 5.72, 1.65, qW, darkOakMat, bronzeMat));

  const pW = getHullHalfBeam(-12.8, 8.2) - 0.55;
  group.add(buildTransverseRail(-12.8, 8.22, -pW, -1.5, darkOakMat, bronzeMat));
  group.add(buildTransverseRail(-12.8, 8.22, 1.5, pW, darkOakMat, bronzeMat));

  const fW = getHullHalfBeam(11.2, 5.65) - 0.55;
  group.add(buildTransverseRail(11.2, 5.66, -fW, -1.55, darkOakMat, bronzeMat));
  group.add(buildTransverseRail(11.2, 5.66, 1.55, fW, darkOakMat, bronzeMat));

  // 4. Companionway Ladders / Stairs Linking Deck Tiers
  group.add(buildCompanionwayStairs(-2.6, -1.2, 3.85, -3.2, 5.72, darkOakMat));
  group.add(buildCompanionwayStairs(2.6, -1.2, 3.85, -3.2, 5.72, darkOakMat));
  group.add(buildCompanionwayStairs(0.0, 9.2, 3.85, 11.2, 5.65, darkOakMat));
  group.add(buildCompanionwayStairs(-1.9, -10.8, 6.22, -12.8, 8.22, darkOakMat));
  group.add(buildCompanionwayStairs(1.9, -10.8, 6.22, -12.8, 8.22, darkOakMat));

  // 5. Raised Cargo Hatches & Slatted Timber Grates on Waist Deck
  const hatchConfigs = [
    { z: 6.2, w: 3.1, l: 3.4 },
    { z: 1.5, w: 2.9, l: 2.6 }
  ];
  for (const hc of hatchConfigs) {
    const yD = getDeckY(hc.z);
    const coaming = new THREE.Mesh(new THREE.BoxGeometry(hc.w, 0.36, hc.l), darkOakMat);
    coaming.position.set(0, yD + 0.20, hc.z);
    coaming.castShadow = true;
    coaming.receiveShadow = true;
    group.add(coaming);

    // Dark recessed cargo hold beneath grating
    const pit = new THREE.Mesh(
      new THREE.PlaneGeometry(hc.w - 0.32, hc.l - 0.32),
      new THREE.MeshStandardMaterial({ color: 0x070605, roughness: 0.96 })
    );
    pit.rotation.x = -Math.PI * 0.5;
    pit.position.set(0, yD + 0.36, hc.z);
    group.add(pit);

    // Crossed wooden grating slats
    const slatsX = 7;
    for (let i = 0; i < slatsX; i++) {
      const fx = -0.5 + (i + 0.5) / slatsX;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, hc.l - 0.25), crateWoodMat);
      bar.position.set(fx * (hc.w - 0.35), yD + 0.39, hc.z);
      group.add(bar);
    }
    const slatsZ = 7;
    for (let i = 0; i < slatsZ; i++) {
      const fz = -0.5 + (i + 0.5) / slatsZ;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(hc.w - 0.25, 0.06, 0.10), crateWoodMat);
      bar.position.set(0, yD + 0.41, hc.z + fz * (hc.l - 0.35));
      group.add(bar);
    }
  }

  // 6. Stowed Ship's Longboat on Midship Skids (between fore & main hatch)
  const longboat = buildStowedLongboat(crateWoodMat, darkOakMat);
  longboat.position.set(0, getDeckY(4.4) + 0.55, 4.4);
  group.add(longboat);

  // 7. Central Heavy Capstan with Bars on Quarterdeck
  const capstan = new THREE.Group();
  capstan.position.set(0, getDeckY(-6.5), -6.5);
  const capDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.62, 1.32, 10), darkOakMat);
  capDrum.position.y = 0.66;
  capDrum.castShadow = true;
  capstan.add(capDrum);
  const capHead = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.54, 0.34, 10), bronzeMat);
  capHead.position.y = 1.38;
  capstan.add(capHead);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.65, 6), crateWoodMat);
    bar.rotation.z = Math.PI * 0.5;
    bar.rotation.y = ang;
    bar.position.set(Math.cos(ang) * 0.85, 1.36, Math.sin(ang) * 0.85);
    capstan.add(bar);
  }
  group.add(capstan);

  // 8. Ship's Helm Wheel & Brass Binnacle on Quarterdeck / Poop Break
  const helm = new THREE.Group();
  helm.position.set(0, getDeckY(-10.5), -10.5);
  const helmStand = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.25, 0.72), darkOakMat);
  helmStand.position.y = 0.62;
  helm.add(helmStand);
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.065, 8, 18), darkOakMat);
  wheelRing.position.set(0, 1.28, -0.45);
  helm.add(wheelRing);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 1.72, 6), bronzeMat);
    spoke.position.set(0, 1.28, -0.45);
    spoke.rotation.z = ang;
    helm.add(spoke);
  }
  const binnacle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.15, 8), bronzeMat);
  binnacle.position.set(0, 0.58, 0.85);
  helm.add(binnacle);
  group.add(helm);

  // 9. Forecastle Timber Belfry with Bronze Ship's Bell
  const belfry = new THREE.Group();
  belfry.position.set(0, getDeckY(11.6), 11.6);
  for (const s of [-0.52, 0.52]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.14), darkOakMat);
    post.position.set(s, 0.92, 0);
    belfry.add(post);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.55, 4), darkOakMat);
  roof.rotation.y = Math.PI * 0.25;
  roof.position.set(0, 2.02, 0);
  belfry.add(roof);
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.42, 12), bronzeMat);
  bell.position.set(0, 1.48, 0);
  belfry.add(bell);
  group.add(belfry);

  // 10. Stowed Bower Anchors & Iron Chains at Port & Starboard Catheads
  group.add(buildStowedAnchor(1, darkOakMat, ironMat));
  group.add(buildStowedAnchor(-1, darkOakMat, ironMat));

  // 11. Weather-Deck Broadside Cannons on Wooden Naval Carriages + Iron Shot Garlands!
  const deckCannonZs = [8.6, 5.2, 1.8, -5.0, -8.4];
  const shotGeom = new THREE.SphereGeometry(0.085, 8, 6);
  const shotRackGeom = new THREE.BoxGeometry(0.46, 0.07, 0.56);
  for (const z of deckCannonZs) {
    const yD = getDeckY(z);
    const halfB = getHullHalfBeam(z, yD + 0.5) - 1.15;
    for (const side of [1, -1] as const) {
      const c = buildDeckCannon(darkOakMat, bronzeMat, ironMat);
      c.position.set(side * halfB, yD + 0.04, z);
      c.rotation.y = side === 1 ? 0 : Math.PI;
      group.add(c);

      // Stacked cast-iron cannonball pyramid in wooden shot garland beside every gun
      const rack = new THREE.Mesh(shotRackGeom, darkOakMat);
      rack.position.set(side * (halfB - 0.15), yD + 0.06, z + 0.92);
      group.add(rack);
      const ballOffsets: Array<[number, number, number]> = [
        [-0.09, 0.13, -0.09], [0.09, 0.13, -0.09], [-0.09, 0.13, 0.09], [0.09, 0.13, 0.09],
        [0.0, 0.25, 0.0]
      ];
      for (const [ox, oy, oz] of ballOffsets) {
        const ball = new THREE.Mesh(shotGeom, ironMat);
        ball.position.set(side * (halfB - 0.15) + ox, yD + oy, z + 0.92 + oz);
        group.add(ball);
      }
    }
  }

  // 11b. Warm Glowing Brass Deck Lanterns on Timber Posts (forecastle, helm, poop rail)
  const deckLanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffd58a,
    emissive: 0xff9a38,
    emissiveIntensity: 2.6,
    roughness: 0.22
  });
  const lanternSpots: Array<[number, number, number]> = [
    [-1.4, getDeckY(11.3), 11.3],
    [1.4, getDeckY(11.3), 11.3],
    [-1.6, getDeckY(-10.5), -10.5],
    [1.6, getDeckY(-10.5), -10.5],
    [-2.4, getDeckY(-13.1), -13.1],
    [2.4, getDeckY(-13.1), -13.1]
  ];
  for (const [lx, ly, lz] of lanternSpots) {
    const lPost = new THREE.Group();
    lPost.position.set(lx, ly, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.45, 6), ironMat);
    pole.position.y = 0.72;
    lPost.add(pole);
    const lGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.10, 0.34, 6), deckLanternGlassMat);
    lGlass.position.y = 1.56;
    lPost.add(lGlass);
    const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 6), bronzeMat);
    lCap.position.y = 1.82;
    lPost.add(lCap);
    group.add(lPost);
  }

  // 11c. Twin Elm Bilge Pump Casings & Lever Brakes beside Mainmast
  for (const side of [-1, 1] as const) {
    const pY = getDeckY(-2.4);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.35, 8), darkOakMat);
    pump.position.set(side * 1.65, pY + 0.68, -2.4);
    pump.castShadow = true;
    group.add(pump);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.10, 8), ironMat);
    band.position.set(side * 1.65, pY + 1.15, -2.4);
    group.add(band);
  }

  // 12. Pinrails (Fife Rails) with Turned Wooden Belaying Pins Around Mast Bases
  const pinGeom = new THREE.CylinderGeometry(0.018, 0.014, 0.34, 5);
  for (const mz of [13.5, -1.0, -14.5]) {
    const yD = getDeckY(mz);
    for (const side of [1, -1] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 2.2), darkOakMat);
      rail.position.set(side * 1.15, yD + 0.92, mz);
      group.add(rail);
      for (const pz of [-0.9, 0.9]) {
        const stanch = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.95, 6), darkOakMat);
        stanch.position.set(side * 1.15, yD + 0.46, mz + pz);
        group.add(stanch);
      }
      for (let p = -3; p <= 3; p++) {
        const pin = new THREE.Mesh(pinGeom, crateWoodMat);
        pin.position.set(side * 1.15, yD + 1.02, mz + p * 0.25);
        group.add(pin);
      }
    }
  }

  // 13. Instanced Barrels (with Forged Iron Hoops!), Crates & Coiled Hemp Ropes
  const barrelGeom = new THREE.CylinderGeometry(0.29, 0.27, 0.86, 10);
  const hoopGeom = new THREE.TorusGeometry(0.292, 0.018, 5, 12);
  hoopGeom.rotateX(Math.PI * 0.5);
  const barrelSpots: Array<[number, number]> = [
    [-3.6, 8.8], [-3.1, 8.1], [-3.8, 7.6], [3.5, 9.1], [3.1, 8.3],
    [-3.5, 3.3], [-3.9, 2.6], [3.6, 3.1], [3.2, 2.4],
    [-2.8, 16.5], [-2.3, 17.1], [2.6, 16.2],
    [-2.5, -6.8], [2.7, -6.2], [-2.4, -15.6], [2.2, -16.1]
  ];
  const barrels = new THREE.InstancedMesh(barrelGeom, darkOakMat, barrelSpots.length);
  const barrelHoops = new THREE.InstancedMesh(hoopGeom, ironMat, barrelSpots.length * 2);
  barrels.castShadow = true;
  barrels.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  barrelSpots.forEach(([bx, bz], i) => {
    const sc = rng.range(0.88, 1.14);
    const px = bx + rng.range(-0.15, 0.15);
    const py = getDeckY(bz) + 0.44 * sc;
    const pz = bz + rng.range(-0.15, 0.15);
    const sy = sc * rng.range(0.92, 1.08);
    const rx = rng.range(-0.04, 0.04);
    const ry = rng.range(0, Math.PI * 2);
    const rz = rng.range(-0.04, 0.04);

    dummy.position.set(px, py, pz);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sc, sy, sc);
    dummy.updateMatrix();
    barrels.setMatrixAt(i, dummy.matrix);
    cTmp.setHSL(0.07 + rng.range(-0.012, 0.012), 0.35, 0.28 + rng.range(-0.05, 0.06));
    barrels.setColorAt(i, cTmp);

    // Top & bottom forged iron cask hoops
    dummy.position.set(px, py + 0.24 * sy, pz);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    barrelHoops.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(px, py - 0.24 * sy, pz);
    dummy.updateMatrix();
    barrelHoops.setMatrixAt(i * 2 + 1, dummy.matrix);
  });
  barrels.instanceMatrix.needsUpdate = true;
  barrelHoops.instanceMatrix.needsUpdate = true;
  if (barrels.instanceColor) barrels.instanceColor.needsUpdate = true;
  group.add(barrels);
  group.add(barrelHoops);

  // Instanced Wooden Cargo Crates
  const crateGeom = new THREE.BoxGeometry(0.95, 0.72, 0.85);
  const crateSpots: Array<[number, number]> = [
    [-3.4, 6.2], [3.3, 6.5], [-3.4, -0.4], [3.4, -0.2],
    [-2.6, 14.8], [2.5, 15.2], [-2.7, -4.6], [2.8, -4.8],
    [-2.0, -17.2], [2.1, -17.4]
  ];
  const crates = new THREE.InstancedMesh(crateGeom, crateWoodMat, crateSpots.length);
  crates.castShadow = true;
  crates.receiveShadow = true;
  crateSpots.forEach(([cx, cz], i) => {
    const sx = rng.range(0.85, 1.25);
    const sy = rng.range(0.8, 1.2);
    const sz = rng.range(0.85, 1.25);
    dummy.position.set(cx, getDeckY(cz) + 0.36 * sy + 0.05, cz);
    dummy.rotation.set(0, rng.range(-0.35, 0.35), 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    crates.setMatrixAt(i, dummy.matrix);
    cTmp.setHSL(0.085 + rng.range(-0.015, 0.015), 0.32, 0.42 + rng.range(-0.06, 0.06));
    crates.setColorAt(i, cTmp);
  });
  crates.instanceMatrix.needsUpdate = true;
  if (crates.instanceColor) crates.instanceColor.needsUpdate = true;
  group.add(crates);

  // Instanced Coiled Hemp Ropes near Mast Bases & Bulwarks
  const coilGeom = new THREE.TorusGeometry(0.42, 0.13, 7, 16);
  coilGeom.rotateX(Math.PI * 0.5);
  const coilSpots: Array<[number, number]> = [
    [-1.4, 12.6], [1.4, 12.8], [-1.5, 0.4], [1.5, -2.2],
    [-1.3, -13.6], [1.3, -15.4], [-3.8, 4.4], [3.8, 4.0],
    [-3.1, -7.2], [3.1, -7.5], [-2.2, 18.2], [2.1, 18.5]
  ];
  const coils = new THREE.InstancedMesh(coilGeom, ropeMat, coilSpots.length);
  coilSpots.forEach(([rx, rz], i) => {
    const sc = rng.range(0.82, 1.22);
    dummy.position.set(rx, getDeckY(rz) + 0.16 * sc, rz);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(sc, sc * rng.range(0.9, 1.4), sc);
    dummy.updateMatrix();
    coils.setMatrixAt(i, dummy.matrix);
  });
  coils.instanceMatrix.needsUpdate = true;
  group.add(coils);

  return group;
}
