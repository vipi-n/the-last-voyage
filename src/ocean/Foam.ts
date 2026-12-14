import * as THREE from 'three';
import { SeededRandom } from '../core/SeededRandom';
import { EnvironmentState } from '../core/SceneState';
import { QualityConfig } from '../core/QualityPresets';

/**
 * Physics-Driven Bow-Impact Ocean Spray, Sparkling Shattered Droplets & Fine Sea Mist.
 * - Spawns ONLY at the curved bow cutwater & forward cheeks where the hull physically impacts waves.
 * - Strict ballistic gravity (g = 9.81 m/s²), aerodynamic drag, shared wind drift, and
 *   forward-Mie sunlit translucency so spray bursts sparkle realistically against the setting sun!
 */
export class SpraySystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private count: number;

  constructor(quality: QualityConfig) {
    this.count = Math.floor(quality.sprayCount * 0.82);

    const baseGeom = new THREE.PlaneGeometry(1, 1);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.25, 0.85).normalize() },
        uCloudBreak: { value: 0 },
        uSunset: { value: 0 },
        uWindVel: { value: new THREE.Vector2(-4.7, 13.0) },
        uShipSpeed: { value: 3.4 },
        uShipMatrix: { value: new THREE.Matrix4() },
        uImpact: { value: 0 }
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSpawn;   // (localX, localY, localZ, phaseOffset)
        attribute vec4 aVelLife; // (vx, vy, vz, lifeDuration)
        attribute vec3 aParams;  // (size, mode: 0=bowSteady / 1=rogueImpactBurst, seed)

        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec2 uWindVel;
        uniform float uShipSpeed;
        uniform mat4 uShipMatrix;
        uniform float uImpact;

        varying vec2 vUv;
        varying float vAlpha;
        varying float vSeed;
        varying float vIsFine;
        varying float vSunFacing;
        varying float vBackLit;

        void main() {
          vUv = uv;
          vSeed = aParams.z;
          float mode = aParams.y;
          float life = aVelLife.w;
          float age = 0.0;
          float alive = 0.0;

          if (mode < 0.5) {
            age = mod(uTime + aSpawn.w * life, life);
            alive = clamp(0.26 + uImpact * 0.88, 0.0, 1.18);
          } else {
            // Hero Rogue Swell physical bow impact eruption (29.8s - 34.8s)
            float burstStart = 29.8 + aSpawn.w * 2.8;
            age = uTime - burstStart;
            if (age >= 0.0 && age <= life) {
              alive = 1.30;
            }
          }

          if (alive <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vAlpha = 0.0;
            return;
          }

          float normAge = clamp(age / life, 0.0, 1.0);
          float isFine = step(aParams.x, 0.40);
          vIsFine = isFine;

          // Extract pure orthonormal rotation from uShipMatrix (strips SHIP_SCALE so velocities stay true m/s!)
          vec3 rx = normalize(uShipMatrix[0].xyz);
          vec3 ry = normalize(uShipMatrix[1].xyz);
          vec3 rz = normalize(uShipMatrix[2].xyz);
          mat3 shipRotPure = mat3(rx, ry, rz);

          vec3 originW = (uShipMatrix * vec4(aSpawn.xyz, 1.0)).xyz;
          float velBoost = mode > 0.5 ? 1.38 : (0.82 + 0.44 * uImpact);
          // Droplets inherit the vessel's real forward momentum + bow splash impulse!
          vec3 initVelW = shipRotPure * (aVelLife.xyz * velBoost) + rz * uShipSpeed;

          // Exact analytic projectile ODE with aerodynamic drag k_d (fine mist feels stronger drag than heavy droplets!)
          // x(t) = x0 + v_wind*t + (v0 - v_wind)*(1 - exp(-k*t))/k - 0.5*g*t^2*y_hat
          float kDrag = mix(1.85, 0.92, isFine);
          float expDrag = exp(-age * kDrag);
          float dragInt = (1.0 - expDrag) / kDrag;
          vec3 windVec = vec3(uWindVel.x, 0.0, uWindVel.y);

          vec3 worldPos = originW + windVec * age + (initVelW - windVec) * dragInt;
          worldPos.y -= 0.5 * 9.81 * age * age;

          vec3 velNow = windVec + (initVelW - windVec) * expDrag + vec3(0.0, -9.81 * age, 0.0);
          float speed = length(velNow);

          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);

          vec2 projVel = vec2(dot(velNow, camRight), dot(velNow, camUp));
          float projLen = length(projVel);
          vec2 streakDir = projLen > 0.05 ? (projVel / projLen) : vec2(0.0, 1.0);
          vec2 perpDir = vec2(streakDir.y, -streakDir.x);

          float grow = mix(0.80 + normAge * 2.0, 1.0 + normAge * 0.25, isFine);
          float size = aParams.x * grow;
          float stretch = isFine > 0.5 ? (1.45 + min(speed * 0.16, 2.6)) : (1.06 + min(speed * 0.06, 0.85));

          vec2 localQuad = position.xy * vec2(size, size * stretch);
          vec3 offsetW =
            (camRight * perpDir.x + camUp * perpDir.y) * localQuad.x +
            (camRight * streakDir.x + camUp * streakDir.y) * localQuad.y;

          vec3 finalPos = worldPos + offsetW;

          float fade = smoothstep(0.0, 0.10, normAge) * (1.0 - smoothstep(0.32, 1.0, normAge));
          float aboveWater = smoothstep(-1.8, -0.05, worldPos.y);
          // Crisp glinting droplets + airy mist sheets (never solid gray blobs!)
          vAlpha = fade * aboveWater * alive * mix(0.16, 0.46, isFine);
          vSunFacing = clamp(dot(normalize(velNow + vec3(0.0, 1.0, 0.0)), uSunDir) * 0.5 + 0.5, 0.0, 1.0);

          vec3 viewDir = normalize(worldPos - cameraPosition);
          vBackLit = pow(clamp(dot(viewDir, uSunDir), 0.0001, 1.0), 3.0);

          gl_Position = projectionMatrix * viewMatrix * vec4(finalPos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uCloudBreak;
        uniform float uSunset;
        varying vec2 vUv;
        varying float vAlpha;
        varying float vSeed;
        varying float vIsFine;
        varying float vSunFacing;
        varying float vBackLit;

        float h2(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float vn(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x), u.y);
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 >= 0.995) discard;

          float baseR = max(1.0 - r2, 0.0001);
          float radial = pow(baseR, 2.2);
          float shape = radial;

          if (vIsFine < 0.5) {
            vec2 q = vUv * vec2(6.4, 4.6) + vec2(vSeed * 19.3, vSeed * 7.1);
            float n1 = vn(q);
            float n2 = vn(q * 2.9 + vec2(n1 * 1.4, -n1));
            float n3 = vn(q * 7.2);
            float shred = smoothstep(0.40, 0.86, n1 * 0.42 + n2 * 0.36 + n3 * 0.26);
            shape = radial * shred;
          } else {
            // Crisp liquid droplet cluster sparkle!
            float n = vn(vUv * 5.0 + vSeed * 13.7);
            shape = pow(baseR, 2.0) * (0.50 + 0.65 * n);
          }

          float alpha = shape * vAlpha;
          if (alpha < 0.008) discard;

          vec3 coolSpray = vec3(0.74, 0.80, 0.85);
          vec3 goldSpray = vec3(0.99, 0.80, 0.56);
          vec3 sunsetSpray = vec3(1.00, 0.54, 0.26);
          vec3 warmTarget = mix(goldSpray, sunsetSpray, smoothstep(0.45, 1.0, uSunset));
          vec3 col = mix(coolSpray, warmTarget, clamp((0.18 + 0.82 * max(uCloudBreak * 0.6, uSunset)) * (0.45 + 0.55 * vSunFacing), 0.0, 1.0));

          // Sunlit Mie forward-scatter sparkle on airborne water droplets!
          float glint = (vBackLit * 0.75 + vIsFine * 0.35 * vSunFacing) * (0.35 + 0.85 * max(uCloudBreak, uSunset));
          col += warmTarget * glint * 0.65;

          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    this.mesh = new THREE.InstancedMesh(baseGeom, this.material, this.count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.populateInstances(this.count);
  }

  private populateInstances(count: number): void {
    const rng = new SeededRandom(88421);
    const spawnArr = new Float32Array(count * 4);
    const velArr = new Float32Array(count * 4);
    const paramArr = new Float32Array(count * 3);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      // 42% continuous prow spray, 58% Rogue Swell bow slam eruption
      const mode = rng.next() < 0.42 ? 0 : 1;
      const side = rng.next() < 0.5 ? -1 : 1;

      const bowFrac = rng.next();
      let sx = 0, sy = 0, sz = 0, vx = 0, vy = 0, vz = 0, life = 1.4, size = 0.2;

      if (mode === 0) {
        sz = 24.3 - bowFrac * 7.4;
        sx = side * (0.9 + bowFrac * 3.8 + rng.range(-0.25, 0.35));
        sy = rng.range(0.0, 1.0);
        vx = side * rng.range(2.6, 6.6);
        vy = rng.range(3.2, 7.0);
        vz = rng.range(-2.8, 1.2);
        life = rng.range(0.85, 1.55);
        // 65% crisp sparkling droplets, 35% shredded sea mist sheets
        size = rng.next() < 0.65 ? rng.range(0.04, 0.12) : rng.range(0.75, 1.65);
      } else {
        sz = 24.8 - bowFrac * 11.0;
        sx = side * (0.8 + bowFrac * 4.8 + rng.range(-0.35, 0.5));
        sy = rng.range(0.3, 2.2);
        vx = side * rng.range(4.6, 11.6);
        vy = rng.range(6.2, 12.6);
        vz = rng.range(-3.2, 3.8);
        life = rng.range(1.25, 2.40);
        size = rng.next() < 0.62 ? rng.range(0.055, 0.16) : rng.range(1.15, 2.45);
      }

      spawnArr[i * 4] = sx;
      spawnArr[i * 4 + 1] = sy;
      spawnArr[i * 4 + 2] = sz;
      spawnArr[i * 4 + 3] = rng.next();

      velArr[i * 4] = vx;
      velArr[i * 4 + 1] = vy;
      velArr[i * 4 + 2] = vz;
      velArr[i * 4 + 3] = life;

      paramArr[i * 3] = size;
      paramArr[i * 3 + 1] = mode;
      paramArr[i * 3 + 2] = rng.next();

      dummy.position.set(0, 0, 0);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    const g = this.mesh.geometry;
    g.setAttribute('aSpawn', new THREE.InstancedBufferAttribute(spawnArr, 4));
    g.setAttribute('aVelLife', new THREE.InstancedBufferAttribute(velArr, 4));
    g.setAttribute('aParams', new THREE.InstancedBufferAttribute(paramArr, 3));
  }

  public update(env: EnvironmentState, shipMatrixWorld: THREE.Matrix4, impactIntensity: number, shipSpeed = 3.4): void {
    const u = this.material.uniforms;
    u.uTime.value = env.time;
    (u.uSunDir.value as THREE.Vector3).copy(env.sunDirection);
    u.uCloudBreak.value = env.cloudBreak;
    u.uSunset.value = env.sunsetProgress;
    (u.uWindVel.value as THREE.Vector2).set(
      env.windDir.x * env.windSpeed * 0.65,
      env.windDir.y * env.windSpeed * 0.65
    );
    u.uShipSpeed.value = shipSpeed;
    (u.uShipMatrix.value as THREE.Matrix4).copy(shipMatrixWorld);
    u.uImpact.value = impactIntensity;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
