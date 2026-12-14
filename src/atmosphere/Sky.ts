import * as THREE from 'three';
import skyCommonRaw from '../shaders/skyCommon.glsl?raw';
import skyVertRaw from '../shaders/sky.vert.glsl?raw';
import skyFragRaw from '../shaders/sky.frag.glsl?raw';
import { EnvironmentState } from '../core/SceneState';
import { QualityConfig } from '../core/QualityPresets';

export class SkyAndLighting {
  public readonly skyDome: THREE.Mesh;
  public readonly skyMaterial: THREE.ShaderMaterial;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly lanternLight: THREE.PointLight;
  public readonly deckLanternLight: THREE.PointLight;
  public readonly mistCurtain: THREE.Mesh;
  private readonly mistMat: THREE.ShaderMaterial;

  private readonly goldenSunColor = new THREE.Color(0xffb45a);
  private readonly roseAmberSunColor = new THREE.Color(0xff843e);
  private readonly moltenSunColor = new THREE.Color(0xff521c);
  private readonly goldenSkyColor = new THREE.Color(0x9a7a96);
  private readonly twilightSkyColor = new THREE.Color(0x704e7e);
  private readonly warmSeaBounce = new THREE.Color(0x462b34);
  private readonly deepSeaBounce = new THREE.Color(0x3a1e2a);

  private readonly tmpCol = new THREE.Color();
  private readonly tmpCol2 = new THREE.Color();

  // 4 pure sunset procedural PMREM IBL maps (Golden -> Amber-Rose -> Crimson -> Molten Twilight)
  private envStages: THREE.WebGLRenderTarget[] = [];
  private activeEnvStage = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, quality: QualityConfig) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const stageParams = [
      // 0: Radiant Golden Sunset (t = 0..12s)
      {
        skyBot: [0.95, 0.58, 0.28],
        skyTop: [0.14, 0.14, 0.30],
        seaTop: [0.36, 0.24, 0.20],
        seaBot: [0.04, 0.08, 0.14],
        sunCol: [1.00, 0.72, 0.34],
        sunStr: 1.45,
        sunDir: [0.42, 0.15, 0.89]
      },
      // 1: Rich Amber-Rose Sunset (t = 12..24s)
      {
        skyBot: [0.98, 0.48, 0.22],
        skyTop: [0.12, 0.10, 0.26],
        seaTop: [0.38, 0.20, 0.18],
        seaBot: [0.03, 0.06, 0.12],
        sunCol: [1.00, 0.58, 0.24],
        sunStr: 1.65,
        sunDir: [0.39, 0.10, 0.91]
      },
      // 2: Burning Crimson-Copper Sunset (t = 24..36s)
      {
        skyBot: [0.98, 0.38, 0.16],
        skyTop: [0.10, 0.07, 0.22],
        seaTop: [0.36, 0.16, 0.15],
        seaBot: [0.03, 0.05, 0.10],
        sunCol: [1.00, 0.46, 0.16],
        sunStr: 1.80,
        sunDir: [0.36, 0.06, 0.93]
      },
      // 3: Deep Molten Sunset & Royal Violet Dusk (t = 36..45s)
      {
        skyBot: [0.96, 0.30, 0.12],
        skyTop: [0.08, 0.05, 0.20],
        seaTop: [0.34, 0.14, 0.14],
        seaBot: [0.02, 0.04, 0.09],
        sunCol: [1.00, 0.38, 0.12],
        sunStr: 1.95,
        sunDir: [0.33, 0.04, 0.94]
      }
    ];

    for (const sp of stageParams) {
      const envScene = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(20, 24, 16);
      const envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          uSkyBot: { value: new THREE.Vector3(...sp.skyBot) },
          uSkyTop: { value: new THREE.Vector3(...sp.skyTop) },
          uSeaTop: { value: new THREE.Vector3(...sp.seaTop) },
          uSeaBot: { value: new THREE.Vector3(...sp.seaBot) },
          uSunCol: { value: new THREE.Vector3(...sp.sunCol) },
          uSunStr: { value: sp.sunStr },
          uSunDir: { value: new THREE.Vector3(...sp.sunDir).normalize() }
        },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform vec3 uSkyBot;
          uniform vec3 uSkyTop;
          uniform vec3 uSeaTop;
          uniform vec3 uSeaBot;
          uniform vec3 uSunCol;
          uniform float uSunStr;
          uniform vec3 uSunDir;
          varying vec3 vP;
          void main() {
            vec3 d = normalize(vP);
            vec3 sky = mix(uSkyBot, uSkyTop, pow(max(d.y, 0.0), 0.62));
            vec3 sea = mix(uSeaTop, uSeaBot, max(-d.y, 0.0));
            vec3 col = d.y >= 0.0 ? sky : sea;
            float sun = pow(max(dot(d, uSunDir), 0.0), 7.0);
            col += uSunCol * sun * uSunStr;
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      envScene.add(new THREE.Mesh(envGeo, envMat));
      this.envStages.push(pmrem.fromScene(envScene, 0.04));
      envGeo.dispose();
      envMat.dispose();
    }

    scene.environment = this.envStages[0].texture;
    scene.environmentIntensity = 1.12;
    pmrem.dispose();

    // 1. Procedural Volumetric Sculpted Sunset Sky Dome
    const fragShader = skyFragRaw.replace('// SKY_COMMON_INJECT', skyCommonRaw);
    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: skyVertRaw,
      fragmentShader: fragShader,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.4, 0.12, 0.9).normalize() },
        uCloudBreak: { value: 0.7 },
        uSunset: { value: 0.6 },
        uMistDensity: { value: 0.56 },
        uTime: { value: 0 },
        uCloudSteps: { value: quality.cloudSteps }
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true
    });

    const domeGeom = new THREE.SphereGeometry(3400, 48, 32);
    this.skyDome = new THREE.Mesh(domeGeom, this.skyMaterial);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    scene.add(this.skyDome);

    // 2. Primary Key Sunset Sun Light (expanded frustum cleanly covers the GIANT 1.85x 4-tier flagship!)
    this.sunLight = new THREE.DirectionalLight(0xffaa55, 3.6);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 360;
    const d = 78;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d + 24;
    this.sunLight.shadow.camera.bottom = -d + 16;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.036;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 3. Twilight Rose-Violet Sky + Warm Sunset Ocean Bounce Fill
    this.hemiLight = new THREE.HemisphereLight(this.goldenSkyColor, this.warmSeaBounce, 1.08);
    scene.add(this.hemiLight);

    // 4. Soft Sunset Lavender Rim Fill (gives sculptural wood-grain relief on shaded starboard & stern sides!)
    this.rimLight = new THREE.DirectionalLight(0x886c9e, 0.58);
    scene.add(this.rimLight);
    scene.add(this.rimLight.target);

    // 5. Warm Flickering Stern Admiralty Lantern Point Light (scaled to GIANT sterncastle!)
    this.lanternLight = new THREE.PointLight(0xff9430, 82.0, 68.0, 1.45);
    scene.add(this.lanternLight);

    // 6. Warm Quarterdeck & Midship Deck Lantern Fill Light
    this.deckLanternLight = new THREE.PointLight(0xff9c3e, 38.0, 48.0, 1.5);
    scene.add(this.deckLanternLight);

    // Hidden mist curtain kept for interface compatibility (pure clear golden sunset atmosphere!)
    this.mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0xc27858) } },
      vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `void main(){ discard; }`
    });
    this.mistCurtain = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mistMat);
    this.mistCurtain.visible = false;
    scene.add(this.mistCurtain);

    // Warm sunset rose-amber distant atmospheric haze
    scene.fog = new THREE.FogExp2(0x865042, 0.00072);
  }

  public setQuality(quality: QualityConfig): void {
    this.skyMaterial.uniforms.uCloudSteps.value = quality.cloudSteps;
    if (this.sunLight.shadow.mapSize.x !== quality.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  public update(
    scene: THREE.Scene,
    env: EnvironmentState,
    cameraPos: THREE.Vector3,
    shipPos: THREE.Vector3,
    lanternWorldPos: THREE.Vector3,
    deckLanternWorldPos?: THREE.Vector3
  ): void {
    this.skyDome.position.copy(cameraPos);

    // Normalized progress across our pure-sunset range [0.56 .. 1.0] -> [0 .. 1]
    const sNorm = Math.max(0, Math.min(1, (env.sunsetProgress - 0.56) / 0.44));
    const stageIdx = Math.min(3, Math.floor(sNorm * 3.8));
    if (stageIdx !== this.activeEnvStage && this.envStages[stageIdx]) {
      this.activeEnvStage = stageIdx;
      scene.environment = this.envStages[stageIdx].texture;
    }
    // Gradually dim IBL reflections as sun drops toward the horizon (rich dusk chiaroscuro!)
    scene.environmentIntensity = 0.68 - 0.24 * sNorm;

    const u = this.skyMaterial.uniforms;
    (u.uSunDir.value as THREE.Vector3).copy(env.sunDirection);
    u.uCloudBreak.value = env.cloudBreak;
    u.uSunset.value = env.sunsetProgress;
    u.uMistDensity.value = env.mistDensity;
    u.uTime.value = env.time;

    // Position sun shadow frustum tightly around the GIANT flagship
    this.sunLight.position.copy(shipPos).addScaledVector(env.sunDirection, 165);
    this.sunLight.target.position.set(shipPos.x, shipPos.y + 24, shipPos.z);
    this.sunLight.target.updateMatrixWorld();

    // Physical falling sunset sun intensity & reddening: warm grazing golden -> deep ember crimson dusk!
    if (sNorm < 0.5) {
      this.sunLight.color.lerpColors(this.goldenSunColor, this.roseAmberSunColor, sNorm * 2.0);
    } else {
      this.sunLight.color.lerpColors(this.roseAmberSunColor, this.moltenSunColor, (sNorm - 0.5) * 2.0);
    }
    this.sunLight.intensity = 2.35 - 1.15 * sNorm;

    // Ambient skylight & sea bounce fall naturally into moody twilight as the sun sets
    this.hemiLight.color.lerpColors(this.goldenSkyColor, this.twilightSkyColor, sNorm);
    this.hemiLight.groundColor.lerpColors(this.warmSeaBounce, this.deepSeaBounce, sNorm);
    this.hemiLight.intensity = 0.62 - 0.28 * sNorm;

    // Subtle twilight violet rim fill (keeps dark oak readable without washing out sunset shadows!)
    this.rimLight.position.set(shipPos.x - 64, shipPos.y + 42, shipPos.z - 42);
    this.rimLight.target.position.set(shipPos.x, shipPos.y + 12, shipPos.z);
    this.rimLight.target.updateMatrixWorld();
    this.tmpCol.setHex(0x7c6290);
    this.tmpCol2.setHex(0x4a3b6e);
    this.rimLight.color.lerpColors(this.tmpCol, this.tmpCol2, sNorm);
    this.rimLight.intensity = 0.30 - 0.16 * sNorm;

    // Warm flickering admiralty stern lanterns & deck lanterns stand out vividly against falling dusk!
    this.lanternLight.position.copy(lanternWorldPos);
    const flickerA = 0.90 + 0.10 * Math.sin(env.time * 13.7) * Math.cos(env.time * 5.3);
    this.lanternLight.intensity = (64.0 + 48.0 * sNorm) * flickerA;

    if (deckLanternWorldPos) {
      this.deckLanternLight.position.copy(deckLanternWorldPos);
    } else {
      this.deckLanternLight.position.set(shipPos.x, shipPos.y + 11.0, shipPos.z - 9.0);
    }
    const flickerB = 0.92 + 0.08 * Math.sin(env.time * 10.9 + 1.4) * Math.cos(env.time * 6.7);
    this.deckLanternLight.intensity = (26.0 + 24.0 * sNorm) * flickerB;

    // Deepening twilight crimson-indigo distant haze
    if (scene.fog instanceof THREE.FogExp2) {
      this.tmpCol.setHex(0x5c3636);
      this.tmpCol2.setHex(0x361c28);
      scene.fog.color.lerpColors(this.tmpCol, this.tmpCol2, sNorm);
      scene.fog.density = 0.00068 + 0.00022 * sNorm;
    }
  }

  public dispose(): void {
    this.skyDome.geometry.dispose();
    this.skyMaterial.dispose();
    this.mistCurtain.geometry.dispose();
    this.mistMat.dispose();
    for (const rt of this.envStages) rt.dispose();
    this.envStages = [];
  }
}
