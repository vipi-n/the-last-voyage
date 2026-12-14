import * as THREE from 'three';
import skyCommonRaw from '../shaders/skyCommon.glsl?raw';
import oceanVertRaw from '../shaders/ocean.vert.glsl?raw';
import oceanFragRaw from '../shaders/ocean.frag.glsl?raw';
import { getGerstnerUniformArrays, getHeroSwellUniforms } from './Waves';
import { QualityConfig } from '../core/QualityPresets';
import { EnvironmentState } from '../core/SceneState';

const OCEAN_RADIUS = 2850.0;

/**
 * Builds a seamless concentric radial quad mesh with exponential radial distribution:
 * - Ultra-high vertex density (~0.45–1.0m) in the 0–90m zone around the ship & close-up camera
 * - Smoothly expanding mid-field swells (90–450m)
 * - Far horizon skirt extending cleanly to 2850m with zero visible edges or tiles.
 */
function buildRadialOceanGeometry(rings: number, angles: number): THREE.BufferGeometry {
  const numVerts = 1 + rings * angles;
  const positions = new Float32Array(numVerts * 3);

  // Center vertex (0, 0, 0)
  positions[0] = 0;
  positions[1] = 0;
  positions[2] = 0;

  let vIdx = 1;
  for (let r = 1; r <= rings; r++) {
    const f = r / rings;
    // Blend linear near-ship precision with steep exponential expansion to horizon
    const radius = 78.0 * f * f + (OCEAN_RADIUS - 78.0) * Math.pow(f, 4.15);
    for (let a = 0; a < angles; a++) {
      const theta = (a / angles) * Math.PI * 2;
      positions[vIdx * 3] = Math.cos(theta) * radius;
      positions[vIdx * 3 + 1] = 0;
      positions[vIdx * 3 + 2] = Math.sin(theta) * radius;
      vIdx++;
    }
  }

  const numTris = angles + (rings - 1) * angles * 2;
  const indices = new Uint32Array(numTris * 3);
  let iIdx = 0;

  // Inner fan
  for (let a = 0; a < angles; a++) {
    const nextA = (a + 1) % angles;
    indices[iIdx++] = 0;
    indices[iIdx++] = 1 + nextA;
    indices[iIdx++] = 1 + a;
  }

  // Concentric quad rings
  for (let r = 0; r < rings - 1; r++) {
    const ringStart = 1 + r * angles;
    const nextRingStart = 1 + (r + 1) * angles;
    for (let a = 0; a < angles; a++) {
      const nextA = (a + 1) % angles;
      const i0 = ringStart + a;
      const i1 = ringStart + nextA;
      const i2 = nextRingStart + a;
      const i3 = nextRingStart + nextA;

      indices[iIdx++] = i0;
      indices[iIdx++] = i1;
      indices[iIdx++] = i2;

      indices[iIdx++] = i1;
      indices[iIdx++] = i3;
      indices[iIdx++] = i2;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  // Large bounding sphere prevents frustum culling when ocean center translates
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), OCEAN_RADIUS * 2.5);
  return geom;
}

export class OceanSurface {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  private readonly wakeUniforms: THREE.Vector4[];

  constructor(quality: QualityConfig) {
    const { waveA, waveB } = getGerstnerUniformArrays();
    const hero = getHeroSwellUniforms();
    this.wakeUniforms = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 99, 1));

    const fragShader = oceanFragRaw.replace('// SKY_COMMON_INJECT', skyCommonRaw);

    this.material = new THREE.ShaderMaterial({
      vertexShader: oceanVertRaw,
      fragmentShader: fragShader,
      uniforms: {
        uTime: { value: 0 },
        uOceanCenter: { value: new THREE.Vector2(0, 0) },
        uWaveA: { value: waveA },
        uWaveB: { value: waveB },
        uHeroDirSpeed: { value: hero.uHeroDirSpeed },
        uHeroParams: { value: hero.uHeroParams },
        uHeroTarget: { value: hero.uHeroTarget },
        uSunDir: { value: new THREE.Vector3(0.4, 0.25, 0.85).normalize() },
        uCloudBreak: { value: 0 },
        uSunset: { value: 0 },
        uMistDensity: { value: 1 },
        uWindDir: { value: new THREE.Vector2(-0.34, 0.94) },
        uShipInvMatrix: { value: new THREE.Matrix4() },
        uShipWorldPos: { value: new THREE.Vector3() },
        uLanternWorldPos: { value: new THREE.Vector3() },
        uShipSpeed: { value: 3.2 },
        uImpactIntensity: { value: 0 },
        uWakePoints: { value: this.wakeUniforms }
      },
      side: THREE.FrontSide,
      depthWrite: true,
      depthTest: true
    });

    const geom = buildRadialOceanGeometry(quality.oceanRings, quality.oceanAngles);
    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  public setQuality(quality: QualityConfig): void {
    const oldGeom = this.mesh.geometry;
    this.mesh.geometry = buildRadialOceanGeometry(quality.oceanRings, quality.oceanAngles);
    oldGeom.dispose();
  }

  public update(
    env: EnvironmentState,
    shipWorldPos: THREE.Vector3,
    shipInvMatrix: THREE.Matrix4,
    lanternWorldPos: THREE.Vector3,
    shipSpeed: number,
    impactIntensity: number,
    wakePoints: THREE.Vector4[]
  ): void {
    const u = this.material.uniforms;
    u.uTime.value = env.time;
    // Center high-res core on ship XZ (evaluated in true world space for zero wave slip)
    (u.uOceanCenter.value as THREE.Vector2).set(shipWorldPos.x, shipWorldPos.z);
    (u.uSunDir.value as THREE.Vector3).copy(env.sunDirection);
    u.uCloudBreak.value = env.cloudBreak;
    u.uSunset.value = env.sunsetProgress;
    u.uMistDensity.value = env.mistDensity;
    (u.uWindDir.value as THREE.Vector2).copy(env.windDir);
    (u.uShipInvMatrix.value as THREE.Matrix4).copy(shipInvMatrix);
    (u.uShipWorldPos.value as THREE.Vector3).copy(shipWorldPos);
    (u.uLanternWorldPos.value as THREE.Vector3).copy(lanternWorldPos);
    u.uShipSpeed.value = shipSpeed;
    u.uImpactIntensity.value = impactIntensity;

    for (let i = 0; i < 16; i++) {
      this.wakeUniforms[i].copy(wakePoints[i]);
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
