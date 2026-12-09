export const SOUND_CATEGORIES = [
  'All',
  'Weather',
  'Nature',
  'Lifestyle',
  'Interior',
  'Focus',
  'Niche',
] as const;

export type SoundCategoryFilter = (typeof SOUND_CATEGORIES)[number];
export type SoundCategory = Exclude<SoundCategoryFilter, 'All'>;

export type AlertSoundId =
  | 'sparkle'
  | 'TrainArrival'
  | 'CommuterJingle'
  | 'gameShow'
  | 'airport'
  | 'soft'
  | 'chime'
  | 'piano'
  | 'success'
  | 'levelUp'
  | 'applause'
  | 'none';

export type NoiseColor = 'white' | 'pink' | 'brown';

export interface SynthFilterConfig {
  type: 'lowpass' | 'highpass' | 'bandpass' | 'peaking' | 'notch';
  frequency: number;
  Q?: number;
  gain?: number;
}

export interface SynthLfoConfig {
  rateHz: number;
  depth: number;
  target: 'gain' | 'frequency';
  waveform?: 'sine' | 'triangle';
}

export type SynthImpulseKind =
  | 'raindrops'
  | 'crackle'
  | 'thunder'
  | 'birds'
  | 'crickets'
  | 'chime'
  | 'keys'
  | 'clock'
  | 'bubbles'
  | 'chatter'
  | 'whale'
  | 'pins'
  | 'vinyl'
  | 'purr'
  | 'trainRhythm'
  | 'utensils';

export interface SynthImpulseConfig {
  kind: SynthImpulseKind;
  ratePerSec: number;
  gain: number;
  minFreq: number;
  maxFreq: number;
  decaySec: number;
}

export interface SynthBinauralConfig {
  carrierHz: number;
  beatHz: number;
  padGain: number;
}

export interface SynthDroneLayer {
  waveform: 'sine' | 'triangle' | 'sawtooth';
  frequency: number;
  gain: number;
  detune?: number;
}

export interface SoundSynthProfile {
  noise?: {
    color: NoiseColor;
    gain: number;
    filters: SynthFilterConfig[];
  };
  secondaryNoise?: {
    color: NoiseColor;
    gain: number;
    filters: SynthFilterConfig[];
  };
  lfo?: SynthLfoConfig;
  impulses?: SynthImpulseConfig[];
  binaural?: SynthBinauralConfig;
  drones?: SynthDroneLayer[];
  masterGain: number;
  stereoWidth?: number;
}

export interface SoundItem {
  id: string;
  name: string;
  emoji: string;
  tags: SoundCategory[];
  categories: SoundCategory[];
  description?: string;
  defaultVolume: number;
  synthProfile: SoundSynthProfile;
}

export interface AlertNote {
  frequency: number;
  startSec: number;
  durationSec: number;
  waveform: 'sine' | 'triangle' | 'square' | 'sawtooth' | 'noise';
  gain: number;
  attackSec?: number;
  releaseSec?: number;
  filterFreq?: number;
}

export interface AlertSoundItem {
  id: AlertSoundId;
  label: string;
  name: string;
  emoji: string;
  notes: AlertNote[];
}

export const MAX_SIMULTANEOUS_SOUNDS = 5;

export const SOUNDS_CATALOG: readonly SoundItem[] = [
  {
    id: 'rain',
    name: 'Rain',
    emoji: '☔️',
    tags: ['Weather'],
    categories: ['Weather'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.62,
        filters: [
          { type: 'highpass', frequency: 280, Q: 0.6 },
          { type: 'lowpass', frequency: 3800, Q: 0.7 },
        ],
      },
      lfo: { rateHz: 0.08, depth: 0.14, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'raindrops', ratePerSec: 18, gain: 0.18, minFreq: 1100, maxFreq: 4200, decaySec: 0.035 },
      ],
      masterGain: 0.7,
      stereoWidth: 0.8,
    },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    emoji: '🌊',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.72,
        filters: [{ type: 'lowpass', frequency: 900, Q: 0.8 }],
      },
      secondaryNoise: {
        color: 'pink',
        gain: 0.34,
        filters: [{ type: 'bandpass', frequency: 1400, Q: 0.7 }],
      },
      lfo: { rateHz: 0.11, depth: 0.45, target: 'frequency', waveform: 'sine' },
      masterGain: 0.72,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'cafe',
    name: 'Bustling Café',
    emoji: '☕️',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.5,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.48,
        filters: [
          { type: 'bandpass', frequency: 650, Q: 0.65 },
          { type: 'lowpass', frequency: 2400, Q: 0.7 },
        ],
      },
      lfo: { rateHz: 0.18, depth: 0.16, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'chatter', ratePerSec: 6, gain: 0.2, minFreq: 260, maxFreq: 950, decaySec: 0.22 },
        { kind: 'utensils', ratePerSec: 0.8, gain: 0.14, minFreq: 2200, maxFreq: 5200, decaySec: 0.14 },
      ],
      masterGain: 0.68,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'AirplaneCabin',
    name: 'Airplane Cabin',
    emoji: '🛩️',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.5,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.8,
        filters: [{ type: 'lowpass', frequency: 420, Q: 0.9 }],
      },
      secondaryNoise: {
        color: 'pink',
        gain: 0.25,
        filters: [{ type: 'bandpass', frequency: 1200, Q: 1.4 }],
      },
      drones: [
        { waveform: 'sine', frequency: 88, gain: 0.14 },
        { waveform: 'triangle', frequency: 176, gain: 0.05, detune: 4 },
      ],
      lfo: { rateHz: 0.06, depth: 0.08, target: 'gain', waveform: 'sine' },
      masterGain: 0.7,
      stereoWidth: 0.4,
    },
  },
  {
    id: 'ExamHall',
    name: 'Exam Hall',
    emoji: '🙇',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.45,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.3,
        filters: [
          { type: 'highpass', frequency: 180, Q: 0.7 },
          { type: 'lowpass', frequency: 1500, Q: 0.7 },
        ],
      },
      impulses: [
        { kind: 'keys', ratePerSec: 1.6, gain: 0.1, minFreq: 1400, maxFreq: 3200, decaySec: 0.045 },
        { kind: 'clock', ratePerSec: 1.0, gain: 0.08, minFreq: 900, maxFreq: 1100, decaySec: 0.02 },
      ],
      masterGain: 0.62,
      stereoWidth: 0.7,
    },
  },
  {
    id: 'CommuterTrain',
    name: 'Commuter Train',
    emoji: '🚃',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.5,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.74,
        filters: [{ type: 'lowpass', frequency: 560, Q: 0.8 }],
      },
      drones: [{ waveform: 'triangle', frequency: 64, gain: 0.1 }],
      lfo: { rateHz: 0.32, depth: 0.18, target: 'frequency', waveform: 'triangle' },
      impulses: [
        { kind: 'trainRhythm', ratePerSec: 2.2, gain: 0.22, minFreq: 95, maxFreq: 210, decaySec: 0.09 },
      ],
      masterGain: 0.7,
      stereoWidth: 0.65,
    },
  },
  {
    id: 'JapaneseLibrary',
    name: 'Japanese Library',
    emoji: '📚',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.45,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.24,
        filters: [{ type: 'lowpass', frequency: 1200, Q: 0.6 }],
      },
      impulses: [
        { kind: 'keys', ratePerSec: 1.1, gain: 0.09, minFreq: 1600, maxFreq: 3800, decaySec: 0.06 },
        { kind: 'chatter', ratePerSec: 0.5, gain: 0.06, minFreq: 300, maxFreq: 700, decaySec: 0.18 },
      ],
      masterGain: 0.6,
      stereoWidth: 0.75,
    },
  },
  {
    id: 'NYCMorning',
    name: 'NYC Morning',
    emoji: '🚕',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.55,
        filters: [{ type: 'bandpass', frequency: 340, Q: 0.6 }],
      },
      secondaryNoise: {
        color: 'pink',
        gain: 0.28,
        filters: [{ type: 'bandpass', frequency: 1100, Q: 0.8 }],
      },
      lfo: { rateHz: 0.14, depth: 0.22, target: 'frequency', waveform: 'sine' },
      impulses: [
        { kind: 'chatter', ratePerSec: 3.5, gain: 0.13, minFreq: 280, maxFreq: 850, decaySec: 0.2 },
        { kind: 'chime', ratePerSec: 0.2, gain: 0.08, minFreq: 420, maxFreq: 680, decaySec: 0.3 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'LightRain',
    name: 'Light Rain',
    emoji: '☔️',
    tags: ['Weather'],
    categories: ['Weather'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'white',
        gain: 0.34,
        filters: [
          { type: 'highpass', frequency: 750, Q: 0.7 },
          { type: 'lowpass', frequency: 4800, Q: 0.6 },
        ],
      },
      impulses: [
        { kind: 'raindrops', ratePerSec: 12, gain: 0.16, minFreq: 1800, maxFreq: 5200, decaySec: 0.028 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'HeavyRain',
    name: 'Heavy Rain',
    emoji: '🌧️',
    tags: ['Weather'],
    categories: ['Weather'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.82,
        filters: [
          { type: 'highpass', frequency: 160, Q: 0.6 },
          { type: 'lowpass', frequency: 5200, Q: 0.6 },
        ],
      },
      secondaryNoise: {
        color: 'brown',
        gain: 0.42,
        filters: [{ type: 'lowpass', frequency: 480, Q: 0.8 }],
      },
      lfo: { rateHz: 0.12, depth: 0.18, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'raindrops', ratePerSec: 32, gain: 0.24, minFreq: 900, maxFreq: 4800, decaySec: 0.04 },
      ],
      masterGain: 0.74,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'Thunderstorm',
    name: 'Thunderstorm',
    emoji: '⛈️',
    tags: ['Weather'],
    categories: ['Weather'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.74,
        filters: [
          { type: 'highpass', frequency: 180, Q: 0.6 },
          { type: 'lowpass', frequency: 4400, Q: 0.7 },
        ],
      },
      secondaryNoise: {
        color: 'brown',
        gain: 0.5,
        filters: [{ type: 'lowpass', frequency: 220, Q: 0.9 }],
      },
      lfo: { rateHz: 0.07, depth: 0.28, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'raindrops', ratePerSec: 26, gain: 0.2, minFreq: 1000, maxFreq: 4500, decaySec: 0.038 },
        { kind: 'thunder', ratePerSec: 0.14, gain: 0.55, minFreq: 45, maxFreq: 135, decaySec: 2.8 },
      ],
      masterGain: 0.76,
      stereoWidth: 0.95,
    },
  },
  {
    id: 'Fireplace',
    name: 'Fireplace',
    emoji: '🔥',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.64,
        filters: [{ type: 'lowpass', frequency: 320, Q: 0.8 }],
      },
      lfo: { rateHz: 0.35, depth: 0.24, target: 'gain', waveform: 'triangle' },
      impulses: [
        { kind: 'crackle', ratePerSec: 11, gain: 0.32, minFreq: 1400, maxFreq: 6800, decaySec: 0.018 },
      ],
      masterGain: 0.72,
      stereoWidth: 0.6,
    },
  },
  {
    id: 'Campfire',
    name: 'Campfire',
    emoji: '🪵',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.54,
        filters: [{ type: 'lowpass', frequency: 420, Q: 0.7 }],
      },
      secondaryNoise: {
        color: 'pink',
        gain: 0.18,
        filters: [{ type: 'bandpass', frequency: 900, Q: 0.8 }],
      },
      lfo: { rateHz: 0.28, depth: 0.26, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'crackle', ratePerSec: 14, gain: 0.36, minFreq: 1800, maxFreq: 7400, decaySec: 0.022 },
        { kind: 'crickets', ratePerSec: 0.8, gain: 0.06, minFreq: 3800, maxFreq: 4600, decaySec: 0.14 },
      ],
      masterGain: 0.72,
      stereoWidth: 0.8,
    },
  },
  {
    id: 'Office',
    name: 'Office',
    emoji: '🏢',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.45,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.36,
        filters: [
          { type: 'highpass', frequency: 140, Q: 0.7 },
          { type: 'lowpass', frequency: 1800, Q: 0.7 },
        ],
      },
      impulses: [
        { kind: 'keys', ratePerSec: 4.5, gain: 0.12, minFreq: 1600, maxFreq: 3600, decaySec: 0.025 },
        { kind: 'chatter', ratePerSec: 2.2, gain: 0.11, minFreq: 280, maxFreq: 780, decaySec: 0.2 },
      ],
      masterGain: 0.64,
      stereoWidth: 0.75,
    },
  },
  {
    id: 'Wind',
    name: 'Wind',
    emoji: '🌬️',
    tags: ['Weather'],
    categories: ['Weather'],
    defaultVolume: 0.52,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.66,
        filters: [{ type: 'bandpass', frequency: 520, Q: 2.2 }],
      },
      secondaryNoise: {
        color: 'brown',
        gain: 0.38,
        filters: [{ type: 'lowpass', frequency: 280, Q: 0.8 }],
      },
      lfo: { rateHz: 0.14, depth: 0.55, target: 'frequency', waveform: 'sine' },
      masterGain: 0.7,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'WhiteNoise',
    name: 'White Noise',
    emoji: '🧠',
    description: 'Balanced static for focus or noise-blocking',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.4,
    synthProfile: {
      noise: {
        color: 'white',
        gain: 0.48,
        filters: [
          { type: 'highpass', frequency: 120, Q: 0.5 },
          { type: 'lowpass', frequency: 9500, Q: 0.5 },
        ],
      },
      masterGain: 0.55,
      stereoWidth: 0.5,
    },
  },
  {
    id: 'PinkNoise',
    name: 'Pink Noise',
    emoji: '🧠',
    description: 'Deep, calming hum',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.65,
        filters: [{ type: 'lowpass', frequency: 5500, Q: 0.5 }],
      },
      masterGain: 0.66,
      stereoWidth: 0.5,
    },
  },
  {
    id: 'BrownNoise',
    name: 'Brown Noise',
    emoji: '🧠',
    description: 'Warm, earthy rumble',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.55,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.85,
        filters: [{ type: 'lowpass', frequency: 700, Q: 0.6 }],
      },
      masterGain: 0.74,
      stereoWidth: 0.5,
    },
  },
  {
    id: 'WavesGamma',
    name: 'Binaural: Gamma',
    emoji: '🙇',
    description: 'Problem-solving, high mental activity',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.45,
    synthProfile: {
      binaural: { carrierHz: 200, beatHz: 40, padGain: 0.28 },
      noise: {
        color: 'pink',
        gain: 0.14,
        filters: [{ type: 'lowpass', frequency: 900, Q: 0.7 }],
      },
      masterGain: 0.62,
      stereoWidth: 1,
    },
  },
  {
    id: 'WavesBeta',
    name: 'Binaural: Beta',
    emoji: '👨‍💻',
    description: 'Focus and concentration',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.45,
    synthProfile: {
      binaural: { carrierHz: 200, beatHz: 18, padGain: 0.28 },
      noise: {
        color: 'pink',
        gain: 0.14,
        filters: [{ type: 'lowpass', frequency: 850, Q: 0.7 }],
      },
      masterGain: 0.62,
      stereoWidth: 1,
    },
  },
  {
    id: 'WavesAlpha',
    name: 'Binaural: Alpha',
    emoji: '💆',
    description: 'Relaxation and positive thinking',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.45,
    synthProfile: {
      binaural: { carrierHz: 200, beatHz: 10, padGain: 0.28 },
      noise: {
        color: 'pink',
        gain: 0.15,
        filters: [{ type: 'lowpass', frequency: 750, Q: 0.7 }],
      },
      masterGain: 0.62,
      stereoWidth: 1,
    },
  },
  {
    id: 'WavesTheta',
    name: 'Binaural: Theta',
    emoji: '🧘',
    description: 'Meditation and creativity',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.45,
    synthProfile: {
      binaural: { carrierHz: 180, beatHz: 6, padGain: 0.28 },
      noise: {
        color: 'brown',
        gain: 0.16,
        filters: [{ type: 'lowpass', frequency: 520, Q: 0.7 }],
      },
      masterGain: 0.62,
      stereoWidth: 1,
    },
  },
  {
    id: 'WavesDelta',
    name: 'Binaural: Delta',
    emoji: '😴',
    description: 'Sleep and restoration',
    tags: ['Focus'],
    categories: ['Focus'],
    defaultVolume: 0.45,
    synthProfile: {
      binaural: { carrierHz: 150, beatHz: 2, padGain: 0.3 },
      noise: {
        color: 'brown',
        gain: 0.2,
        filters: [{ type: 'lowpass', frequency: 400, Q: 0.7 }],
      },
      masterGain: 0.62,
      stereoWidth: 1,
    },
  },
  {
    id: 'StreetCafe',
    name: 'Street Café',
    emoji: '☕️',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.44,
        filters: [
          { type: 'highpass', frequency: 220, Q: 0.6 },
          { type: 'lowpass', frequency: 2600, Q: 0.7 },
        ],
      },
      lfo: { rateHz: 0.15, depth: 0.18, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'chatter', ratePerSec: 4.5, gain: 0.18, minFreq: 300, maxFreq: 1000, decaySec: 0.24 },
        { kind: 'utensils', ratePerSec: 0.6, gain: 0.12, minFreq: 2400, maxFreq: 4800, decaySec: 0.12 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'CountrysideMorning',
    name: 'Countryside Morning',
    emoji: '🧺',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.5,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.28,
        filters: [{ type: 'bandpass', frequency: 720, Q: 0.9 }],
      },
      lfo: { rateHz: 0.09, depth: 0.24, target: 'frequency', waveform: 'sine' },
      impulses: [
        { kind: 'birds', ratePerSec: 1.8, gain: 0.2, minFreq: 2400, maxFreq: 4900, decaySec: 0.14 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'DeepSea',
    name: 'Deep Sea',
    emoji: '🐡',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.52,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.78,
        filters: [{ type: 'lowpass', frequency: 260, Q: 1.1 }],
      },
      drones: [
        { waveform: 'sine', frequency: 58, gain: 0.16 },
        { waveform: 'sine', frequency: 87, gain: 0.08, detune: -6 },
      ],
      lfo: { rateHz: 0.07, depth: 0.35, target: 'frequency', waveform: 'sine' },
      impulses: [
        { kind: 'bubbles', ratePerSec: 2.4, gain: 0.14, minFreq: 320, maxFreq: 920, decaySec: 0.08 },
      ],
      masterGain: 0.72,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'AirConditioner',
    name: 'Air Conditioner',
    emoji: '❄️',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.52,
        filters: [
          { type: 'highpass', frequency: 140, Q: 0.7 },
          { type: 'lowpass', frequency: 1900, Q: 0.8 },
        ],
      },
      drones: [{ waveform: 'sine', frequency: 120, gain: 0.09 }],
      masterGain: 0.64,
      stereoWidth: 0.35,
    },
  },
  {
    id: 'RoomFan',
    name: 'Room Fan',
    emoji: '🪭',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.5,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.68,
        filters: [{ type: 'bandpass', frequency: 380, Q: 0.75 }],
      },
      lfo: { rateHz: 0.22, depth: 0.15, target: 'gain', waveform: 'sine' },
      drones: [{ waveform: 'sine', frequency: 96, gain: 0.07 }],
      masterGain: 0.68,
      stereoWidth: 0.45,
    },
  },
  {
    id: 'SummerNight',
    name: 'Summer Night',
    emoji: '🦗',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.2,
        filters: [{ type: 'lowpass', frequency: 900, Q: 0.7 }],
      },
      impulses: [
        { kind: 'crickets', ratePerSec: 4.2, gain: 0.18, minFreq: 3900, maxFreq: 4900, decaySec: 0.11 },
      ],
      lfo: { rateHz: 0.16, depth: 0.2, target: 'gain', waveform: 'sine' },
      masterGain: 0.62,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'CentralPark',
    name: 'Central Park',
    emoji: '⛲️',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.4,
        filters: [
          { type: 'highpass', frequency: 240, Q: 0.6 },
          { type: 'lowpass', frequency: 2600, Q: 0.7 },
        ],
      },
      impulses: [
        { kind: 'birds', ratePerSec: 1.5, gain: 0.16, minFreq: 2500, maxFreq: 4600, decaySec: 0.12 },
        { kind: 'chatter', ratePerSec: 2.0, gain: 0.1, minFreq: 280, maxFreq: 800, decaySec: 0.22 },
      ],
      lfo: { rateHz: 0.1, depth: 0.15, target: 'gain', waveform: 'sine' },
      masterGain: 0.66,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'AirportTerminal',
    name: 'Airport Terminal',
    emoji: '🛄',
    tags: ['Lifestyle'],
    categories: ['Lifestyle'],
    defaultVolume: 0.46,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.46,
        filters: [{ type: 'bandpass', frequency: 540, Q: 0.6 }],
      },
      impulses: [
        { kind: 'chatter', ratePerSec: 5.5, gain: 0.15, minFreq: 240, maxFreq: 900, decaySec: 0.26 },
        { kind: 'chime', ratePerSec: 0.1, gain: 0.12, minFreq: 523, maxFreq: 784, decaySec: 0.55 },
      ],
      masterGain: 0.65,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'Underwater',
    name: 'Underwater',
    emoji: '🤿',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.52,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.72,
        filters: [{ type: 'lowpass', frequency: 340, Q: 1.2 }],
      },
      lfo: { rateHz: 0.18, depth: 0.32, target: 'frequency', waveform: 'sine' },
      impulses: [
        { kind: 'bubbles', ratePerSec: 5.2, gain: 0.22, minFreq: 280, maxFreq: 1100, decaySec: 0.075 },
      ],
      masterGain: 0.7,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'BirdsInWoods',
    name: 'Birds in the Woods',
    emoji: '🐦',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.48,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.26,
        filters: [{ type: 'bandpass', frequency: 820, Q: 0.9 }],
      },
      lfo: { rateHz: 0.11, depth: 0.25, target: 'frequency', waveform: 'sine' },
      impulses: [
        { kind: 'birds', ratePerSec: 3.1, gain: 0.24, minFreq: 2200, maxFreq: 5200, decaySec: 0.16 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.95,
    },
  },
  {
    id: 'Waterfall',
    name: 'Waterfall',
    emoji: '🌊',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.52,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.72,
        filters: [
          { type: 'highpass', frequency: 180, Q: 0.5 },
          { type: 'lowpass', frequency: 4800, Q: 0.6 },
        ],
      },
      secondaryNoise: {
        color: 'brown',
        gain: 0.54,
        filters: [{ type: 'lowpass', frequency: 450, Q: 0.7 }],
      },
      lfo: { rateHz: 0.19, depth: 0.1, target: 'gain', waveform: 'sine' },
      masterGain: 0.72,
      stereoWidth: 0.9,
    },
  },
  {
    id: 'LightRainOnTent',
    name: 'Light Rain on Tent',
    emoji: '⛺️',
    tags: ['Weather'],
    categories: ['Weather'],
    defaultVolume: 0.54,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.42,
        filters: [
          { type: 'bandpass', frequency: 1150, Q: 0.85 },
          { type: 'lowpass', frequency: 3200, Q: 0.7 },
        ],
      },
      impulses: [
        { kind: 'raindrops', ratePerSec: 20, gain: 0.25, minFreq: 680, maxFreq: 2100, decaySec: 0.042 },
      ],
      masterGain: 0.7,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'LaptopKeyboard',
    name: 'Laptop Keyboard',
    emoji: '⌨️',
    tags: ['Niche'],
    categories: ['Niche'],
    defaultVolume: 0.45,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.12,
        filters: [{ type: 'lowpass', frequency: 900, Q: 0.6 }],
      },
      impulses: [
        { kind: 'keys', ratePerSec: 7.5, gain: 0.28, minFreq: 1800, maxFreq: 4600, decaySec: 0.018 },
      ],
      masterGain: 0.65,
      stereoWidth: 0.6,
    },
  },
  {
    id: 'Whales',
    name: 'Whales',
    emoji: '🐋',
    tags: ['Nature'],
    categories: ['Nature'],
    defaultVolume: 0.5,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.52,
        filters: [{ type: 'lowpass', frequency: 280, Q: 0.9 }],
      },
      drones: [{ waveform: 'sine', frequency: 72, gain: 0.1 }],
      impulses: [
        { kind: 'whale', ratePerSec: 0.22, gain: 0.34, minFreq: 160, maxFreq: 440, decaySec: 2.4 },
      ],
      masterGain: 0.7,
      stereoWidth: 0.95,
    },
  },
  {
    id: 'HomeKitchen',
    name: 'Home Kitchen',
    emoji: '🍴',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.46,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.38,
        filters: [
          { type: 'highpass', frequency: 320, Q: 0.7 },
          { type: 'lowpass', frequency: 3400, Q: 0.7 },
        ],
      },
      impulses: [
        { kind: 'crackle', ratePerSec: 8, gain: 0.14, minFreq: 2000, maxFreq: 5800, decaySec: 0.02 },
        { kind: 'utensils', ratePerSec: 0.9, gain: 0.16, minFreq: 2100, maxFreq: 5400, decaySec: 0.15 },
      ],
      masterGain: 0.64,
      stereoWidth: 0.75,
    },
  },
  {
    id: 'BowlingAlley',
    name: 'Bowling Alley',
    emoji: '🎳',
    tags: ['Niche'],
    categories: ['Niche'],
    defaultVolume: 0.45,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.46,
        filters: [{ type: 'bandpass', frequency: 360, Q: 0.7 }],
      },
      impulses: [
        { kind: 'chatter', ratePerSec: 3.5, gain: 0.14, minFreq: 260, maxFreq: 850, decaySec: 0.22 },
        { kind: 'pins', ratePerSec: 0.28, gain: 0.28, minFreq: 850, maxFreq: 3400, decaySec: 0.18 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.85,
    },
  },
  {
    id: 'RecordPlayerStatic',
    name: 'Record Player Static',
    emoji: '📀',
    tags: ['Niche'],
    categories: ['Niche'],
    defaultVolume: 0.46,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.26,
        filters: [
          { type: 'highpass', frequency: 800, Q: 0.8 },
          { type: 'lowpass', frequency: 5200, Q: 0.7 },
        ],
      },
      drones: [{ waveform: 'sine', frequency: 55, gain: 0.05 }],
      impulses: [
        { kind: 'vinyl', ratePerSec: 9.5, gain: 0.26, minFreq: 2400, maxFreq: 7600, decaySec: 0.012 },
      ],
      masterGain: 0.64,
      stereoWidth: 0.4,
    },
  },
  {
    id: 'OuterSpaceRumble',
    name: 'Outer Space Rumble',
    emoji: '🪐',
    tags: ['Niche'],
    categories: ['Niche'],
    defaultVolume: 0.52,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.76,
        filters: [{ type: 'lowpass', frequency: 190, Q: 1.4 }],
      },
      drones: [
        { waveform: 'sine', frequency: 48, gain: 0.22 },
        { waveform: 'triangle', frequency: 72, gain: 0.11, detune: -8 },
        { waveform: 'sine', frequency: 144, gain: 0.05, detune: 6 },
      ],
      lfo: { rateHz: 0.05, depth: 0.35, target: 'frequency', waveform: 'sine' },
      masterGain: 0.72,
      stereoWidth: 0.95,
    },
  },
  {
    id: 'ClockTicking',
    name: 'Clock Ticking',
    emoji: '🕰️',
    tags: ['Interior'],
    categories: ['Interior'],
    defaultVolume: 0.46,
    synthProfile: {
      noise: {
        color: 'pink',
        gain: 0.08,
        filters: [{ type: 'lowpass', frequency: 600, Q: 0.6 }],
      },
      impulses: [
        { kind: 'clock', ratePerSec: 1.0, gain: 0.38, minFreq: 1100, maxFreq: 1650, decaySec: 0.022 },
      ],
      masterGain: 0.66,
      stereoWidth: 0.25,
    },
  },
  {
    id: 'CatPurr',
    name: 'Cat Purr',
    emoji: '🐈',
    tags: ['Niche'],
    categories: ['Niche'],
    defaultVolume: 0.54,
    synthProfile: {
      noise: {
        color: 'brown',
        gain: 0.42,
        filters: [{ type: 'bandpass', frequency: 160, Q: 1.5 }],
      },
      drones: [
        { waveform: 'triangle', frequency: 27, gain: 0.28 },
        { waveform: 'sine', frequency: 54, gain: 0.2 },
      ],
      lfo: { rateHz: 0.32, depth: 0.45, target: 'gain', waveform: 'sine' },
      impulses: [
        { kind: 'purr', ratePerSec: 26, gain: 0.18, minFreq: 60, maxFreq: 140, decaySec: 0.032 },
      ],
      masterGain: 0.72,
      stereoWidth: 0.3,
    },
  },
] as const;

export const SOUNDS_BY_ID: Readonly<Record<string, SoundItem>> = Object.fromEntries(
  SOUNDS_CATALOG.map((sound) => [sound.id, sound]),
);

export const ALERT_SOUNDS: readonly AlertSoundItem[] = [
  {
    id: 'sparkle',
    label: 'Sparkle',
    name: 'Sparkle',
    emoji: '✨',
    notes: [
      { frequency: 1046.5, startSec: 0.0, durationSec: 0.38, waveform: 'sine', gain: 0.24, attackSec: 0.01, releaseSec: 0.32 },
      { frequency: 1318.5, startSec: 0.08, durationSec: 0.4, waveform: 'sine', gain: 0.24, attackSec: 0.01, releaseSec: 0.34 },
      { frequency: 1568.0, startSec: 0.16, durationSec: 0.44, waveform: 'triangle', gain: 0.2, attackSec: 0.01, releaseSec: 0.38 },
      { frequency: 2093.0, startSec: 0.25, durationSec: 0.68, waveform: 'sine', gain: 0.26, attackSec: 0.01, releaseSec: 0.6 },
    ],
  },
  {
    id: 'TrainArrival',
    label: 'Train Arrival',
    name: 'Train Arrival',
    emoji: '🚈',
    notes: [
      { frequency: 783.99, startSec: 0.0, durationSec: 0.24, waveform: 'triangle', gain: 0.26, attackSec: 0.012, releaseSec: 0.18 },
      { frequency: 987.77, startSec: 0.18, durationSec: 0.24, waveform: 'triangle', gain: 0.26, attackSec: 0.012, releaseSec: 0.18 },
      { frequency: 1174.66, startSec: 0.36, durationSec: 0.28, waveform: 'sine', gain: 0.26, attackSec: 0.012, releaseSec: 0.22 },
      { frequency: 1567.98, startSec: 0.56, durationSec: 0.72, waveform: 'sine', gain: 0.28, attackSec: 0.015, releaseSec: 0.62 },
    ],
  },
  {
    id: 'CommuterJingle',
    label: 'Commuter Jingle',
    name: 'Commuter Jingle',
    emoji: '🚉',
    notes: [
      { frequency: 659.25, startSec: 0.0, durationSec: 0.18, waveform: 'triangle', gain: 0.25, attackSec: 0.01, releaseSec: 0.14 },
      { frequency: 880.0, startSec: 0.14, durationSec: 0.18, waveform: 'triangle', gain: 0.25, attackSec: 0.01, releaseSec: 0.14 },
      { frequency: 1108.73, startSec: 0.28, durationSec: 0.22, waveform: 'sine', gain: 0.25, attackSec: 0.01, releaseSec: 0.18 },
      { frequency: 1318.51, startSec: 0.44, durationSec: 0.65, waveform: 'sine', gain: 0.28, attackSec: 0.01, releaseSec: 0.56 },
    ],
  },
  {
    id: 'gameShow',
    label: 'Game Show',
    name: 'Game Show',
    emoji: '🎲',
    notes: [
      { frequency: 523.25, startSec: 0.0, durationSec: 0.14, waveform: 'triangle', gain: 0.28, attackSec: 0.008, releaseSec: 0.1 },
      { frequency: 659.25, startSec: 0.12, durationSec: 0.14, waveform: 'triangle', gain: 0.28, attackSec: 0.008, releaseSec: 0.1 },
      { frequency: 783.99, startSec: 0.24, durationSec: 0.14, waveform: 'triangle', gain: 0.28, attackSec: 0.008, releaseSec: 0.1 },
      { frequency: 1046.5, startSec: 0.38, durationSec: 0.56, waveform: 'sawtooth', gain: 0.16, attackSec: 0.01, releaseSec: 0.48, filterFreq: 2400 },
      { frequency: 1046.5, startSec: 0.38, durationSec: 0.56, waveform: 'triangle', gain: 0.26, attackSec: 0.01, releaseSec: 0.48 },
    ],
  },
  {
    id: 'airport',
    label: 'Airport',
    name: 'Airport',
    emoji: '🛫',
    notes: [
      { frequency: 659.25, startSec: 0.0, durationSec: 0.36, waveform: 'sine', gain: 0.26, attackSec: 0.015, releaseSec: 0.3 },
      { frequency: 523.25, startSec: 0.26, durationSec: 0.36, waveform: 'sine', gain: 0.24, attackSec: 0.015, releaseSec: 0.3 },
      { frequency: 587.33, startSec: 0.52, durationSec: 0.36, waveform: 'sine', gain: 0.24, attackSec: 0.015, releaseSec: 0.3 },
      { frequency: 392.0, startSec: 0.78, durationSec: 0.78, waveform: 'sine', gain: 0.28, attackSec: 0.015, releaseSec: 0.68 },
    ],
  },
  {
    id: 'soft',
    label: 'Soft',
    name: 'Soft',
    emoji: '☁️',
    notes: [
      { frequency: 349.23, startSec: 0.0, durationSec: 0.9, waveform: 'sine', gain: 0.2, attackSec: 0.12, releaseSec: 0.72 },
      { frequency: 523.25, startSec: 0.14, durationSec: 0.92, waveform: 'sine', gain: 0.18, attackSec: 0.12, releaseSec: 0.74 },
      { frequency: 659.25, startSec: 0.28, durationSec: 0.96, waveform: 'sine', gain: 0.15, attackSec: 0.14, releaseSec: 0.78 },
    ],
  },
  {
    id: 'chime',
    label: 'Chime',
    name: 'Chime',
    emoji: '🔔',
    notes: [
      { frequency: 880.0, startSec: 0.0, durationSec: 1.15, waveform: 'sine', gain: 0.3, attackSec: 0.008, releaseSec: 1.05 },
      { frequency: 1760.0, startSec: 0.0, durationSec: 0.65, waveform: 'sine', gain: 0.12, attackSec: 0.008, releaseSec: 0.58 },
      { frequency: 1318.51, startSec: 0.18, durationSec: 0.95, waveform: 'sine', gain: 0.2, attackSec: 0.01, releaseSec: 0.86 },
    ],
  },
  {
    id: 'piano',
    label: 'Piano',
    name: 'Piano',
    emoji: '🎹',
    notes: [
      { frequency: 261.63, startSec: 0.0, durationSec: 0.95, waveform: 'triangle', gain: 0.24, attackSec: 0.01, releaseSec: 0.85 },
      { frequency: 392.0, startSec: 0.07, durationSec: 0.92, waveform: 'triangle', gain: 0.2, attackSec: 0.01, releaseSec: 0.82 },
      { frequency: 587.33, startSec: 0.14, durationSec: 0.88, waveform: 'sine', gain: 0.18, attackSec: 0.01, releaseSec: 0.78 },
      { frequency: 659.25, startSec: 0.21, durationSec: 0.92, waveform: 'sine', gain: 0.18, attackSec: 0.01, releaseSec: 0.82 },
      { frequency: 987.77, startSec: 0.29, durationSec: 1.0, waveform: 'sine', gain: 0.14, attackSec: 0.01, releaseSec: 0.9 },
    ],
  },
  {
    id: 'success',
    label: 'Success',
    name: 'Success',
    emoji: '🏆',
    notes: [
      { frequency: 523.25, startSec: 0.0, durationSec: 0.2, waveform: 'triangle', gain: 0.25, attackSec: 0.01, releaseSec: 0.15 },
      { frequency: 659.25, startSec: 0.15, durationSec: 0.2, waveform: 'triangle', gain: 0.25, attackSec: 0.01, releaseSec: 0.15 },
      { frequency: 783.99, startSec: 0.3, durationSec: 0.24, waveform: 'triangle', gain: 0.26, attackSec: 0.01, releaseSec: 0.18 },
      { frequency: 1046.5, startSec: 0.46, durationSec: 0.72, waveform: 'sine', gain: 0.3, attackSec: 0.012, releaseSec: 0.62 },
    ],
  },
  {
    id: 'levelUp',
    label: 'Level Up',
    name: 'Level Up',
    emoji: '👾',
    notes: [
      { frequency: 523.25, startSec: 0.0, durationSec: 0.1, waveform: 'square', gain: 0.14, attackSec: 0.005, releaseSec: 0.06, filterFreq: 3200 },
      { frequency: 659.25, startSec: 0.09, durationSec: 0.1, waveform: 'square', gain: 0.14, attackSec: 0.005, releaseSec: 0.06, filterFreq: 3200 },
      { frequency: 783.99, startSec: 0.18, durationSec: 0.1, waveform: 'square', gain: 0.14, attackSec: 0.005, releaseSec: 0.06, filterFreq: 3200 },
      { frequency: 1046.5, startSec: 0.27, durationSec: 0.12, waveform: 'square', gain: 0.15, attackSec: 0.005, releaseSec: 0.08, filterFreq: 3600 },
      { frequency: 1318.51, startSec: 0.39, durationSec: 0.42, waveform: 'square', gain: 0.16, attackSec: 0.005, releaseSec: 0.36, filterFreq: 3800 },
    ],
  },
  {
    id: 'applause',
    label: 'Applause',
    name: 'Applause',
    emoji: '👏',
    notes: [
      { frequency: 1600, startSec: 0.0, durationSec: 0.16, waveform: 'noise', gain: 0.2, attackSec: 0.01, releaseSec: 0.12, filterFreq: 1800 },
      { frequency: 1900, startSec: 0.11, durationSec: 0.18, waveform: 'noise', gain: 0.22, attackSec: 0.01, releaseSec: 0.14, filterFreq: 2100 },
      { frequency: 1700, startSec: 0.23, durationSec: 0.2, waveform: 'noise', gain: 0.24, attackSec: 0.01, releaseSec: 0.16, filterFreq: 1950 },
      { frequency: 1850, startSec: 0.36, durationSec: 0.24, waveform: 'noise', gain: 0.2, attackSec: 0.01, releaseSec: 0.2, filterFreq: 1850 },
      { frequency: 1500, startSec: 0.52, durationSec: 0.34, waveform: 'noise', gain: 0.15, attackSec: 0.02, releaseSec: 0.3, filterFreq: 1500 },
      { frequency: 523.25, startSec: 0.08, durationSec: 0.72, waveform: 'sine', gain: 0.14, attackSec: 0.08, releaseSec: 0.58 },
      { frequency: 783.99, startSec: 0.16, durationSec: 0.68, waveform: 'sine', gain: 0.14, attackSec: 0.08, releaseSec: 0.54 },
    ],
  },
  {
    id: 'none',
    label: 'No Alert',
    name: 'No Alert',
    emoji: '🔕',
    notes: [],
  },
] as const;

export const ALERT_SOUNDS_BY_ID: Readonly<Record<AlertSoundId, AlertSoundItem>> =
  Object.fromEntries(ALERT_SOUNDS.map((alert) => [alert.id, alert])) as Record<
    AlertSoundId,
    AlertSoundItem
  >;
