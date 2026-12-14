uniform float uTime;
uniform vec2 uOceanCenter;
uniform vec4 uWaveA[8]; // (dirX, dirZ, amp, wavelength)
uniform vec4 uWaveB[8]; // (steepness, speed, phase, 0)
uniform vec4 uHeroDirSpeed; // (dirX, dirZ, speed, peakTime)
uniform vec4 uHeroParams;   // (wavelength, amp, steepness, sigma)
uniform vec4 uHeroTarget;   // (targetX, targetZ, 0, 0)
uniform mat4 uShipInvMatrix;
uniform float uShipSpeed;

varying vec3 vWorldPos;
varying vec3 vWaveNormal;
varying float vWaveHeight;
varying float vCrestFactor;
varying float vBowWaveMask;

const float TWO_PI = 6.28318530718;

// Exact parametric hull half-beam at waterline matching HullMath.ts for vertex depression
float approxHullHalfBeam(float z) {
  float u = clamp((z + 21.5) / 46.0, 0.0, 1.0);
  if (u <= 0.005 || u >= 0.995) return 0.0;
  float bowTaper = u > 0.56 ? pow(max(0.0, 1.0 - pow((u - 0.56) / 0.44, 1.85)), 0.56) : 1.0;
  float sternTaper = u < 0.56 ? (0.62 + 0.38 * pow(u / 0.56, 0.68)) : 1.0;
  return 6.7 * bowTaper * sternTaper;
}

void main() {
  // Base undisturbed world XZ position (mesh follows ship smoothly)
  vec2 baseXZ = uOceanCenter + position.xz;

  // Distance attenuation so ultra-far horizon (>1600m) smoothly settles for clean horizon line
  float radialDist = length(position.xz);
  float farAtten = 1.0 - smoothstep(1150.0, 2700.0, radialDist);

  vec3 disp = vec3(0.0);
  vec3 tx = vec3(1.0, 0.0, 0.0);
  vec3 tz = vec3(0.0, 0.0, 1.0);
  float crest = 0.0;

  // 8 directional Gerstner wave components (exact match to src/ocean/Waves.ts)
  for (int i = 0; i < 8; i++) {
    vec2 d = uWaveA[i].xy;
    float amp = uWaveA[i].z * farAtten;
    float wl = uWaveA[i].w;
    float steep = uWaveB[i].x;
    float spd = uWaveB[i].y;
    float ph = uWaveB[i].z;

    float k = TWO_PI / wl;
    float f = k * (dot(d, baseXZ) - spd * uTime) + ph;
    float s = sin(f);
    float c = cos(f);

    float q = steep / (k * max(uWaveA[i].z, 0.001) * 4.4);
    float qa = q * amp;

    disp.x += d.x * qa * c;
    disp.y += amp * s;
    disp.z += d.y * qa * c;

    float wa = k * amp;
    float qwa = q * wa;

    tx.x -= d.x * d.x * qwa * s;
    tx.y += d.x * wa * c;
    tx.z -= d.x * d.y * qwa * s;

    tz.x -= d.x * d.y * qwa * s;
    tz.y += d.y * wa * c;
    tz.z -= d.y * d.y * qwa * s;

    crest += max(0.0, s) * steep * (amp / 0.85);
  }

  // Hero Rogue Swell 3D short-crested wave mountain (exact match to Waves.ts — zero infinite straight bar!)
  vec2 hDir = uHeroDirSpeed.xy;
  float hSpeed = uHeroDirSpeed.z;
  float hPeakT = uHeroDirSpeed.w;
  float hWl = uHeroParams.x;
  float hAmp = uHeroParams.y * farAtten;
  float hSteep = uHeroParams.z;
  float hSigma = uHeroParams.w;

  vec2 relH = baseXZ - uHeroTarget.xy;
  float distAlong = dot(relH, hDir) - hSpeed * (uTime - hPeakT);
  float crossDist = -relH.x * hDir.y + relH.y * hDir.x;
  float env = exp(-(distAlong * distAlong) / (hSigma * hSigma)) * exp(-(crossDist * crossDist) / (68.0 * 68.0));

  if (env > 0.0005) {
    float kH = TWO_PI / hWl;
    float phaseH = kH * distAlong;
    float cosH = cos(phaseH);
    float sinH = sin(phaseH);
    float aH = hAmp * env;
    float qaH = (hSteep / kH) * env * farAtten;

    disp.x -= hDir.x * qaH * sinH;
    disp.y += aH * cosH;
    disp.z -= hDir.y * qaH * sinH;

    float dEnv = env * (-2.0 * distAlong / (hSigma * hSigma));
    float dY_ds = dEnv * hAmp * cosH - aH * kH * sinH;
    float dH_ds = -(dEnv * (hSteep / kH) * farAtten * sinH + qaH * kH * cosH);

    tx.x += hDir.x * hDir.x * dH_ds;
    tx.y += hDir.x * dY_ds;
    tx.z += hDir.x * hDir.y * dH_ds;

    tz.x += hDir.y * hDir.x * dH_ds;
    tz.y += hDir.y * dY_ds;
    tz.z += hDir.y * hDir.y * dH_ds;

    crest += max(0.0, cosH) * env * 1.35;
  }

  vec3 worldPos = vec3(baseXZ.x + disp.x, disp.y, baseXZ.y + disp.z);
  vec3 waveNormal = normalize(cross(tz, tx));

  // Local ship-space coordinates for Kelvin bow wave ridge & hull-interior depression
  vec3 shipLocal = (uShipInvMatrix * vec4(worldPos, 1.0)).xyz;
  float bowWaveMask = 0.0;

  if (shipLocal.z > -32.0 && shipLocal.z < 36.0 && abs(shipLocal.x) < 26.0) {
    float halfB = approxHullHalfBeam(shipLocal.z);
    float absX = abs(shipLocal.x);

    // Subtle physical bow wave swelling along bow shoulders & Kelvin arm divergence
    float behindBow = 24.5 - shipLocal.z;
    if (behindBow > -3.0 && behindBow < 38.0) {
      float kelvinX = halfB + max(0.0, behindBow) * 0.34;
      float distArm = abs(absX - kelvinX);
      float armRidge = exp(-pow(distArm / (1.8 + max(0.0, behindBow) * 0.065), 2.0));
      float bowDecay = smoothstep(-2.5, 2.0, behindBow) * exp(-max(0.0, behindBow) * 0.068);
      float ridgeH = armRidge * bowDecay * (0.48 * clamp(uShipSpeed / 3.2, 0.5, 1.5));
      worldPos.y += ridgeH;
      bowWaveMask = clamp(armRidge * bowDecay, 0.0, 1.0);
    }

    // Smoothly depress vertices strictly well inside the broad hull interior (zero bow stem gap!)
    if (shipLocal.z > -19.8 && shipLocal.z < 20.5 && halfB > 1.85) {
      float insideMask = smoothstep(halfB - 0.95, halfB - 2.15, absX);
      if (insideMask > 0.001) {
        worldPos.y -= insideMask * 5.6;
      }
    }
  }

  vWorldPos = worldPos;
  vWaveNormal = waveNormal;
  vWaveHeight = disp.y;
  vCrestFactor = clamp(crest, 0.0, 2.0);
  vBowWaveMask = bowWaveMask;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
