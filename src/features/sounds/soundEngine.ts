"use client";

import { SOUNDS_BY_ID } from "@/data/sounds";
import type {
  ActiveSound,
  NoiseColor,
  SoundItem,
  SoundSynthProfile,
  SynthFilterConfig,
  SynthImpulseConfig,
} from "@/types";

export const FADE_DURATION_SEC = 0.25;
export const NOISE_LOOP_SECONDS = 6;
const NOISE_CROSSFADE_SECONDS = 0.25;
const NOISE_WARMUP_SECONDS = 0.5;
const VOICE_CLEANUP_DELAY_MS = 290;

const noiseBufferCache = new WeakMap<AudioContext, Map<NoiseColor, AudioBuffer>>();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Generates a mathematically seamless stereo noise AudioBuffer using
 * Paul Kellet's 7-stage pink filter or a leaky-integrator brown filter,
 * with pre-roll warmup and an equal-power cosine/sine loop crossfade so
 * looping never introduces audible seams or clicks.
 */
export function generateSeamlessNoiseBuffer(
  ctx: AudioContext,
  color: NoiseColor,
  durationSec: number = NOISE_LOOP_SECONDS
): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const frameCount = Math.max(1, Math.floor(durationSec * sampleRate));
  const fadeSamples = Math.min(
    Math.floor(NOISE_CROSSFADE_SECONDS * sampleRate),
    Math.floor(frameCount / 4)
  );
  const warmupSamples = Math.floor(NOISE_WARMUP_SECONDS * sampleRate);
  const totalGenerated = frameCount + fadeSamples;

  const buffer = ctx.createBuffer(2, frameCount, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const channelData = buffer.getChannelData(ch);
    const raw = new Float32Array(totalGenerated);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let brownLast = 0;

    const nextSample = (): number => {
      const white = Math.random() * 2 - 1;
      if (color === "white") {
        return white * 0.5;
      }
      if (color === "pink") {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
        return clamp(pink, -1, 1);
      }
      // Brown noise via leaky integrator
      brownLast = (brownLast + 0.02 * white) / 1.02;
      return clamp(brownLast * 3.2, -1, 1);
    };

    // Warm up IIR state before capturing samples
    if (color !== "white") {
      for (let i = 0; i < warmupSamples; i += 1) {
        nextSample();
      }
    }

    for (let i = 0; i < totalGenerated; i += 1) {
      raw[i] = nextSample();
    }

    // Copy main segment
    for (let i = 0; i < frameCount; i += 1) {
      channelData[i] = raw[i];
    }

    // Equal-power crossfade the tail [frameCount..totalGenerated) into [0..fadeSamples)
    if (fadeSamples > 0) {
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        channelData[i] = raw[i] * fadeIn + raw[frameCount + i] * fadeOut;
      }
    }
  }

  return buffer;
}

function getCachedNoiseBuffer(ctx: AudioContext, color: NoiseColor): AudioBuffer {
  let ctxMap = noiseBufferCache.get(ctx);
  if (!ctxMap) {
    ctxMap = new Map<NoiseColor, AudioBuffer>();
    noiseBufferCache.set(ctx, ctxMap);
  }
  let cached = ctxMap.get(color);
  if (!cached) {
    cached = generateSeamlessNoiseBuffer(ctx, color, NOISE_LOOP_SECONDS);
    ctxMap.set(color, cached);
  }
  return cached;
}

function rampAudioParam(
  param: AudioParam,
  targetValue: number,
  now: number,
  durationSec: number = FADE_DURATION_SEC
): void {
  try {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(targetValue, now + durationSec);
  } catch {
    param.value = targetValue;
  }
}

function createAudioContextDefault(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

interface VoiceHandle {
  soundId: string;
  sound: SoundItem;
  volume: number;
  voiceGain: GainNode;
  stoppableNodes: Array<AudioScheduledSourceNode>;
  nodes: Array<AudioNode>;
  timers: Set<ReturnType<typeof setTimeout>>;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  stopping: boolean;
}

export interface SoundEngineOptions {
  createContext?: () => AudioContext | null;
}

/**
 * Clean-room Web Audio API real-time ambient soundscape synthesizer.
 * Synthesizes all 43 soundscapes in SOUNDS_CATALOG with zero external MP3s,
 * seamless 6-second stereo noise buffers, stochastic & rhythmic micro-impulses,
 * true stereo binaural beats, and click-free 250ms fade envelopes.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private readonly createContext: () => AudioContext | null;

  private voices = new Map<string, VoiceHandle>();
  private fadingVoices = new Set<VoiceHandle>();
  private desiredVolumes = new Map<string, number>();
  private isPlaying = false;
  private isMuted = false;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options?: SoundEngineOptions) {
    this.createContext = options?.createContext ?? createAudioContextDefault;
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;

    const ctx = this.createContext();
    if (!ctx) return null;

    this.ctx = ctx;
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    if (typeof ctx.createDynamicsCompressor === "function") {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -6;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.2;
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      this.compressor = compressor;
    } else {
      masterGain.connect(ctx.destination);
    }

    this.masterGain = masterGain;
    this.keepPlayingOnPhones();
    return ctx;
  }

  /** iOS mutes web audio with the ringer switch and stops it during phone calls. */
  private keepPlayingOnPhones(): void {
    if (typeof navigator !== "undefined" && "audioSession" in navigator) {
      (navigator.audioSession as { type: string }).type = "playback";
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibility);
    }
  }

  private handleVisibility = (): void => {
    if (document.visibilityState === "visible") this.updateMasterGain();
  };

  private effectiveMasterTarget(): number {
    return this.isPlaying && !this.isMuted && this.voices.size > 0 ? 1 : 0;
  }

  private updateMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    if (this.suspendTimer !== null) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    const target = this.effectiveMasterTarget();
    const now = this.ctx.currentTime;

    if (target > 0 && this.ctx.state !== "running" && this.ctx.state !== "closed") {
      void this.ctx.resume().catch(() => {});
    }

    rampAudioParam(this.masterGain.gain, target, now, FADE_DURATION_SEC);

    if (!this.isPlaying && this.ctx.state === "running") {
      const ctxRef = this.ctx;
      this.suspendTimer = setTimeout(() => {
        this.suspendTimer = null;
        if (!this.isPlaying && !this.disposed && ctxRef.state === "running") {
          void ctxRef.suspend().catch(() => {});
        }
      }, VOICE_CLEANUP_DELAY_MS);
    }
  }

  private buildFilterChain(
    ctx: AudioContext,
    source: AudioNode,
    filters: readonly SynthFilterConfig[],
    nodeBag: AudioNode[]
  ): { output: AudioNode; firstFilter: BiquadFilterNode | null } {
    let current: AudioNode = source;
    let firstFilter: BiquadFilterNode | null = null;

    for (const cfg of filters) {
      const biquad = ctx.createBiquadFilter();
      biquad.type = cfg.type;
      biquad.frequency.value = cfg.frequency;
      if (cfg.Q !== undefined) {
        biquad.Q.value = cfg.Q;
      }
      if (cfg.gain !== undefined) {
        biquad.gain.value = cfg.gain;
      }
      current.connect(biquad);
      nodeBag.push(biquad);
      if (!firstFilter) firstFilter = biquad;
      current = biquad;
    }

    return { output: current, firstFilter };
  }

  private createStereoPanner(
    ctx: AudioContext,
    pan: number
  ): AudioNode | null {
    if (typeof ctx.createStereoPanner !== "function") return null;
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    return panner;
  }

  private createVoice(sound: SoundItem, volume: number): VoiceHandle | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;

    const profile: SoundSynthProfile = sound.synthProfile;
    const nodes: AudioNode[] = [];
    const stoppableNodes: AudioScheduledSourceNode[] = [];
    const timers = new Set<ReturnType<typeof setTimeout>>();

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 0;
    voiceGain.connect(this.masterGain);
    nodes.push(voiceGain);

    // Optional LFO gain bus for amplitude-modulated layers
    const lfoGainBus = ctx.createGain();
    lfoGainBus.gain.value = 1;
    lfoGainBus.connect(voiceGain);
    nodes.push(lfoGainBus);

    let primaryFilter: BiquadFilterNode | null = null;

    // 1. Primary colored noise layer
    if (profile.noise) {
      const buffer = getCachedNoiseBuffer(ctx, profile.noise.color);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const { output, firstFilter } = this.buildFilterChain(
        ctx,
        src,
        profile.noise.filters,
        nodes
      );
      primaryFilter = firstFilter;

      const noiseGain = ctx.createGain();
      noiseGain.gain.value = profile.noise.gain;
      output.connect(noiseGain);
      noiseGain.connect(lfoGainBus);

      nodes.push(src, noiseGain);
      stoppableNodes.push(src);

      const offset = Math.random() * Math.max(0.1, buffer.duration - 0.1);
      src.start(0, offset);
    }

    // 2. Secondary colored noise layer
    if (profile.secondaryNoise) {
      const buffer = getCachedNoiseBuffer(ctx, profile.secondaryNoise.color);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const { output } = this.buildFilterChain(
        ctx,
        src,
        profile.secondaryNoise.filters,
        nodes
      );

      const secGain = ctx.createGain();
      secGain.gain.value = profile.secondaryNoise.gain;
      output.connect(secGain);
      secGain.connect(lfoGainBus);

      nodes.push(src, secGain);
      stoppableNodes.push(src);

      const offset = Math.random() * Math.max(0.1, buffer.duration - 0.1);
      src.start(0, offset);
    }

    // 3. Drone oscillator layers
    if (profile.drones && profile.drones.length > 0) {
      for (const drone of profile.drones) {
        const osc = ctx.createOscillator();
        osc.type = drone.waveform;
        osc.frequency.value = drone.frequency;
        if (drone.detune !== undefined) {
          osc.detune.value = drone.detune;
        }

        const droneGain = ctx.createGain();
        droneGain.gain.value = drone.gain;

        if (drone.waveform === "sawtooth") {
          const warm = ctx.createBiquadFilter();
          warm.type = "lowpass";
          warm.frequency.value = Math.max(400, drone.frequency * 4);
          osc.connect(warm);
          warm.connect(droneGain);
          nodes.push(warm);
        } else {
          osc.connect(droneGain);
        }

        droneGain.connect(lfoGainBus);
        nodes.push(osc, droneGain);
        stoppableNodes.push(osc);
        osc.start();
      }
    }

    // 4. LFO modulation (filter frequency or amplitude breathing)
    if (profile.lfo) {
      const lfoOsc = ctx.createOscillator();
      lfoOsc.type = profile.lfo.waveform ?? "sine";
      lfoOsc.frequency.value = profile.lfo.rateHz;

      const lfoDepth = ctx.createGain();

      if (profile.lfo.target === "frequency" && primaryFilter) {
        const baseFreq = primaryFilter.frequency.value;
        const safeDepthHz = Math.min(
          baseFreq * 0.72,
          Math.max(10, baseFreq * profile.lfo.depth)
        );
        lfoDepth.gain.value = safeDepthHz;
        lfoOsc.connect(lfoDepth);
        lfoDepth.connect(primaryFilter.frequency);
      } else {
        // Gain modulation centered around 1.0
        lfoDepth.gain.value = clamp(profile.lfo.depth * 0.45, 0.02, 0.48);
        lfoOsc.connect(lfoDepth);
        lfoDepth.connect(lfoGainBus.gain);
      }

      nodes.push(lfoOsc, lfoDepth);
      stoppableNodes.push(lfoOsc);
      lfoOsc.start();
    }

    // 5. True Stereo Binaural Beats (Hard Left = carrierHz, Hard Right = carrierHz + beatHz)
    if (profile.binaural) {
      const { carrierHz, beatHz, padGain } = profile.binaural;
      const leftOsc = ctx.createOscillator();
      const rightOsc = ctx.createOscillator();
      leftOsc.type = "sine";
      rightOsc.type = "sine";
      leftOsc.frequency.value = carrierHz;
      rightOsc.frequency.value = carrierHz + beatHz;

      const leftGain = ctx.createGain();
      const rightGain = ctx.createGain();
      leftGain.gain.value = padGain;
      rightGain.gain.value = padGain;

      const warmthFilter = ctx.createBiquadFilter();
      warmthFilter.type = "lowpass";
      warmthFilter.frequency.value = 1200;
      warmthFilter.Q.value = 0.7;

      if (typeof ctx.createChannelMerger === "function") {
        const merger = ctx.createChannelMerger(2);
        leftOsc.connect(leftGain);
        rightOsc.connect(rightGain);
        leftGain.connect(merger, 0, 0);
        rightGain.connect(merger, 0, 1);
        merger.connect(warmthFilter);
        warmthFilter.connect(voiceGain);
        nodes.push(merger);
      } else {
        leftOsc.connect(leftGain);
        rightOsc.connect(rightGain);
        leftGain.connect(warmthFilter);
        rightGain.connect(warmthFilter);
        warmthFilter.connect(voiceGain);
      }

      nodes.push(leftOsc, rightOsc, leftGain, rightGain, warmthFilter);
      stoppableNodes.push(leftOsc, rightOsc);
      leftOsc.start();
      rightOsc.start();
    }

    const handle: VoiceHandle = {
      soundId: sound.id,
      sound,
      volume: clamp(volume, 0, 1),
      voiceGain,
      stoppableNodes,
      nodes,
      timers,
      cleanupTimer: null,
      stopping: false,
    };

    // 6. Event / Impulse Texture Layer
    if (profile.impulses && profile.impulses.length > 0) {
      const stereoWidth = profile.stereoWidth ?? 0.7;
      for (const impulseCfg of profile.impulses) {
        if (impulseCfg.kind === "purr") {
          // Synthesize warm 26Hz AM-modulated purr continuously in Web Audio graph
          this.attachContinuousPurrLayer(ctx, impulseCfg, lfoGainBus, nodes, stoppableNodes);
        } else {
          this.startImpulseScheduler(ctx, handle, impulseCfg, stereoWidth);
        }
      }
    }

    // Smooth 250ms fade-in
    const targetGain = handle.volume * profile.masterGain;
    rampAudioParam(voiceGain.gain, targetGain, ctx.currentTime, FADE_DURATION_SEC);

    return handle;
  }

  private attachContinuousPurrLayer(
    ctx: AudioContext,
    cfg: SynthImpulseConfig,
    destination: AudioNode,
    nodes: AudioNode[],
    stoppableNodes: AudioScheduledSourceNode[]
  ): void {
    const carrier = ctx.createOscillator();
    carrier.type = "triangle";
    carrier.frequency.value = (cfg.minFreq + cfg.maxFreq) * 0.5;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cfg.maxFreq * 1.4;
    filter.Q.value = 1.1;

    const amGain = ctx.createGain();
    amGain.gain.value = cfg.gain * 0.6;

    const amOsc = ctx.createOscillator();
    amOsc.type = "sine";
    amOsc.frequency.value = cfg.ratePerSec; // 26Hz purr tremor

    const amDepth = ctx.createGain();
    amDepth.gain.value = cfg.gain * 0.5;

    carrier.connect(filter);
    filter.connect(amGain);
    amGain.connect(destination);

    amOsc.connect(amDepth);
    amDepth.connect(amGain.gain);

    nodes.push(carrier, filter, amGain, amOsc, amDepth);
    stoppableNodes.push(carrier, amOsc);
    carrier.start();
    amOsc.start();
  }

  private startImpulseScheduler(
    ctx: AudioContext,
    handle: VoiceHandle,
    cfg: SynthImpulseConfig,
    stereoWidth: number
  ): void {
    let beatIndex = 0;

    const scheduleNext = () => {
      if (handle.stopping || this.disposed) return;

      let delayMs: number;
      if (cfg.kind === "clock") {
        // Steady 1Hz mechanical tick-tock
        delayMs = Math.max(250, Math.round(1000 / Math.max(0.2, cfg.ratePerSec)));
      } else if (cfg.kind === "trainRhythm") {
        // Rhythmic commuter rail cadence
        delayMs = Math.round(randomBetween(1150, 1450));
      } else {
        // Exponential inter-arrival time (natural Poisson texture)
        const meanMs = 1000 / Math.max(0.05, cfg.ratePerSec);
        const u = Math.max(0.04, Math.random());
        delayMs = clamp(-Math.log(u) * meanMs, 35, Math.max(4500, meanMs * 3.5));
      }

      const timer = setTimeout(() => {
        handle.timers.delete(timer);
        if (handle.stopping || this.disposed) return;

        if (this.isPlaying && !this.isMuted && ctx.state === "running") {
          this.triggerImpulse(ctx, handle, cfg, stereoWidth, beatIndex);
          beatIndex += 1;
        }
        scheduleNext();
      }, delayMs);

      handle.timers.add(timer);
    };

    scheduleNext();
  }

  private triggerImpulse(
    ctx: AudioContext,
    handle: VoiceHandle,
    cfg: SynthImpulseConfig,
    stereoWidth: number,
    beatIndex: number
  ): void {
    const destination = handle.voiceGain;
    const now = ctx.currentTime;
    const pan = randomBetween(-stereoWidth, stereoWidth);
    const panner = this.createStereoPanner(ctx, pan);
    const targetOut: AudioNode = panner ?? destination;
    if (panner) {
      panner.connect(destination);
    }

    const disconnectPannerLater = (delaySec: number) => {
      if (!panner) return;
      const pannerTimer = setTimeout(() => {
        handle.timers.delete(pannerTimer);
        try {
          panner.disconnect();
        } catch {
          // Ignore already disconnected node
        }
      }, Math.ceil((delaySec + 0.15) * 1000));
      handle.timers.add(pannerTimer);
    };

    const spawnTone = (
      waveform: OscillatorType,
      startFreq: number,
      endFreq: number | null,
      startOffset: number,
      attackSec: number,
      decaySec: number,
      peakGain: number
    ) => {
      const t0 = now + startOffset;
      const osc = ctx.createOscillator();
      osc.type = waveform;
      osc.frequency.setValueAtTime(startFreq, t0);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, endFreq),
          t0 + decaySec
        );
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peakGain, t0 + attackSec);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec);

      osc.connect(env);
      env.connect(targetOut);
      osc.start(t0);
      osc.stop(t0 + decaySec + 0.03);
      osc.onended = () => {
        try {
          osc.disconnect();
          env.disconnect();
        } catch {
          // Ignore
        }
      };
    };

    const spawnFilteredBurst = (
      color: NoiseColor,
      filterType: BiquadFilterType,
      startFreq: number,
      endFreq: number | null,
      Q: number,
      startOffset: number,
      attackSec: number,
      decaySec: number,
      peakGain: number
    ) => {
      const t0 = now + startOffset;
      const buf = getCachedNoiseBuffer(ctx, color);
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(startFreq, t0);
      filter.Q.value = Q;
      if (endFreq !== null) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(25, endFreq),
          t0 + decaySec
        );
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(peakGain, t0 + attackSec);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec);

      src.connect(filter);
      filter.connect(env);
      env.connect(targetOut);

      const offset = Math.random() * Math.max(0.2, buf.duration - decaySec - 0.1);
      src.start(t0, offset, decaySec + 0.04);
      src.onended = () => {
        try {
          src.disconnect();
          filter.disconnect();
          env.disconnect();
        } catch {
          // Ignore
        }
      };
    };

    switch (cfg.kind) {
      case "raindrops": {
        const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.35, 1.0);
        spawnFilteredBurst("white", "bandpass", freq, freq * 0.7, 3.2, 0, 0.002, cfg.decaySec, gain);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "crackle":
      case "vinyl": {
        const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.25, 1.0);
        spawnFilteredBurst("white", "highpass", freq * 0.75, null, 1.4, 0, 0.001, cfg.decaySec, gain);
        if (Math.random() < 0.35) {
          spawnTone("triangle", freq, freq * 0.45, 0.002, 0.001, cfg.decaySec * 0.8, gain * 0.35);
        }
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "thunder": {
        const peakFreq = randomBetween(cfg.minFreq * 1.4, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.65, 1.0);
        spawnFilteredBurst(
          "brown",
          "lowpass",
          peakFreq,
          Math.max(32, cfg.minFreq * 0.75),
          1.2,
          0,
          0.18,
          cfg.decaySec,
          gain
        );
        // Distant secondary rumble roll
        spawnFilteredBurst(
          "brown",
          "lowpass",
          peakFreq * 0.85,
          36,
          0.9,
          0.35,
          0.25,
          cfg.decaySec * 0.85,
          gain * 0.65
        );
        disconnectPannerLater(cfg.decaySec + 0.4);
        break;
      }

      case "clock": {
        // Crisp alternating tick / tock
        const isTick = beatIndex % 2 === 0;
        const freq = isTick ? cfg.maxFreq : cfg.minFreq;
        spawnFilteredBurst("white", "bandpass", freq, freq * 0.85, 6.0, 0, 0.001, cfg.decaySec, cfg.gain);
        spawnTone("triangle", freq * 1.15, freq * 0.65, 0, 0.001, cfg.decaySec * 0.7, cfg.gain * 0.32);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "keys": {
        const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.5, 1.0);
        spawnFilteredBurst("white", "bandpass", freq, freq * 0.65, 2.8, 0, 0.001, cfg.decaySec, gain);
        // Subtle tactile keycap body thock
        spawnTone("sine", randomBetween(280, 440), 140, 0.002, 0.001, cfg.decaySec * 0.9, gain * 0.25);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "birds": {
        const base = randomBetween(cfg.minFreq, cfg.maxFreq * 0.85);
        const chirps = Math.random() < 0.55 ? 2 : 3;
        const gain = cfg.gain * randomBetween(0.45, 0.9);
        for (let i = 0; i < chirps; i += 1) {
          const f1 = base * randomBetween(0.92, 1.15);
          const f2 = f1 * randomBetween(1.12, 1.32);
          spawnTone("sine", f1, f2, i * 0.11, 0.015, cfg.decaySec, gain);
        }
        disconnectPannerLater(chirps * 0.12 + cfg.decaySec);
        break;
      }

      case "crickets": {
        const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.45, 0.85);
        for (let i = 0; i < 3; i += 1) {
          spawnTone("sine", freq, freq * 1.01, i * 0.042, 0.006, 0.036, gain);
        }
        disconnectPannerLater(0.18 + cfg.decaySec);
        break;
      }

      case "chime": {
        const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.55, 0.95);
        spawnTone("sine", freq, null, 0, 0.015, cfg.decaySec, gain);
        spawnTone("sine", freq * 2.0, null, 0.01, 0.015, cfg.decaySec * 0.6, gain * 0.35);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "bubbles": {
        const startFreq = randomBetween(cfg.minFreq, cfg.maxFreq * 0.7);
        const gain = cfg.gain * randomBetween(0.45, 0.95);
        spawnTone("sine", startFreq, startFreq * 1.75, 0, 0.008, cfg.decaySec, gain);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "chatter": {
        const formant = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.4, 0.9);
        spawnFilteredBurst("pink", "bandpass", formant, formant * randomBetween(0.85, 1.15), 4.2, 0, 0.045, cfg.decaySec, gain);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "whale": {
        const startFreq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const endFreq = startFreq * (Math.random() < 0.5 ? 0.68 : 1.38);
        const gain = cfg.gain * randomBetween(0.55, 0.9);
        spawnTone("sine", startFreq, endFreq, 0, 0.45, cfg.decaySec, gain);
        spawnTone("triangle", startFreq * 1.5, endFreq * 1.5, 0.05, 0.5, cfg.decaySec * 0.85, gain * 0.22);
        disconnectPannerLater(cfg.decaySec + 0.1);
        break;
      }

      case "pins": {
        const count = 4;
        const gain = cfg.gain * randomBetween(0.5, 0.9);
        for (let i = 0; i < count; i += 1) {
          const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
          spawnFilteredBurst("white", "bandpass", freq, freq * 0.75, 5.5, i * 0.045, 0.002, cfg.decaySec, gain * (1 - i * 0.15));
        }
        disconnectPannerLater(0.3 + cfg.decaySec);
        break;
      }

      case "trainRhythm": {
        const f1 = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.7, 1.0);
        // Classic rail-joint double clack (da-dum)
        spawnFilteredBurst("brown", "bandpass", f1, f1 * 0.7, 2.0, 0, 0.008, cfg.decaySec, gain);
        spawnFilteredBurst("brown", "bandpass", f1 * 1.15, f1 * 0.75, 2.2, 0.18, 0.008, cfg.decaySec, gain * 0.85);
        disconnectPannerLater(0.25 + cfg.decaySec);
        break;
      }

      case "utensils": {
        const freq = randomBetween(cfg.minFreq, cfg.maxFreq);
        const gain = cfg.gain * randomBetween(0.4, 0.85);
        spawnTone("sine", freq, null, 0, 0.002, cfg.decaySec, gain);
        spawnTone("sine", freq * 1.41, null, 0.003, 0.002, cfg.decaySec * 0.75, gain * 0.45);
        disconnectPannerLater(cfg.decaySec);
        break;
      }

      case "purr":
      default: {
        disconnectPannerLater(cfg.decaySec);
        break;
      }
    }
  }

  private destroyVoiceImmediately(handle: VoiceHandle): void {
    handle.stopping = true;
    if (handle.cleanupTimer !== null) {
      clearTimeout(handle.cleanupTimer);
      handle.cleanupTimer = null;
    }
    for (const timer of handle.timers) {
      clearTimeout(timer);
    }
    handle.timers.clear();

    for (const src of handle.stoppableNodes) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    }
    for (const node of handle.nodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected node
      }
    }
  }

  /**
   * Starts (or smoothly updates the volume of) a soundscape by catalog ID.
   */
  startSound(soundId: string, volume?: number): boolean {
    if (this.disposed) return false;
    const sound = SOUNDS_BY_ID[soundId];
    if (!sound) return false;

    const clampedVol = clamp(volume ?? sound.defaultVolume, 0, 1);
    this.desiredVolumes.set(soundId, clampedVol);

    const existing = this.voices.get(soundId);
    if (existing) {
      if (existing.stopping) {
        this.destroyVoiceImmediately(existing);
        this.voices.delete(soundId);
      } else {
        this.setVolume(soundId, clampedVol);
        this.updateMasterGain();
        return true;
      }
    }

    const handle = this.createVoice(sound, clampedVol);
    if (handle) {
      this.voices.set(soundId, handle);
      this.updateMasterGain();
    }
    return true;
  }

  /**
   * Smoothly adjusts an active sound's volume with a 250ms linear ramp.
   */
  setVolume(soundId: string, volume: number): void {
    const clampedVol = clamp(volume, 0, 1);
    if (this.desiredVolumes.has(soundId)) {
      this.desiredVolumes.set(soundId, clampedVol);
    }

    const handle = this.voices.get(soundId);
    if (!handle || handle.stopping || !this.ctx) return;

    handle.volume = clampedVol;
    const targetGain = clampedVol * handle.sound.synthProfile.masterGain;
    rampAudioParam(handle.voiceGain.gain, targetGain, this.ctx.currentTime, FADE_DURATION_SEC);
  }

  /**
   * Smoothly fades out a soundscape over 250ms and tears down its audio nodes.
   */
  stopSound(soundId: string): void {
    this.desiredVolumes.delete(soundId);
    const handle = this.voices.get(soundId);
    if (!handle) return;

    handle.stopping = true;
    for (const timer of handle.timers) {
      clearTimeout(timer);
    }
    handle.timers.clear();

    if (this.ctx) {
      rampAudioParam(handle.voiceGain.gain, 0, this.ctx.currentTime, FADE_DURATION_SEC);
    }

    this.voices.delete(soundId);
    this.fadingVoices.add(handle);
    handle.cleanupTimer = setTimeout(() => {
      this.fadingVoices.delete(handle);
      this.destroyVoiceImmediately(handle);
    }, VOICE_CLEANUP_DELAY_MS);

    this.updateMasterGain();
  }

  /**
   * Smoothly fades out and stops every active soundscape.
   */
  stopAll(): void {
    const ids = Array.from(this.voices.keys());
    this.desiredVolumes.clear();
    for (const id of ids) {
      this.stopSound(id);
    }
  }

  /**
   * Sets global playback state with smooth 250ms fade-in/fade-out.
   */
  setPlaying(playing: boolean): void {
    if (this.disposed) return;
    this.isPlaying = playing;
    if (playing) {
      // Ensure voices exist for any queued desired sounds
      for (const [id, vol] of this.desiredVolumes.entries()) {
        if (!this.voices.has(id)) {
          const sound = SOUNDS_BY_ID[id];
          if (sound) {
            const handle = this.createVoice(sound, vol);
            if (handle) {
              this.voices.set(id, handle);
            }
          }
        }
      }
    }
    this.updateMasterGain();
  }

  /**
   * Mutes or unmutes all ambient audio cleanly (e.g. from Shared Rooms banner).
   */
  setMuted(muted: boolean): void {
    if (this.disposed) return;
    this.isMuted = muted;
    this.updateMasterGain();
  }

  /**
   * Declaratively reconciles engine voices with a list of active sounds,
   * play state, and mute state.
   */
  syncSounds(
    activeSounds: readonly ActiveSound[],
    isPlaying: boolean,
    isMuted: boolean
  ): void {
    if (this.disposed) return;
    this.isPlaying = isPlaying;
    this.isMuted = isMuted;

    const nextIds = new Set(activeSounds.map((s) => s.id));

    // Stop sounds no longer present
    for (const existingId of Array.from(this.voices.keys())) {
      if (!nextIds.has(existingId)) {
        this.stopSound(existingId);
      }
    }
    for (const existingId of Array.from(this.desiredVolumes.keys())) {
      if (!nextIds.has(existingId)) {
        this.desiredVolumes.delete(existingId);
      }
    }

    // Start or update volumes for active sounds
    for (const item of activeSounds) {
      if (!SOUNDS_BY_ID[item.id]) continue;
      if (isPlaying) {
        this.startSound(item.id, item.volume);
      } else {
        this.desiredVolumes.set(item.id, clamp(item.volume, 0, 1));
        if (this.voices.has(item.id)) {
          this.setVolume(item.id, item.volume);
        }
      }
    }

    this.updateMasterGain();
  }

  getActiveVoiceIds(): string[] {
    return Array.from(this.voices.keys());
  }

  getState(): { isPlaying: boolean; isMuted: boolean; voiceCount: number } {
    return {
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      voiceCount: this.voices.size,
    };
  }

  /**
   * Tears down all active voices, clears timers, and closes the AudioContext.
   */
  dispose(): void {
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibility);
    }
    this.disposed = true;
    this.isPlaying = false;

    if (this.suspendTimer !== null) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    for (const handle of this.voices.values()) {
      this.destroyVoiceImmediately(handle);
    }
    this.voices.clear();

    for (const handle of this.fadingVoices) {
      this.destroyVoiceImmediately(handle);
    }
    this.fadingVoices.clear();
    this.desiredVolumes.clear();

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
      this.masterGain = null;
    }

    if (this.compressor) {
      try {
        this.compressor.disconnect();
      } catch {
        // Ignore
      }
      this.compressor = null;
    }

    if (this.ctx) {
      const ctxRef = this.ctx;
      this.ctx = null;
      if (ctxRef.state !== "closed") {
        void ctxRef.close().catch(() => {});
      }
    }
  }
}

let sharedEngine: SoundEngine | null = null;

export function getSoundEngine(): SoundEngine {
  if (!sharedEngine) {
    sharedEngine = new SoundEngine();
  }
  return sharedEngine;
}

export function disposeSoundEngine(): void {
  if (sharedEngine) {
    sharedEngine.dispose();
    sharedEngine = null;
  }
}
