uniform float uTime;
uniform vec3 uSunDir;
uniform float uCloudBreak;
uniform float uSunset;
uniform float uMistDensity;
uniform vec2 uWindDir;
uniform mat4 uShipInvMatrix;
uniform vec3 uShipWorldPos;
uniform vec3 uLanternWorldPos;
uniform float uShipSpeed;
uniform float uImpactIntensity;
uniform vec4 uWakePoints[16]; // (worldX, worldZ, ageSec, widthScale)

varying vec3 vWorldPos;
varying vec3 vWaveNormal;
varying float vWaveHeight;
varying float vCrestFactor;
varying float vBowWaveMask;

// SKY_COMMON_INJECT

// Exact parametric hull half-beam matching HullMath.ts (uShipInvMatrix automatically handles SHIP_SCALE!)
float exactHullHalfBeam(float z, float y) {
  float u = clamp((z + 21.5) / 46.0, 0.0, 1.0);
  if (u <= 0.002 || u >= 0.998) return 0.0;
  float bowArg = max(0.0001, (u - 0.56) / 0.44);
  float bowTaper = u > 0.56 ? pow(max(0.0001, 1.0 - pow(bowArg, 1.85)), 0.56) : 1.0;
  float sternTaper = u < 0.56 ? (0.62 + 0.38 * pow(max(0.0001, u / 0.56), 0.68)) : 1.0;
  float maxB = 6.7 * bowTaper * sternTaper;
  float widestY = 0.85 + 0.55 * (1.0 - smoothstep(0.0, 0.35, u));
  if (y <= widestY) {
    float keelY = -5.0 + pow(max(0.0001, (u - 0.78) / 0.22), 2.3) * 4.4 * step(0.78, u)
                       + pow(max(0.0001, (0.14 - u) / 0.14), 2.0) * 1.1 * step(u, 0.14);
    float hFrac = clamp((y - keelY) / max(0.5, widestY - keelY), 0.0001, 1.0);
    float fullness = 0.44 + 0.24 * sin(u * 3.14159265);
    return maxB * pow(max(0.0001, sin(hFrac * 1.5707963)), 1.0 - fullness * 0.52);
  } else {
    float tFrac = clamp((y - widestY) / 5.5, 0.0001, 1.1);
    float bowFlare = smoothstep(0.76, 0.96, u);
    float tumble = (0.28 + 0.08 * (1.0 - u)) * (1.0 - bowFlare * 1.15);
    return maxB * (1.0 - tumble * pow(tFrac, 1.32));
  }
}

vec3 vnoiseD(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);

  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));

  float k0 = a;
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;

  float val = k0 + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
  vec2 grad = du * vec2(k1 + k3 * u.y, k2 + k3 * u.x);
  return vec3(val, grad);
}

/**
 * 6-Octave Wind-Oriented Dispersive Ocean Surface Slope (analytic C2 + crisp capillary micro-facets).
 */
vec2 computeOceanSlope(vec2 p, float t, float midDetail, float capDetail, float microDetail) {
  vec2 g = vec2(0.0);

  mat2 r1 = mat2(0.84, -0.54, 0.54, 0.84);
  mat2 r1T = mat2(0.84, 0.54, -0.54, 0.84);
  vec3 n1 = vnoiseD(r1 * p * vec2(0.22, 0.28) + vec2(-t * 0.56, -t * 0.85));
  g += (r1T * (n1.yz * vec2(0.22, 0.28))) * (0.68 * midDetail);

  mat2 r2 = mat2(-0.42, -0.91, 0.91, -0.42);
  mat2 r2T = mat2(-0.42, 0.91, -0.91, -0.42);
  vec3 n2 = vnoiseD(r2 * p * vec2(0.42, 0.52) + vec2(t * 0.65, -t * 1.02) + n1.x * 0.48);
  g += (r2T * (n2.yz * vec2(0.42, 0.52))) * (0.48 * midDetail);

  mat2 r3 = mat2(0.95, 0.31, -0.31, 0.95);
  mat2 r3T = mat2(0.95, -0.31, 0.31, 0.95);
  vec3 n3 = vnoiseD(r3 * p * vec2(0.88, 1.08) + vec2(-t * 1.24, t * 0.82) + n2.x * 0.36);
  g += (r3T * (n3.yz * vec2(0.88, 1.08))) * (0.30 * (midDetail * 0.50 + capDetail * 0.50));

  if (capDetail > 0.008) {
    float wFine = smoothstep(0.008, 0.44, capDetail);
    mat2 r4 = mat2(-0.71, 0.70, -0.70, -0.71);
    mat2 r4T = mat2(-0.71, -0.70, 0.70, -0.71);
    vec3 n4 = vnoiseD(r4 * p * vec2(2.05, 2.55) + vec2(t * 1.85, -t * 1.48));
    g += (r4T * (n4.yz * vec2(2.05, 2.55))) * (0.145 * wFine);

    mat2 r5 = mat2(0.28, -0.96, 0.96, 0.28);
    mat2 r5T = mat2(0.28, 0.96, -0.96, 0.28);
    vec3 n5 = vnoiseD(r5 * p * vec2(4.40, 5.20) + vec2(-t * 2.65, -t * 2.05));
    g += (r5T * (n5.yz * vec2(4.40, 5.20))) * (0.072 * wFine);
  }

  if (microDetail > 0.01) {
    float wMicro = smoothstep(0.01, 0.50, microDetail);
    mat2 r6 = mat2(-0.88, -0.47, 0.47, -0.88);
    mat2 r6T = mat2(-0.88, 0.47, -0.47, -0.88);
    vec3 n6 = vnoiseD(r6 * p * 9.20 + vec2(t * 3.80, -t * 3.10));
    g += (r6T * n6.yz) * (9.20 * 0.022 * wMicro);
  }
  return g;
}

vec3 evaluatePhotorealFoam(vec2 p, float t, float camDist) {
  vec2 w = uWindDir;
  vec2 wPerp = vec2(-w.y, w.x);
  vec2 windUV = vec2(dot(p, w), dot(p, wPerp));
  vec2 drift = vec2(-t * 0.42, t * 0.16);

  float warpA = vnoise(p * 0.28 + drift * 0.8);
  float warpB = vnoise(p * 0.28 - drift * 0.7 + vec2(5.2, 1.9));
  vec2 q = p + vec2(warpA - 0.5, warpB - 0.5) * 2.8;

  float fMacro = fbmCloudLow(q * 0.36 + drift);
  float fMed = fbmCloudLow(q * 1.42 - drift * 1.3);

  float cell1 = clamp(1.0 - abs(vnoise(q * 4.2 + drift * 1.8) * 2.0 - 1.0), 0.0001, 1.0);
  float cell2 = clamp(1.0 - abs(vnoise(q * 10.8 - drift * 2.4 + vec2(cell1 * 1.25)) * 2.0 - 1.0), 0.0001, 1.0);
  float cell3 = clamp(1.0 - abs(vnoise(q * 23.0 + drift * 3.1) * 2.0 - 1.0), 0.0001, 1.0);
  float microFade = exp(-camDist * 0.012);
  float web = pow(cell1, 2.7) * 0.48 + pow(cell2, 3.0) * 0.38 + pow(cell3, 3.0) * 0.18 * microFade;

  float spume = vnoise(windUV * vec2(0.45, 3.8) + vec2(-t * 0.82, 0.0));
  float micro = vnoise(q * 28.0 + drift * 3.5) * microFade;

  float langWarp = vnoise(windUV * 0.07 + vec2(-t * 0.12, 0.0)) * 3.2;
  float langLane = vnoise(vec2(windUV.x * 0.08 - t * 0.18, windUV.y * 0.52 + langWarp));
  float langFine = vnoise(vec2(windUV.x * 0.35 - t * 0.45, windUV.y * 2.4 + langWarp * 0.8));
  float langmuir = smoothstep(0.68, 0.90, langLane * 0.65 + langFine * 0.35) * web;

  float halo = clamp(fMacro * 0.52 + fMed * 0.48, 0.0, 1.0);
  float lace = clamp(fMacro * 0.20 + fMed * 0.22 + web * 0.54 + spume * 0.16 + micro * 0.14, 0.0, 1.0);
  return vec3(lace, halo, langmuir);
}

float D_GGX(float NdotH, float alpha) {
  float a2 = alpha * alpha;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * denom * denom + 0.00001);
}

void main() {
  // 1. Ship-local coordinates & crisp hull-interior cutout (automatically scales with SHIP_SCALE = 1.45!)
  vec3 shipLocal = (uShipInvMatrix * vec4(vWorldPos, 1.0)).xyz;
  float hullHalfB = exactHullHalfBeam(shipLocal.z, shipLocal.y);
  float absLocalX = abs(shipLocal.x);

  if (shipLocal.z > -20.6 && shipLocal.z < 22.0 && hullHalfB > 0.85 && absLocalX < hullHalfB - 0.52) {
    discard;
  }

  vec3 toCam = cameraPosition - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 0.0001);
  float sNorm = clamp((uSunset - 0.50) / 0.50, 0.0, 1.0);

  float nearDetail = exp(-camDist * 0.0082);
  float microFade = exp(-camDist * 0.020);
  float midDetail = exp(-camDist * 0.0016);
  float grazingAtten = smoothstep(0.04, 0.42, max(dot(vWaveNormal, V), 0.0));
  float capDetail = nearDetail * grazingAtten;
  float microDetail = microFade * grazingAtten;

  // 2. 6-Octave Wind-Aligned Analytical C2 Ocean Normals (razor-crisp glossy liquid chop!)
  vec2 slope = computeOceanSlope(vWorldPos.xz, uTime, midDetail, capDetail, microDetail);
  float bumpStrength = 1.04 * (0.48 + 0.52 * grazingAtten);
  vec3 waveGrad = vec3(-slope.x, 0.0, -slope.y) * bumpStrength;

  vec3 N = normalize(vWaveNormal + waveGrad);
  float rawNV = dot(N, V);
  N = normalize(N + V * smoothstep(0.20, -0.10, rawNV) * 0.36);

  // 3. Natural Hull Contact Collar, Kelvin Bow Wave, and Wide Colossal-Ship Stern Wake
  float hullContactDist = 999.0;
  float hullCollarFoam = 0.0;
  float bowFoam = 0.0;
  float wakeFoam = 0.0;
  float wakeTurbulence = 0.0;
  float wakeBubbles = 0.0;

  if (shipLocal.z > -25.0 && shipLocal.z < 29.0 && absLocalX < 18.0) {
    float zDist = max(0.0, max(-21.3 - shipLocal.z, shipLocal.z - 24.3));
    float xDist = max(0.0, absLocalX - hullHalfB);
    hullContactDist = length(vec2(xDist, zDist));

    float collarBase = exp(-hullContactDist * 1.12);
    float bowBias = smoothstep(-4.0, 22.0, shipLocal.z);
    hullCollarFoam = collarBase * (0.42 + 0.58 * bowBias + 0.34 * uImpactIntensity);
    wakeBubbles = max(wakeBubbles, exp(-hullContactDist * 0.44) * (0.48 + 0.46 * bowBias));

    float behindBow = 24.8 - shipLocal.z;
    if (behindBow > -2.5 && behindBow < 38.0) {
      float kelvinX = hullHalfB + max(0.0, behindBow) * 0.35;
      float dArm = abs(absLocalX - kelvinX);
      float armWidth = 1.25 + max(0.0, behindBow) * 0.072;
      float armMask = exp(-pow(dArm / armWidth, 2.0));
      float bowEnv = smoothstep(-2.0, 1.8, behindBow) * exp(-max(0.0, behindBow) * 0.062);
      bowFoam = armMask * bowEnv * (0.76 + 0.44 * uImpactIntensity);
      wakeBubbles = max(wakeBubbles, exp(-pow(dArm / (armWidth * 2.2), 2.0)) * bowEnv * 0.78);
    }
  }

  // Wide churning wake trailing the colossal 1.45x flagship's past course!
  float minWakeDist = 999.0;
  float matchedAge = 1.0;
  float matchedWidth = 1.0;
  vec2 wakeTangent = vec2(0.0, 1.0);
  for (int i = 0; i < 15; i++) {
    vec2 a = uWakePoints[i].xy;
    vec2 b = uWakePoints[i + 1].xy;
    vec2 ab = b - a;
    float abLenSq = max(dot(ab, ab), 0.0001);
    float proj = clamp(dot(vWorldPos.xz - a, ab) / abLenSq, 0.0, 1.0);
    vec2 closest = a + ab * proj;
    float d = length(vWorldPos.xz - closest);
    if (d < minWakeDist) {
      minWakeDist = d;
      matchedAge = mix(uWakePoints[i].z, uWakePoints[i + 1].z, proj);
      matchedWidth = mix(uWakePoints[i].w, uWakePoints[i + 1].w, proj);
      wakeTangent = normalize(ab);
    }
  }

  if (minWakeDist < 48.0 && matchedAge > 0.02) {
    float ageNorm = clamp(matchedAge / 36.0, 0.0, 1.0);
    float halfW = (7.2 + ageNorm * 21.0) * matchedWidth;
    float edgeMask = exp(-pow(minWakeDist / max(halfW, 0.5), 2.0));
    float outerBand = exp(-pow((minWakeDist - halfW * 0.76) / (2.5 + ageNorm * 3.6), 2.0));
    float centerWash = exp(-pow(minWakeDist / (4.2 + ageNorm * 6.0), 2.0));
    float decay = (1.0 - smoothstep(0.05, 1.0, ageNorm)) * smoothstep(0.0, 0.35, matchedAge);

    vec2 wakeUV = vec2(dot(vWorldPos.xz, wakeTangent), dot(vWorldPos.xz, vec2(-wakeTangent.y, wakeTangent.x)));
    float swirl = fbmCloudLow(wakeUV * vec2(0.20, 0.48) + vec2(uTime * 0.42, 0.0));

    wakeFoam = (centerWash * 0.64 + outerBand * 0.78) * decay * (0.48 + 0.74 * swirl);
    wakeBubbles = max(wakeBubbles, edgeMask * decay * 0.80);
    wakeTurbulence = edgeMask * decay;
  }

  if (wakeTurbulence > 0.01) {
    float wN1 = vnoise(vWorldPos.xz * 2.4 + uTime * 1.5) - 0.5;
    float wN2 = vnoise(vWorldPos.xz * 2.4 - uTime * 1.2 + 7.3) - 0.5;
    N = normalize(N + vec3(wN1, 0.0, wN2) * wakeTurbulence * 0.34 * midDetail);
  }

  // 4. Drifting Sunset Cloud Shadows Across Swells
  vec2 cloudShadowUV = vWorldPos.xz * 0.0020 + vec2(-0.018, 0.028) * uTime;
  float cloudPat = fbmCloudLow(cloudShadowUV);
  float sunCorridor = smoothstep(0.28, 0.66, cloudPat + uCloudBreak * 0.25);
  float directSunVis = mix(0.32, 1.0, sunCorridor);

  // 5. PHOTOREALISTIC DEEP OBSIDIAN-SLATE OPEN OCEAN OPTICS (ZERO fake neon cyan/blue glow!)
  float NdotV = clamp(dot(N, V), 0.001, 0.9999);
  float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
  float viewSunAlign = clamp(dot(-V, uSunDir), 0.0001, 1.0);

  // True Schlick Fresnel for glossy dark seawater (IOR 1.333 => F0 = 0.02):
  // Steep down-looking angles reveal deep ink-dark water; grazing angles mirror the warm sunset sky!
  float fresnel = 0.02 + 0.98 * pow(max(1.0 - NdotV, 0.0001), 5.0);
  fresnel = clamp(fresnel * (0.94 + 0.06 * nearDetail), 0.02, 0.985);

  float heightNorm = clamp((vWaveHeight + 2.4) / 5.2, 0.0, 1.0);
  float duskWater = mix(0.88, 0.68, sNorm);

  // Authentic deep North Atlantic seawater body: ink-dark charcoal-slate troughs & muted dark olive-slate swells
  vec3 abyssalCol = vec3(0.003, 0.006, 0.009);
  vec3 deepSeaCol = vec3(0.009, 0.022, 0.026);
  vec3 waterBody  = mix(abyssalCol, deepSeaCol, heightNorm * 0.45 + NdotL * 0.55) * duskWater;

  vec3 foamEval = evaluatePhotorealFoam(vWorldPos.xz, uTime, camDist);
  float lace = foamEval.x;
  float bubbleHalo = foamEval.y;
  float langmuir = foamEval.z;

  // Realistic muted aerated subsurface foam-wash (natural slate-seafoam, NEVER neon glowing cyan!)
  float crestTrigger = smoothstep(0.80, 1.48, vCrestFactor + smoothstep(1.30, 2.95, vWaveHeight) * 0.46);
  float subBubbleField = clamp(max(wakeBubbles * 0.72, crestTrigger * bubbleHalo * 0.42), 0.0, 1.0);
  vec3 aeratedSub = mix(vec3(0.032, 0.054, 0.056), vec3(0.048, 0.044, 0.042), sNorm) * (0.55 + 0.55 * directSunVis) * duskWater;
  waterBody = mix(waterBody, aeratedSub, subBubbleField * 0.50);

  // Physically grounded thin-crest subsurface translucency: ONLY visible where sunlight actually transmits through thin crests!
  // Zero self-luminous glow in shadow -> completely eliminates artificial neon-blue wave humps!
  vec3 sssDir = normalize(uSunDir + N * 0.45);
  float backLight = pow(clamp(dot(V, -sssDir), 0.0001, 1.0), 4.0);
  float thinCrest = smoothstep(0.65, 2.45, vWaveHeight) * clamp(vCrestFactor * 0.75 + 0.25, 0.0, 1.0);
  vec3 naturalSSS = mix(vec3(0.06, 0.14, 0.10), vec3(0.24, 0.12, 0.04), clamp(pow(viewSunAlign, 2.0) * 0.8 + sNorm * 0.3, 0.0, 1.0));
  waterBody += naturalSSS * backLight * thinCrest * directSunVis * duskWater * 0.85;

  // Subtle muted twilight ambient bounce on upward-facing wave slopes
  vec3 skyFill = mix(vec3(0.07, 0.065, 0.085), vec3(0.08, 0.052, 0.068), sNorm);
  waterBody += deepSeaCol * skyFill * (0.35 + 0.65 * N.y);

  // 6. Glossy Photorealistic Sunset Sky & Warm Cloud Reflections Across Crisp Wave Facets!
  vec3 R = reflect(-V, N);
  R.y = mix(0.018, max(R.y, 0.018), smoothstep(-0.08, 0.16, R.y));
  R = normalize(R);
  vec3 skyRefl = evalSky(R, uSunDir, uCloudBreak, uSunset, uMistDensity, uTime, 4, false);
  skyRefl *= mix(0.88, 0.72, sNorm);

  // Warm sunset horizon bounce gleaming across angled wave faces even when looking across the swells!
  float warmGrazing = pow(max(1.0 - NdotV, 0.0001), 2.4) * smoothstep(-0.1, 0.55, dot(N, normalize(vec3(uSunDir.x, 0.4, uSunDir.z))));
  vec3 sunsetSheen = mix(vec3(0.42, 0.22, 0.10), vec3(0.46, 0.16, 0.06), sNorm);
  skyRefl += sunsetSheen * warmGrazing * directSunVis * 0.48;

  // 7. Colossal Ship Contact Shadow & Rich Dark Hull Reflection
  float shipShadow = 1.0;
  if (shipLocal.z > -32.0 && shipLocal.z < 34.0 && absLocalX < 28.0) {
    float contactDark = exp(-hullContactDist * 0.22);
    shipShadow *= (1.0 - 0.66 * contactDark);

    vec3 sunLocal = (uShipInvMatrix * vec4(uShipWorldPos + uSunDir, 1.0)).xyz;
    vec2 shadowDir = -normalize(sunLocal.xz + vec2(0.0001));
    float alongShadow = dot(shipLocal.xz, shadowDir);
    float perpShadow = abs(dot(shipLocal.xz, vec2(-shadowDir.y, shadowDir.x)));
    if (alongShadow > -14.0 && alongShadow < 46.0) {
      float shadowMask = smoothstep(-14.0, 4.0, alongShadow) * (1.0 - smoothstep(14.0, 44.0, alongShadow));
      float widthMask = 1.0 - smoothstep(5.0, 17.5, perpShadow);
      shipShadow *= (1.0 - 0.48 * shadowMask * widthMask * (0.45 + 0.55 * directSunVis));
    }

    float reflHullMask = exp(-hullContactDist * 0.095) * smoothstep(-24.0, -14.0, shipLocal.z) * (1.0 - smoothstep(20.0, 28.0, shipLocal.z));
    skyRefl = mix(skyRefl, vec3(0.018, 0.011, 0.014), clamp(reflHullMask * 0.74 * (1.0 - NdotV * 0.4), 0.0, 0.74));
  }

  vec3 color = mix(waterBody * shipShadow, skyRefl * mix(0.56, 1.0, shipShadow), fresnel);

  // 8. Blazing Molten Gold & Rose-Copper Sunset Specular Road Across Sparkling Ripples!
  vec3 H = normalize(uSunDir + V);
  float NdotH = clamp(dot(N, H), 0.0, 1.0);
  float VdotH = clamp(dot(V, H), 0.0, 0.9999);
  float F_spec = 0.025 + 0.975 * pow(max(1.0 - VdotH, 0.0001), 5.0);

  float distRoughAdd = clamp(camDist * 0.00020 + pow(max(1.0 - NdotV, 0.0001), 2.3) * 0.12, 0.0, 0.28);
  float alphaMicro = 0.016 + distRoughAdd * 0.85;
  float alphaTight = 0.048 + distRoughAdd;
  float alphaBroad = 0.21 + distRoughAdd * 0.55;

  float specMicro = D_GGX(NdotH, alphaMicro) * 0.12 * (0.45 + 0.55 * nearDetail);
  float specTight = D_GGX(NdotH, alphaTight) * 0.24;
  float specBroad = D_GGX(NdotH, alphaBroad) * 0.30;
  float specTotal = min(specMicro + specTight + specBroad, 4.8) * F_spec * max(NdotL, 0.05) * directSunVis * shipShadow;

  vec3 sunSpecCol = mix(vec3(1.00, 0.64, 0.22), vec3(1.00, 0.32, 0.08), sNorm);
  color += sunSpecCol * specTotal * (1.85 - 0.35 * sNorm);

  // 9. Warm Stern Admiralty Lantern Reflections Shimmering Brightly on Darker Dusk Ripples!
  vec3 toLantern = uLanternWorldPos - vWorldPos;
  float lanternDist = length(toLantern);
  if (lanternDist < 78.0) {
    vec3 L_lan = toLantern / max(lanternDist, 0.001);
    vec3 H_lan = normalize(L_lan + V);
    float specLan = D_GGX(max(dot(N, H_lan), 0.0), 0.095);
    float atten = exp(-lanternDist * 0.052) * smoothstep(78.0, 16.0, lanternDist);
    float flicker = 0.91 + 0.09 * sin(uTime * 11.3 + vWorldPos.x * 0.7);
    color += vec3(1.0, 0.54, 0.14) * min(specLan * 0.54, 2.6) * atten * flicker * (2.1 + 0.9 * sNorm);
  }

  // 10. Crisp 3D-Lit Natural Seafoam Lace (creamy-amber sunlit froth + smoky dark-slate shadows!)
  float crestFoam = crestTrigger * smoothstep(0.46, 0.84, lace + crestTrigger * 0.18) * (0.80 * midDetail + 0.20);
  float shipFoamRaw = max(max(hullCollarFoam, bowFoam), wakeFoam);
  float shipFoam = clamp(
    smoothstep(0.28, 0.78, shipFoamRaw * (0.46 + 0.92 * lace)) + smoothstep(0.82, 1.25, shipFoamRaw) * 0.26,
    0.0,
    0.88
  );
  shipFoam = max(shipFoam, clamp(vBowWaveMask * smoothstep(0.40, 0.82, lace) * 0.76, 0.0, 0.76));
  float windStreaks = langmuir * 0.26 * midDetail * smoothstep(-0.6, 1.4, vWaveHeight);

  float totalFoam = clamp(crestFoam * 0.80 + shipFoam * 0.88 + windStreaks, 0.0, 0.88);
  totalFoam *= (1.0 - smoothstep(420.0, 1380.0, camDist));

  if (totalFoam > 0.005) {
    float foamRelief = 0.74 + 0.36 * smoothstep(0.32, 0.85, lace);
    vec3 foamShadowCol = mix(vec3(0.11, 0.11, 0.14), vec3(0.08, 0.07, 0.10), sNorm);
    vec3 foamLitCol = mix(vec3(0.84, 0.64, 0.46), vec3(0.78, 0.44, 0.26), sNorm) * duskWater;
    float foamSun = clamp(NdotL * 0.78 + 0.22, 0.0, 1.0) * directSunVis * shipShadow;
    vec3 foamCol = mix(foamShadowCol, foamLitCol, foamSun) * foamRelief;
    color = mix(color, foamCol, totalFoam);
  }

  // 11. Seamless Luminous Sunset Atmospheric Perspective
  vec3 horizDir = normalize(vec3(-V.x, 0.02, -V.z));
  vec3 mistCol = getHorizonMistColor(horizDir, uSunDir, uCloudBreak, uSunset, uMistDensity);
  float sunScatter = pow(clamp(dot(-V, uSunDir), 0.0001, 1.0), 4.5) * (0.34 + 0.22 * sNorm);
  mistCol += mix(vec3(1.0, 0.66, 0.30), vec3(1.0, 0.36, 0.10), sNorm) * sunScatter * 0.45;

  float fogDensity = mix(0.00072, 0.00105, sNorm);
  float fogFactor = 1.0 - exp(-pow(max(camDist * fogDensity, 0.0001), 1.38));
  fogFactor = clamp(fogFactor + smoothstep(1450.0, 2650.0, camDist), 0.0, 1.0);

  color = mix(color, mistCol, fogFactor);
  color = clamp(color, vec3(0.0), vec3(7.5));

  gl_FragColor = vec4(color, 1.0);
}
