import { EnvironmentState } from '../core/SceneState';
import { ShipMotionSample } from '../ship/ShipDynamics';

/**
 * Cinema-Grade 100% Procedural Synchronized Web Audio API Maritime Soundscape (45-second arc).
 * Zero External Audio Files — every ocean wave, gust, creak, splash, and bronze ship's bell is synthesized live:
 * 1. Wide Stereo Ocean Sub-Rumble & Swell Bed (brown noise + slow LFO swell surge)
 * 2. Layered Maritime Wind (sweeping pink noise modulated by global wind gusts)
 * 3. Eerie Shroud & Rigging Wind Harmonics (delicate dual high-Q resonant whistling lines)
 * 4. Bow Cutwater & Bubbling Wake Surf (textured stereo hiss tied to speed & waterline proximity)
 * 5. Taut Heavy Canvas Breath & Gust Flutter (accentuated during Act III 19–27s rigging climb)
 * 6. Multi-Modal Oak Timber Groans & Deck Creaks (dual detuned resonant wood bursts driven by hull roll/pitch strain)
 * 7. Multi-Stage Hero Rogue Swell Slam (~30.8–33.5s: deep sub-bass hull thump + mid crash + cascading deck spray shower)
 * 8. Distant Bronze Ship's Bell Toll (~38.5s: authentic inharmonic bell partials ringing softly into the golden sunset)
 */
export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private whistleGain: GainNode | null = null;
  private whistleFilterA: BiquadFilterNode | null = null;
  private whistleFilterB: BiquadFilterNode | null = null;
  private surfGain: GainNode | null = null;
  private surfFilter: BiquadFilterNode | null = null;
  private flutterGain: GainNode | null = null;
  private flutterFilter: BiquadFilterNode | null = null;
  private impactGain: GainNode | null = null;
  private impactFilter: BiquadFilterNode | null = null;

  private enabled = false;
  private muted = true;
  private lastCreakTime = -10;
  private lastImpactPulseTime = -10;
  private lastBellTime = -10;

  public isMuted(): boolean {
    return this.muted;
  }

  public isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  public getMediaStream(): MediaStream | null {
    return this.streamDest ? this.streamDest.stream : null;
  }

  private createNoiseBuffer(ctx: AudioContext, type: 'white' | 'pink' | 'brown', seconds = 6): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      let lastBrown = 0;

      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        if (type === 'white') {
          data[i] = w * 0.48;
        } else if (type === 'pink') {
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.058;
          b6 = w * 0.115926;
        } else {
          lastBrown = (lastBrown + 0.018 * w) / 1.018;
          data[i] = lastBrown * 2.9;
        }
      }
    }
    return buffer;
  }

  public async enable(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -11;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 5.5;
      this.compressor.attack.value = 0.008;
      this.compressor.release.value = 0.28;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.streamDest = this.ctx.createMediaStreamDestination();
        this.compressor.connect(this.streamDest);
      }

      const brownBuf = this.createNoiseBuffer(this.ctx, 'brown', 7);
      const pinkBuf = this.createNoiseBuffer(this.ctx, 'pink', 6);
      const whiteBuf = this.createNoiseBuffer(this.ctx, 'white', 5);

      const startLoop = (buf: AudioBuffer, rate = 1.0) => {
        const src = this.ctx!.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.playbackRate.value = rate;
        src.start();
        return src;
      };

      // 1. Deep Rolling Ocean Sub-Rumble (35-135 Hz)
      const rumbleSrc = startLoop(brownBuf, 0.94);
      this.rumbleFilter = this.ctx.createBiquadFilter();
      this.rumbleFilter.type = 'lowpass';
      this.rumbleFilter.frequency.value = 98;
      this.rumbleFilter.Q.value = 0.8;
      this.rumbleGain = this.ctx.createGain();
      this.rumbleGain.gain.value = 0.34;
      rumbleSrc.connect(this.rumbleFilter).connect(this.rumbleGain).connect(this.masterGain);

      // 2. Layered Open-Sea Maritime Wind (broad pink noise)
      const windSrc = startLoop(pinkBuf, 1.0);
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 1.3;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.22;
      windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);

      // 3. Delicate Shroud & Rigging Wind-Whistle Harmonics (two resonant high-Q bands!)
      const whistleSrc = startLoop(pinkBuf, 1.07);
      this.whistleFilterA = this.ctx.createBiquadFilter();
      this.whistleFilterA.type = 'bandpass';
      this.whistleFilterA.frequency.value = 540;
      this.whistleFilterA.Q.value = 14.0;
      this.whistleFilterB = this.ctx.createBiquadFilter();
      this.whistleFilterB.type = 'bandpass';
      this.whistleFilterB.frequency.value = 845;
      this.whistleFilterB.Q.value = 16.0;
      this.whistleGain = this.ctx.createGain();
      this.whistleGain.gain.value = 0.02;
      whistleSrc.connect(this.whistleFilterA).connect(this.whistleGain);
      whistleSrc.connect(this.whistleFilterB).connect(this.whistleGain);
      this.whistleGain.connect(this.masterGain);

      // 4. Bow Cutwater Wash & Bubbling Wake Surf
      const surfSrc = startLoop(whiteBuf, 1.0);
      this.surfFilter = this.ctx.createBiquadFilter();
      this.surfFilter.type = 'bandpass';
      this.surfFilter.frequency.value = 1280;
      this.surfFilter.Q.value = 0.65;
      this.surfGain = this.ctx.createGain();
      this.surfGain.gain.value = 0.13;
      surfSrc.connect(this.surfFilter).connect(this.surfGain).connect(this.masterGain);

      // 5. Heavy Canvas Sail Breath & Rigging Tension
      const flutSrc = startLoop(pinkBuf, 0.92);
      this.flutterFilter = this.ctx.createBiquadFilter();
      this.flutterFilter.type = 'bandpass';
      this.flutterFilter.frequency.value = 170;
      this.flutterFilter.Q.value = 3.4;
      this.flutterGain = this.ctx.createGain();
      this.flutterGain.gain.value = 0.04;
      flutSrc.connect(this.flutterFilter).connect(this.flutterGain).connect(this.masterGain);

      // 6. Bow-Impact Cascading Spray Layer (surges dramatically at 30-34s Rogue Swell!)
      const impSrc = startLoop(whiteBuf, 0.96);
      this.impactFilter = this.ctx.createBiquadFilter();
      this.impactFilter.type = 'lowpass';
      this.impactFilter.frequency.value = 1100;
      this.impactGain = this.ctx.createGain();
      this.impactGain.gain.value = 0.0;
      impSrc.connect(this.impactFilter).connect(this.impactGain).connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Browser autoplay policy may hold AudioContext suspended until first pointer/key gesture
      }
    }
    this.enabled = true;
    this.muted = false;
    if (this.ctx.state === 'running') {
      this.setMasterLevel(0.84);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.setMasterLevel(muted ? 0.0 : 0.84);
    }
  }

  public setPaused(paused: boolean): void {
    if (!this.masterGain || !this.ctx || !this.enabled) return;
    if (paused) {
      this.setMasterLevel(0.0);
    } else if (!this.muted) {
      this.setMasterLevel(0.84);
    }
  }

  private setMasterLevel(val: number): void {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(val, this.ctx.currentTime, 0.08);
  }

  /**
   * Synthesizes a rich, realistic multi-modal wooden ship timber groan & creak.
   */
  private triggerWoodCreak(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const baseFreq = 58 + Math.random() * 46;
    const dur = 0.58 + Math.random() * 0.42;

    // Two slightly detuned resonant modes simulate heavy oak plank friction
    for (let m = 0; m < 2; m++) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = m === 0 ? 'sawtooth' : 'triangle';
      const f0 = baseFreq * (m === 0 ? 1.0 : 1.52);
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * (0.68 + Math.random() * 0.22), now + dur);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime((m === 0 ? 290 : 540) + Math.random() * 210, now);
      filter.Q.value = m === 0 ? 7.0 : 9.5;

      const peak = Math.min(0.11, (0.028 + intensity * 0.085) * (m === 0 ? 1.0 : 0.55));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.08 + m * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.05);
    }
  }

  /**
   * Multi-stage physical Rogue Swell bow impact: sub-bass hull thump + mid-water crash + spray shower.
   */
  private triggerWaveImpact(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Stage 1: Heavy chest-felt oak hull sub-bass slam
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(84, now);
    subOsc.frequency.exponentialRampToValueAtTime(25, now + 0.72);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(0.46, now + 0.035);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
    subOsc.connect(subGain).connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.96);

    // Stage 2: Mid-low hollow timber hull resonance knock
    const hullOsc = this.ctx.createOscillator();
    const hullGain = this.ctx.createGain();
    hullOsc.type = 'triangle';
    hullOsc.frequency.setValueAtTime(145, now + 0.02);
    hullOsc.frequency.exponentialRampToValueAtTime(62, now + 0.36);
    hullGain.gain.setValueAtTime(0.0001, now + 0.02);
    hullGain.gain.linearRampToValueAtTime(0.18, now + 0.05);
    hullGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    hullOsc.connect(hullGain).connect(this.masterGain);
    hullOsc.start(now + 0.02);
    hullOsc.stop(now + 0.45);
  }

  /**
   * Distant atmospheric cast-bronze 17th-century ship's bell ringing softly once at golden sunset!
   */
  private triggerSunsetBell(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Authentic bronze ship-bell inharmonic partial ratios
    const fBase = 587.3; // D5 strike tone
    const partials: Array<[number, number, number]> = [
      [0.50, 0.028, 3.8], // hum tone
      [1.00, 0.042, 3.1], // prime strike
      [1.19, 0.026, 2.4], // minor third tierce
      [1.50, 0.018, 1.9], // fifth quint
      [2.00, 0.022, 1.4], // nominal octave
      [2.76, 0.010, 0.9]  // shimmer overtone
    ];
    for (const [ratio, amp, decay] of partials) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(fBase * ratio, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    }
  }

  public update(env: EnvironmentState, motion: ShipMotionSample, isPlaying: boolean): void {
    if (!this.ctx || !this.enabled || this.muted || !isPlaying) return;

    const now = this.ctx.currentTime;
    const t = env.time;

    // Act weights synchronized to the stately 45-second storyboard
    const waterlineClose = Math.exp(-Math.pow((t - 14.5) / 4.8, 2));
    const riggingClose = Math.exp(-Math.pow((t - 24.5) / 3.8, 2));
    const heroSwellZone = Math.exp(-Math.pow((t - 31.2) / 2.6, 2));
    const finaleCalm = Math.max(0, Math.min(1, (t - 35.5) / 8.8));

    // Organic wave-crest surge modulation tied to actual real-time water height
    const swellMod = 0.85 + 0.25 * Math.sin(t * 0.72) + Math.max(0, motion.meanWaterY) * 0.08;

    // 1. Deep ocean rumble (heaviest during storm & hero swell, relaxes into calm sunset wash)
    const rumbleLevel = (0.28 + 0.28 * heroSwellZone + 0.14 * waterlineClose) * swellMod * (1.0 - 0.34 * finaleCalm);
    this.rumbleFilter?.frequency.setTargetAtTime(86 + 38 * heroSwellZone + 18 * waterlineClose - 20 * finaleCalm, now, 0.14);
    this.rumbleGain?.gain.setTargetAtTime(Math.min(0.62, rumbleLevel), now, 0.12);

    // 2. Layered maritime wind (swells with gusts & rigging altitude)
    const windFreq = 250 + env.gustFactor * 175 + riggingClose * 220 - finaleCalm * 95;
    const windLevel = (0.17 + 0.12 * env.gustFactor + 0.14 * riggingClose) * (1.0 - 0.26 * finaleCalm);
    this.windFilter?.frequency.setTargetAtTime(windFreq, now, 0.12);
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.12);

    // 3. Delicate shroud/rigging wind-whistle harmonics (rises subtly during Act III & squall gusts)
    const whistleLevel = (0.010 + 0.036 * riggingClose + 0.018 * heroSwellZone) * env.gustFactor * (1.0 - 0.55 * finaleCalm);
    this.whistleFilterA?.frequency.setTargetAtTime(510 + env.gustFactor * 75 + Math.sin(t * 0.9) * 28, now, 0.14);
    this.whistleFilterB?.frequency.setTargetAtTime(820 + env.gustFactor * 110 + Math.cos(t * 0.7) * 35, now, 0.14);
    this.whistleGain?.gain.setTargetAtTime(whistleLevel, now, 0.12);

    // 4. Bow cutwater wash & bubbling surf
    const surfLevel = (0.10 + 0.19 * waterlineClose + 0.22 * motion.impactIntensity) * (1.0 - 0.40 * finaleCalm);
    const surfFreq = 880 + waterlineClose * 580 + motion.impactIntensity * 820;
    this.surfFilter?.frequency.setTargetAtTime(surfFreq, now, 0.1);
    this.surfGain?.gain.setTargetAtTime(surfLevel, now, 0.1);

    // 5. Heavy taut canvas sail breath & occasional gust snap
    const flutterPulse = 0.58 + 0.42 * Math.sin(t * 6.8) * Math.cos(t * 2.9);
    const flutterLevel = (0.025 + 0.22 * riggingClose) * flutterPulse * env.gustFactor * (1.0 - 0.45 * finaleCalm);
    this.flutterFilter?.frequency.setTargetAtTime(145 + 90 * env.gustFactor, now, 0.08);
    this.flutterGain?.gain.setTargetAtTime(flutterLevel, now, 0.06);

    // 6. Heavy Wave Impact Cascading Spray Shower (30-34s)
    const splashLevel = Math.min(0.48, heroSwellZone * 0.46 + Math.max(0, motion.impactIntensity - 0.48) * 0.28);
    this.impactFilter?.frequency.setTargetAtTime(560 + splashLevel * 2400, now, 0.08);
    this.impactGain?.gain.setTargetAtTime(splashLevel, now, 0.08);

    // Trigger deep multi-stage wave slam right as bow hits the Rogue Swell (~31.0s)
    if (t >= 30.8 && t <= 31.8 && Math.abs(t - this.lastImpactPulseTime) > 5.0) {
      this.lastImpactPulseTime = t;
      this.triggerWaveImpact();
    }

    // Trigger a single soft distant bronze ship's bell toll during the serene sunset pullback (~38.5s)
    if (t >= 38.3 && t <= 39.2 && Math.abs(t - this.lastBellTime) > 8.0) {
      this.lastBellTime = t;
      this.triggerSunsetBell();
    }

    // Trigger organic oak hull timber creaks when ship rolls/pitches strongly
    if (motion.creakEnergy > 0.30 && (t - this.lastCreakTime > 2.2 || t < this.lastCreakTime)) {
      this.lastCreakTime = t;
      this.triggerWoodCreak(motion.creakEnergy);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
