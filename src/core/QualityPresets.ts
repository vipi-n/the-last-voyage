export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityConfig {
  level: QualityLevel;
  maxDpr: number;
  shadowMapSize: number;
  oceanRings: number;
  oceanAngles: number;
  sprayCount: number;
  cloudSteps: number;
  sailSegX: number;
  sailSegY: number;
  anisotropy: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityConfig> = {
  low: {
    level: 'low',
    maxDpr: 1.0,
    shadowMapSize: 1024,
    oceanRings: 110,
    oceanAngles: 136,
    sprayCount: 550,
    cloudSteps: 6,
    sailSegX: 18,
    sailSegY: 14,
    anisotropy: 2
  },
  medium: {
    level: 'medium',
    maxDpr: 1.5,
    shadowMapSize: 2048,
    oceanRings: 165,
    oceanAngles: 208,
    sprayCount: 1000,
    cloudSteps: 10,
    sailSegX: 26,
    sailSegY: 22,
    anisotropy: 8
  },
  high: {
    level: 'high',
    maxDpr: 2.0,
    shadowMapSize: 2048,
    oceanRings: 215,
    oceanAngles: 272,
    sprayCount: 1200,
    cloudSteps: 14,
    sailSegX: 34,
    sailSegY: 28,
    anisotropy: 16
  },
  ultra: {
    level: 'ultra',
    maxDpr: 2.0,
    shadowMapSize: 4096,
    oceanRings: 260,
    oceanAngles: 320,
    sprayCount: 1650,
    cloudSteps: 18,
    sailSegX: 38,
    sailSegY: 30,
    anisotropy: 16
  }
};
