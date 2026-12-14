// Shared cinema-grade procedural PURE SUNSET sky, sculpted velvety volumetric twilight clouds,
// rose-violet & molten-gold Rayleigh/Mie atmosphere, and high-altitude sunset cirrus.
// Used identically by sky.frag.glsl and ocean.frag.glsl for vivid colorful reflections in the water!

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Fast crisp cumulus cauliflower billow (analytical rounded dome noise — smooth & GPU-fast!)
float cumulusBillow(vec2 p) {
  float a = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
  float b = 1.0 - abs(vnoise(p * 2.13 + vec2(4.7, -2.3)) * 2.0 - 1.0);
  return clamp(a * a * 0.62 + b * b * 0.38, 0.0, 1.0);
}

float fbmCloudLow(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.05 + vec2(11.1, 5.7);
    a *= 0.5;
  }
  return v;
}

// Curved Earth-shell ray intersection distance (eliminates horizon cloud stretching!)
float cloudShellDist(float dirY, float altitudeKm) {
  float R = 6371.0;
  float y = max(dirY, 0.002);
  return sqrt(R * R * y * y + 2.0 * R * altitudeKm + altitudeKm * altitudeKm) - R * y;
}

vec3 getHorizonMistColor(vec3 dir, vec3 sunDir, float cloudBreak, float sunset, float mistDensity) {
  float sunAzDot = clamp(
    dot(normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0001)), normalize(vec3(sunDir.x, 0.0, sunDir.z) + vec3(0.0001))),
    0.0001,
    1.0
  );

  // Natural photographic dusk horizon (smoky charcoal-slate away from sun -> warm burnt amber & copper near sun; NO neon purple!)
  float sNorm = clamp((sunset - 0.50) / 0.50, 0.0, 1.0);
  float duskDim = mix(0.86, 0.68, sNorm);
  vec3 awayGold   = vec3(0.13, 0.13, 0.17);
  vec3 awayDeep   = vec3(0.065, 0.060, 0.088);
  vec3 midRose    = mix(vec3(0.48, 0.24, 0.20), vec3(0.38, 0.15, 0.14), sNorm);
  vec3 sunGold    = vec3(0.95, 0.48, 0.16);
  vec3 sunMolten  = vec3(0.88, 0.26, 0.08);

  vec3 awayCol = mix(awayGold, awayDeep, sNorm);
  vec3 sunSideCol = mix(sunGold, sunMolten, sNorm);

  float roseBand = pow(sunAzDot, 1.45);
  float goldBand = pow(sunAzDot, 3.10);
  vec3 base = mix(awayCol, midRose, roseBand * 0.72);
  base = mix(base, sunSideCol, clamp(goldBand * (0.68 + 0.32 * cloudBreak), 0.0, 1.0));
  return base * duskDim;
}

float sampleCloudDensity(
  vec2 worldKm,
  float heightFrac,
  vec3 dir,
  vec3 sunDir,
  float cloudBreak,
  float sunset,
  float time,
  bool highDetail
) {
  vec2 windDrift = vec2(-0.048, 0.095) * time;
  vec2 shear = vec2(-0.14, 0.24) * heightFrac;
  vec2 p = (worldKm + windDrift + shear) * 0.145;

  float warp = fbmCloudLow(p * 0.48 + vec2(2.7, -1.9));
  float rawMacro = fbmCloudLow(p * 0.78 + vec2(warp * 0.95, -warp * 0.75));
  float macro = smoothstep(0.25, 0.69, rawMacro);

  // Tight irregular sunlit cleft right around the sinking sun (preserves rich glowing framing clouds!)
  float sunAlign = clamp(dot(dir, sunDir), 0.0001, 1.0);
  float cleftEdge = 0.55 + 0.75 * vnoise(p * 2.2 + vec2(4.2, 1.7));
  float sunCleft = pow(sunAlign, 18.0) * (0.24 + 0.30 * cloudBreak) * cleftEdge;

  float hBot = smoothstep(0.0, 0.24, heightFrac);
  float hTop = 1.0 - smoothstep(0.32 + macro * 0.58, 1.0, heightFrac);
  float heightProfile = hBot * hTop;

  float baseMass = macro * heightProfile;
  if (baseMass < 0.07) return 0.0;

  float w1 = cumulusBillow(p * 2.25 + vec2(warp * 0.55, -warp * 0.40));
  float detail = w1;
  if (highDetail) {
    float w2 = cumulusBillow(p * 5.10 - windDrift * 0.25 + vec2(heightFrac * 0.45, -heightFrac * 0.35));
    float fFine = fbmCloudLow(p * 3.80 + vec2(w1 * 0.65, -w2 * 0.45));
    detail = w1 * 0.46 + w2 * 0.30 + fFine * 0.24;
  } else {
    detail = w1 * 0.68 + vnoise(p * 4.2 + w1 * 0.45) * 0.32;
  }

  float shape = baseMass * (0.58 + 0.62 * w1) - (1.0 - detail) * mix(0.14, 0.24, heightFrac);
  float threshold = mix(0.14, 0.19, cloudBreak * 0.65) + sunCleft;
  return clamp((shape - threshold) * 4.2, 0.0, 1.0);
}

// High-altitude wispy sunset cirrus catching glowing rose-magenta & apricot light overhead!
float sampleCirrus(vec2 worldKm, float time) {
  vec2 p = worldKm * 0.022 + vec2(-0.008, 0.014) * time;
  mat2 rot = mat2(0.86, -0.51, 0.51, 0.86);
  vec2 q = rot * p;
  float warp = fbmCloudLow(q * 0.9 + vec2(3.1, 7.4));
  float streak = fbmCloudLow(vec2(q.x * 0.75, q.y * 3.2) + vec2(warp * 1.4, -warp * 0.6));
  float wisp = vnoise(vec2(q.x * 1.8, q.y * 7.5) + warp * 1.8);
  return smoothstep(0.54, 0.82, streak * 0.68 + wisp * 0.32);
}

// Dual-lobe Henyey-Greenstein scattering phase function
float dualHG(float cosTheta, float g1, float g2, float blend) {
  float d1 = max(1.0 + g1 * g1 - 2.0 * g1 * cosTheta, 0.001);
  float p1 = (1.0 - g1 * g1) / (4.0 * 3.14159265 * pow(d1, 1.5));
  float d2 = max(1.0 + g2 * g2 - 2.0 * g2 * cosTheta, 0.001);
  float p2 = (1.0 - g2 * g2) / (4.0 * 3.14159265 * pow(d2, 1.5));
  return mix(p1, p2, blend);
}

vec3 evalSky(
  vec3 rawDir,
  vec3 sunDir,
  float cloudBreak,
  float sunset,
  float mistDensity,
  float time,
  int cloudSteps,
  bool highDetail
) {
  vec3 dir = normalize(rawDir);
  float y = clamp(dir.y, 0.0, 0.9999);
  float sunDot = clamp(dot(dir, sunDir), 0.0001, 1.0);
  float sunRawDot = dot(dir, sunDir);
  float sNorm = clamp((sunset - 0.50) / 0.50, 0.0, 1.0);

  // 1. Photographic Natural Sunset Dusk Sky (Smoky Slate-Indigo Zenith -> Muted Terracotta/Sienna -> Molten Amber Horizon!)
  float duskSkyDim = mix(0.86, 0.65, sNorm);
  vec3 zenithCol = mix(vec3(0.022, 0.028, 0.052), vec3(0.012, 0.014, 0.030), sNorm);
  vec3 midAway   = mix(vec3(0.095, 0.088, 0.125), vec3(0.052, 0.044, 0.070), sNorm);
  vec3 midRose   = mix(vec3(0.42, 0.20, 0.18), vec3(0.32, 0.12, 0.12), sNorm);
  vec3 midSun    = mix(vec3(0.78, 0.36, 0.14), vec3(0.68, 0.20, 0.07), sNorm);

  vec3 midCol = mix(midAway, midRose, pow(sunDot, 1.5) * 0.74);
  midCol = mix(midCol, midSun, pow(sunDot, 3.2) * 0.76);
  vec3 horizonCol = getHorizonMistColor(dir, sunDir, cloudBreak, sunset, mistDensity);

  float invY = max(1.0 - y, 0.0001);
  vec3 skyCol = mix(zenithCol, midCol * duskSkyDim, pow(invY, 1.45));
  skyCol = mix(skyCol, horizonCol, pow(invY, mix(3.4, 4.2, sNorm)));

  // 2. Focused Forward Mie Solar Glow (tight burning sunset aureole — never washes out the whole sky!)
  float mieWide  = pow(sunDot, 8.0)  * (0.18 + 0.08 * sNorm) * duskSkyDim;
  float mieTight = pow(sunDot, 44.0) * (0.44 + 0.24 * sNorm) * duskSkyDim;
  vec3 sunGlowCol = mix(vec3(1.00, 0.56, 0.20), vec3(1.00, 0.28, 0.07), sNorm);
  skyCol += sunGlowCol * (mieWide + mieTight) * smoothstep(-0.02, 0.05, dir.y);

  // 3. Crisp Burning Low-Horizon Solar Orb
  float sunDisc = smoothstep(0.99976, 0.99993, sunDot);
  vec3 discCol = mix(vec3(1.0, 0.76, 0.36), vec3(1.0, 0.38, 0.10), sNorm);
  skyCol += discCol * sunDisc * 4.2 * smoothstep(-0.005, 0.008, dir.y);

  // 4. High-Altitude Dusk Cirrus catching warm crimson-amber glow overhead
  if (dir.y > 0.015) {
    float cDist = cloudShellDist(dir.y, 8.8);
    vec2 cirrusKm = dir.xz * cDist;
    float cir = sampleCirrus(cirrusKm, time);
    if (cir > 0.01) {
      vec3 cirCol = mix(vec3(0.76, 0.34, 0.26), vec3(0.62, 0.18, 0.16), sNorm) * duskSkyDim;
      float cirLit = 0.40 + 0.60 * pow(sunDot, 1.8);
      float cirFade = smoothstep(0.015, 0.14, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y)) * 0.45;
      skyCol = mix(skyCol, cirCol * cirLit, cir * cirFade);
    }
  }

  // 5. Velvety Dramatic Sunset Dusk Clouds (dark plum-indigo bellies vs glowing ember-copper rims!)
  if (dir.y > 0.004) {
    float dBase = cloudShellDist(dir.y, 1.75);
    float dTopRaw = cloudShellDist(dir.y, 3.05);
    float marchSpan = min(dTopRaw - dBase, 5.2);
    float stepsF = float(max(cloudSteps, 2));
    float stepKm = marchSpan / stepsF;

    float jitter = highDetail
      ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))
      : 0.5;

    float transmittance = 1.0;
    vec3 cloudAccum = vec3(0.0);

    vec3 darkCore   = mix(vec3(0.042, 0.038, 0.056), vec3(0.022, 0.018, 0.032), sNorm);
    vec3 ambientTop = mix(vec3(0.16, 0.13, 0.16), vec3(0.10, 0.075, 0.10), sNorm);
    vec3 directSunCol = mix(vec3(0.95, 0.54, 0.22), vec3(0.92, 0.28, 0.09), sNorm) * duskSkyDim;

    float phase = dualHG(sunRawDot, 0.68, -0.24, 0.36);
    float silverLining = clamp(phase * 2.3, 0.24, 3.4);
    vec2 sunStepKm = sunDir.xz * 1.15;

    for (int i = 0; i < 18; i++) {
      if (i >= cloudSteps) break;
      float fi = (float(i) + jitter) / stepsF;
      float rayDist = dBase + fi * marchSpan;
      vec2 posKm = dir.xz * rayDist;

      float dens = sampleCloudDensity(posKm, fi, dir, sunDir, cloudBreak, sunset, time, highDetail);

      if (dens > 0.004) {
        float odSun = 0.0;
        odSun += sampleCloudDensity(posKm + sunStepKm * 0.50, clamp(fi + 0.09, 0.0, 1.0), dir, sunDir, cloudBreak, sunset, time, false) * 1.15;
        odSun += sampleCloudDensity(posKm + sunStepKm * 1.65, clamp(fi + 0.22, 0.0, 1.0), dir, sunDir, cloudBreak, sunset, time, false) * 1.55;

        float beer = exp(-odSun * 1.60);
        float powder = 0.30 + 0.70 * (1.0 - exp(-dens * 3.6));
        float lightEnergy = beer * powder;

        float verticalBounce = mix(1.30, 0.24, fi);
        float sunReach = 0.48 + 0.52 * pow(sunDot, 1.45);

        vec3 ambientTerm = mix(darkCore, ambientTop, clamp(fi * 0.85 + 0.10, 0.0, 1.0));
        vec3 directTerm  = directSunCol * lightEnergy * verticalBounce * silverLining * sunReach * 0.82;

        float underLit = (1.0 - fi) * exp(-dens * 1.25) * (0.28 + 0.72 * pow(sunDot, 1.7));
        vec3 underGlow = mix(vec3(0.95, 0.42, 0.18), vec3(0.88, 0.20, 0.06), sNorm) * underLit * 0.96 * duskSkyDim;

        vec3 sampleCol = ambientTerm + directTerm + underGlow;

        float alpha = 1.0 - exp(-dens * max(stepKm, 0.28) * 2.15);
        cloudAccum += transmittance * sampleCol * alpha;
        transmittance *= (1.0 - alpha);
        if (transmittance < 0.02) break;
      }
    }

    float distFade = exp(-dBase * 0.0052);
    vec3 cloudFinal = mix(horizonCol, cloudAccum + skyCol * transmittance, clamp(distFade, 0.26, 1.0));
    float horizonBlend = smoothstep(0.008, 0.11, dir.y);
    skyCol = mix(skyCol, cloudFinal, horizonBlend);
  }

  // 6. Seamless Glowing Sunset Horizon Mist Band
  float mistBand = exp(-abs(dir.y) * 12.5);
  skyCol = mix(skyCol, horizonCol, clamp(mistBand * 0.68, 0.0, 0.84));

  return clamp(skyCol, vec3(0.0), vec3(7.5));
}
