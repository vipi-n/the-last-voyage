uniform vec3 uSunDir;
uniform float uCloudBreak;
uniform float uSunset;
uniform float uMistDensity;
uniform float uTime;
uniform int uCloudSteps;

varying vec3 vWorldDir;

// SKY_COMMON_INJECT

void main() {
  vec3 dir = normalize(vWorldDir);
  vec3 col = evalSky(dir, uSunDir, uCloudBreak, uSunset, uMistDensity, uTime, uCloudSteps, true);
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(7.0)), 1.0);
}
