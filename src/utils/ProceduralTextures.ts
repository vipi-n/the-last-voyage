import * as THREE from 'three';
import { SeededRandom, fbm2D } from '../core/SeededRandom';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface ShipTextureBundle {
  hullPlanks: PBRTextureSet;
  deckPlanks: PBRTextureSet;
  sparWood: PBRTextureSet;
  sailCanvas: {
    map: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
  };
  bronze: PBRTextureSet;
  rope: {
    map: THREE.CanvasTexture;
    normalMap: THREE.CanvasTexture;
  };
  sternWindow: {
    map: THREE.CanvasTexture;
    emissiveMap: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a scalar heightfield Float32Array (0..1, tileable) into a crisp Sobel-filtered
 * tangent-space RGB normal map canvas so grazing sunlight catches every wood grain, bevel & seam!
 */
function heightToNormalCanvas(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Generates high-resolution weathered maritime oak planking with true tangent-space normal maps,
 * subtle beveled plank edges, organic grain fibers, wood knots, weathering runoff & recessed treenails.
 */
function buildPlankTextures(
  size: number,
  rows: number,
  seed: number,
  palette: {
    baseR: number;
    baseG: number;
    baseB: number;
    varR: number;
    varG: number;
    varB: number;
    caulkDark: number;
    baseRough: number;
    bleachFactor: number;
    normalStrength: number;
  },
  anisotropy: number
): PBRTextureSet {
  const rng = new SeededRandom(seed);

  const cMap = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cMap.width = cRough.width = size;
  cMap.height = cRough.height = size;

  const ctxM = cMap.getContext('2d')!;
  const ctxR = cRough.getContext('2d')!;
  const imgM = ctxM.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  const rowH = size / rows;

  interface PlankInfo {
    x0: number;
    x1: number;
    tone: number;
    warmth: number;
    bleach: number;
    heightOff: number;
    grainSeed: number;
    grainFreq: number;
    roughOffset: number;
  }

  const rowPlanks: PlankInfo[][] = [];
  for (let r = 0; r < rows; r++) {
    const planks: PlankInfo[] = [];
    const numCols = 3;
    const stagger = ((r * 0.41 + rng.range(0, 0.22)) % 1) * size;
    const segLen = size / numCols;
    for (let c = -1; c <= numCols; c++) {
      const x0 = c * segLen + stagger - size;
      planks.push({
        x0,
        x1: x0 + segLen,
        tone: rng.range(-0.18, 0.16),
        warmth: rng.range(-0.10, 0.10),
        bleach: rng.range(0, palette.bleachFactor),
        heightOff: rng.range(-0.08, 0.08),
        grainSeed: rng.int(1, 50000),
        grainFreq: rng.range(24, 48),
        roughOffset: rng.range(-0.12, 0.12)
      });
    }
    rowPlanks.push(planks);
  }

  for (let y = 0; y < size; y++) {
    const r = Math.min(rows - 1, Math.floor(y / rowH));
    const localY = y - r * rowH;
    const ny = localY / rowH;
    const planks = rowPlanks[r];

    // Beveled plank joint profile (subtle dark pitch groove + realistic rounded bevel!)
    const seamDistY = Math.min(localY, rowH - localY);
    const bevelY = seamDistY < 3.5 ? seamDistY / 3.5 : 1.0;
    const hSeamMask = seamDistY < 1.5 ? 0.28 + 0.72 * (seamDistY / 1.5) : 1.0;

    for (let x = 0; x < size; x++) {
      let plank = planks[0];
      let buttDist = 999;
      for (let i = 0; i < planks.length; i++) {
        const p = planks[i];
        if (x >= p.x0 && x < p.x1) {
          plank = p;
          buttDist = Math.min(x - p.x0, p.x1 - x);
          break;
        }
      }

      const bevelX = buttDist < 3.0 ? buttDist / 3.0 : 1.0;
      const vSeamMask = buttDist < 1.35 ? 0.34 + 0.66 * (buttDist / 1.35) : 1.0;
      const seam = Math.min(hSeamMask, vSeamMask);
      const bevel = Math.min(bevelY, bevelX);

      const u = x / size;
      const v = localY / rowH;

      const warp = fbm2D(u * 5.2 + plank.grainSeed * 0.013, v * 2.4, 3, plank.grainSeed) * 1.65;
      const rings = Math.sin((v * plank.grainFreq + warp * 5.5) * Math.PI);
      const fineFiber = fbm2D(u * 54.0, v * 7.5 + plank.grainSeed * 0.004, 3, plank.grainSeed + 77);
      const grimeStreak = fbm2D(u * 13.0, (y / size) * 3.0, 3, seed + 501);
      const grain = (rings * 0.22 + 0.5) * 0.40 + fineFiber * 0.60;
      const runoff = (grimeStreak - 0.5) * 0.24;

      // Subtle recessed oak treenails
      let boltShade = 0;
      let boltH = 0;
      if (buttDist > 7.0 && buttDist < 15.0) {
        const dx = buttDist - 11.0;
        const dy1 = localY - rowH * 0.28;
        const dy2 = localY - rowH * 0.72;
        const d = Math.min(Math.hypot(dx, dy1), Math.hypot(dx, dy2));
        if (d < 2.2) {
          boltShade = -0.22 * (1.0 - d / 2.2);
          boltH = -0.22 * (1.0 - d / 2.2);
        }
      }

      const shade =
        (1.0 + plank.tone + (grain - 0.5) * 0.40 + runoff + boltShade + (ny < 0.08 ? 0.05 : 0)) *
        (palette.caulkDark + (1.0 - palette.caulkDark) * seam);

      const rawR = (palette.baseR + palette.varR * plank.warmth) * shade;
      const rawG = (palette.baseG + palette.varG * plank.warmth * 0.6) * shade;
      const rawB = (palette.baseB - palette.varB * plank.warmth * 0.4) * shade;
      const gray = rawR * 0.35 + rawG * 0.45 + rawB * 0.20;
      const bleachMix = plank.bleach * (0.45 + 0.55 * fineFiber);

      const cr = Math.max(0, Math.min(255, rawR + (gray * 1.10 - rawR) * bleachMix));
      const cg = Math.max(0, Math.min(255, rawG + (gray * 1.06 - rawG) * bleachMix));
      const cb = Math.max(0, Math.min(255, rawB + (gray * 1.01 - rawB) * bleachMix));

      const pIdx = y * size + x;
      const idx = pIdx * 4;
      imgM.data[idx] = cr;
      imgM.data[idx + 1] = cg;
      imgM.data[idx + 2] = cb;
      imgM.data[idx + 3] = 255;

      // Rich micro-relief heightfield for crisp tangent-space normal map!
      heightField[pIdx] = Math.max(
        0,
        Math.min(1, bevel * (0.52 + plank.heightOff + (grain - 0.5) * 0.36) + boltH)
      );

      const roughVal = Math.max(
        0.30,
        Math.min(
          0.98,
          palette.baseRough + plank.roughOffset + (1.0 - seam) * 0.20 - (grain - 0.5) * 0.18 + bleachMix * 0.14
        )
      );
      const rByte = Math.round(roughVal * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rByte;
      imgR.data[idx + 3] = 255;
    }
  }

  ctxM.putImageData(imgM, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  const cNorm = heightToNormalCanvas(heightField, size, palette.normalStrength);

  return {
    map: finalizeTexture(cMap, true, anisotropy),
    normalMap: finalizeTexture(cNorm, false, anisotropy),
    roughnessMap: finalizeTexture(cRough, false, anisotropy)
  };
}

/**
 * Generates warm weathered maritime spruce/pine spar wood for masts, yards & bowsprit
 * (with true longitudinal wood grain normal map so masts NEVER look like flat black sticks!).
 */
function buildSparWoodTextures(size: number, anisotropy: number): PBRTextureSet {
  const cMap = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cMap.width = cRough.width = size;
  cMap.height = cRough.height = size;
  const ctxM = cMap.getContext('2d')!;
  const ctxR = cRough.getContext('2d')!;
  const imgM = ctxM.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const hField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbm2D(u * 4.0, v * 12.0, 3, 5511) * 0.8;
      const grain = fbm2D(u * 26.0 + warp, v * 5.0, 4, 5588);
      const check = Math.sin((u * 38.0 + warp * 4.0) * Math.PI) * 0.15 + 0.5;
      const g = grain * 0.68 + check * 0.32;
      const shade = 0.72 + g * 0.54;

      const idx = (y * size + x) * 4;
      imgM.data[idx] = Math.min(255, 134 * shade);
      imgM.data[idx + 1] = Math.min(255, 98 * shade);
      imgM.data[idx + 2] = Math.min(255, 66 * shade);
      imgM.data[idx + 3] = 255;

      hField[y * size + x] = g;
      const rB = Math.round((0.68 + (1 - g) * 0.24) * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rB;
      imgR.data[idx + 3] = 255;
    }
  }
  ctxM.putImageData(imgM, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  const cNorm = heightToNormalCanvas(hField, size, 2.2);

  return {
    map: finalizeTexture(cMap, true, anisotropy),
    normalMap: finalizeTexture(cNorm, false, anisotropy),
    roughnessMap: finalizeTexture(cRough, false, anisotropy)
  };
}

/**
 * Generates authentic heavy aged linen sailcloth (1024x1024) with true woven tangent-space normal map,
 * whisper-subtle stitched cloth seams, reinforced corner patches, and natural salt weathering.
 */
function buildSailCanvasTextures(size: number, anisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const cMap = document.createElement('canvas');
  cMap.width = cMap.height = size;
  const ctxM = cMap.getContext('2d')!;
  const imgM = ctxM.createImageData(size, size);
  const hField = new Float32Array(size * size);

  const panels = 11;
  const panelW = size / panels;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const minReef = Math.min(Math.abs(v - 0.30), Math.abs(v - 0.58), Math.abs(v - 0.80));
    const isReefLine = minReef < 0.0042;
    const isHem = v < 0.020 || v > 0.980;
    const footWeath = Math.pow(Math.max(0, v - 0.62) / 0.38, 1.65) * 0.16;
    const headWeath = Math.pow(Math.max(0, 0.14 - v) / 0.14, 1.8) * 0.09;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pIdx = Math.floor(x / panelW);
      const px = x - pIdx * panelW;
      const seamDist = Math.min(px, panelW - px);
      const isSeam = seamDist < 1.3;
      const isSideHem = u < 0.018 || u > 0.982;

      const panelTone = (Math.sin(pIdx * 19.7 + 1.3) * 0.5) * 0.030;
      const warp = Math.sin(x * 2.1) * 0.5 + 0.5;
      const weft = Math.sin(y * 2.1) * 0.5 + 0.5;
      const weave = (warp * 0.52 + weft * 0.48) * 0.045;

      const weatherA = fbm2D(u * 3.8, v * 3.8, 4, 9021);
      const weatherB = fbm2D(u * 13.0 + 4.1, v * 13.0, 3, 9133);
      const crease = fbm2D(u * 6.5 + weatherA * 1.1, v * 4.2, 3, 9411);
      const blotch = (weatherA - 0.5) * 0.14 + (weatherB - 0.5) * 0.06;

      let shade = 0.94 + panelTone + blotch + weave - footWeath - headWeath;
      let h = 0.48 + weave * 3.4 + (crease - 0.5) * 0.30;

      // Double-stitched vertical cloth seam with raised overlap lap
      if (isSeam) {
        shade -= 0.040;
        h += 0.24;
      } else if (seamDist < 3.5) {
        shade += 0.012;
        h += 0.07;
      }

      // Whisper-subtle reinforced corner tabling patches at head/foot clews (authentic stitched linen!)
      const cornerDist = Math.min(
        Math.hypot(u, v),
        Math.hypot(1 - u, v),
        Math.hypot(u, 1 - v),
        Math.hypot(1 - u, 1 - v)
      );
      if (cornerDist < 0.095) {
        shade -= 0.020;
        h += 0.08;
        if (Math.abs(cornerDist - 0.093) < 0.0025) {
          shade -= 0.018;
          h += 0.09;
        }
      }

      // Horizontal reef bands + knotted hanging reef-point ties dangling just below each band!
      if (isReefLine) {
        shade -= 0.042;
        h += 0.20;
      }
      const reefTies = [0.30, 0.58, 0.80];
      for (let rt = 0; rt < reefTies.length; rt++) {
        const rv = reefTies[rt];
        if (v > rv && v < rv + 0.032) {
          const tieCenter = panelW * 0.5;
          const sway = Math.sin(pIdx * 3.7 + rt * 1.9) * 2.5 * ((v - rv) / 0.032);
          if (Math.abs(px - (tieCenter + sway)) < 1.35) {
            shade -= 0.20;
            h += 0.28;
          }
        }
      }

      // Heavy sewn hemp bolt-rope hem around all 4 edges
      if (isHem || isSideHem) {
        shade -= 0.11;
        h += 0.30;
      }

      const cr = Math.max(0, Math.min(255, 218 * shade));
      const cg = Math.max(0, Math.min(255, 202 * shade));
      const cb = Math.max(0, Math.min(255, 175 * shade));

      const idx = (y * size + x) * 4;
      imgM.data[idx] = cr;
      imgM.data[idx + 1] = cg;
      imgM.data[idx + 2] = cb;
      imgM.data[idx + 3] = 255;

      hField[y * size + x] = Math.max(0, Math.min(1, h));
    }
  }

  ctxM.putImageData(imgM, 0, 0);
  const cNorm = heightToNormalCanvas(hField, size, 2.25);

  return {
    map: finalizeTexture(cMap, true, anisotropy),
    normalMap: finalizeTexture(cNorm, false, anisotropy)
  };
}

function buildBronzeTextures(size: number, anisotropy: number): PBRTextureSet {
  const cMap = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cMap.width = cRough.width = size;
  cMap.height = cRough.height = size;
  const ctxM = cMap.getContext('2d')!;
  const ctxR = cRough.getContext('2d')!;
  const imgM = ctxM.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const hField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n = fbm2D(u * 10.0, v * 10.0, 4, 4412);
      const patina = Math.max(0, (0.44 - n) * 2.1);

      const cr = Math.min(255, Math.max(0, 148 * (0.70 + n * 0.46) - patina * 54));
      const cg = Math.min(255, Math.max(0, 114 * (0.70 + n * 0.46) + patina * 16));
      const cb = Math.min(255, Math.max(0, 56 * (0.70 + n * 0.46) + patina * 34));

      const idx = (y * size + x) * 4;
      imgM.data[idx] = cr;
      imgM.data[idx + 1] = cg;
      imgM.data[idx + 2] = cb;
      imgM.data[idx + 3] = 255;

      hField[y * size + x] = n;
      const r = Math.round(Math.min(0.84, Math.max(0.28, 0.36 + patina * 0.40 + (1 - n) * 0.16)) * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = r;
      imgR.data[idx + 3] = 255;
    }
  }
  ctxM.putImageData(imgM, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  const cNorm = heightToNormalCanvas(hField, size, 2.2);

  return {
    map: finalizeTexture(cMap, true, anisotropy),
    normalMap: finalizeTexture(cNorm, false, anisotropy),
    roughnessMap: finalizeTexture(cRough, false, anisotropy)
  };
}

function buildRopeTextures(size: number, anisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const cMap = document.createElement('canvas');
  cMap.width = cMap.height = size;
  const ctxM = cMap.getContext('2d')!;
  const imgM = ctxM.createImageData(size, size);
  const hField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const strand = Math.sin(x * 0.25 + y * 0.35) * 0.5 + 0.5;
      const fiber = fbm2D(x * 0.08, y * 0.16, 3, 731);
      const s = 0.62 + strand * 0.25 + fiber * 0.18;
      const idx = (y * size + x) * 4;
      imgM.data[idx] = Math.min(255, 114 * s);
      imgM.data[idx + 1] = Math.min(255, 92 * s);
      imgM.data[idx + 2] = Math.min(255, 68 * s);
      imgM.data[idx + 3] = 255;
      hField[y * size + x] = strand * 0.7 + fiber * 0.3;
    }
  }
  ctxM.putImageData(imgM, 0, 0);
  const cNorm = heightToNormalCanvas(hField, size, 2.0);
  return {
    map: finalizeTexture(cMap, true, anisotropy, 1, 14),
    normalMap: finalizeTexture(cNorm, false, anisotropy, 1, 14)
  };
}

/**
 * Generates realistic dark glossy leaded diamond-mullion glass windows with soft restrained
 * interior candle glow (reflects real sunset sky on glass panes instead of neon orange blocks!).
 */
function buildSternWindowTextures(size: number, anisotropy: number): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const cMap = document.createElement('canvas');
  const cEmit = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cMap.width = cEmit.width = cRough.width = size;
  cMap.height = cEmit.height = cRough.height = size;
  const ctxM = cMap.getContext('2d')!;
  const ctxE = cEmit.getContext('2d')!;
  const ctxR = cRough.getContext('2d')!;

  // Deep reflective dark-amber glass panes
  const gradM = ctxM.createRadialGradient(size * 0.5, size * 0.62, size * 0.04, size * 0.5, size * 0.5, size * 0.68);
  gradM.addColorStop(0, '#9e6832');
  gradM.addColorStop(0.5, '#3b2414');
  gradM.addColorStop(1, '#120d0a');
  ctxM.fillStyle = gradM;
  ctxM.fillRect(0, 0, size, size);

  // Soft warm candlelight deepest in center-bottom of cabin glass
  const gradE = ctxE.createRadialGradient(size * 0.5, size * 0.64, size * 0.03, size * 0.5, size * 0.58, size * 0.52);
  gradE.addColorStop(0, '#e8a24a');
  gradE.addColorStop(0.45, '#7a3d12');
  gradE.addColorStop(1, '#0d0602');
  ctxE.fillStyle = gradE;
  ctxE.fillRect(0, 0, size, size);

  // Glossy glass surface (low roughness = crisp sky/sunset reflections!), matte lead mullions
  ctxR.fillStyle = '#181818';
  ctxR.fillRect(0, 0, size, size);

  const drawLattice = (ctx: CanvasRenderingContext2D, color: string, lw: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    const cols = 4;
    const rows = 5;
    for (let i = 0; i <= cols; i++) {
      const x = (i / cols) * size;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let j = 0; j <= rows; j++) {
      const y = (j / rows) * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    // Fine 17th-century diamond-leaded cames across the glass panes
    ctx.lineWidth = Math.max(2, lw * 0.45);
    for (let k = -rows; k <= cols + rows; k++) {
      ctx.beginPath();
      ctx.moveTo((k / cols) * size, 0);
      ctx.lineTo(((k + rows * 0.8) / cols) * size, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo((k / cols) * size, 0);
      ctx.lineTo(((k - rows * 0.8) / cols) * size, size);
      ctx.stroke();
    }
  };

  drawLattice(ctxM, '#150f0a', Math.max(4, size * 0.042));
  drawLattice(ctxE, '#000000', Math.max(5, size * 0.048));
  drawLattice(ctxR, '#d8d8d8', Math.max(4, size * 0.042));

  return {
    map: finalizeTexture(cMap, true, anisotropy),
    emissiveMap: finalizeTexture(cEmit, true, anisotropy),
    roughnessMap: finalizeTexture(cRough, false, anisotropy)
  };
}

export function createShipTextures(anisotropy: number): ShipTextureBundle {
  return {
    hullPlanks: buildPlankTextures(
      1024,
      16,
      1672,
      {
        baseR: 92,
        baseG: 67,
        baseB: 46,
        varR: 22,
        varG: 15,
        varB: 10,
        caulkDark: 0.40,
        baseRough: 0.70,
        bleachFactor: 0.28,
        normalStrength: 3.65
      },
      anisotropy
    ),
    deckPlanks: buildPlankTextures(
      1024,
      20,
      2049,
      {
        baseR: 118,
        baseG: 96,
        baseB: 72,
        varR: 18,
        varG: 14,
        varB: 10,
        caulkDark: 0.36,
        baseRough: 0.76,
        bleachFactor: 0.38,
        normalStrength: 2.9
      },
      anisotropy
    ),
    sparWood: buildSparWoodTextures(512, anisotropy),
    sailCanvas: buildSailCanvasTextures(1024, anisotropy),
    bronze: buildBronzeTextures(256, anisotropy),
    rope: buildRopeTextures(256, anisotropy),
    sternWindow: buildSternWindowTextures(256, anisotropy)
  };
}
