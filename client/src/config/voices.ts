/**
 * Gemini 4 Live Translate voice catalog with Instant Voice Replication and preset voices.
 * Selecting VOICE_REPLICATE_ID omits speechConfig so Gemini replicates the speaker's voice.
 * @exports VoiceOption interface, MALE_VOICES, FEMALE_VOICES, VOICE_OPTIONS, VOICE_REPLICATE_ID, DEFAULT_VOICE
 */
export interface VoiceOption {
  id: string;
  label: string;
  gender: 'male' | 'female';
  recommended?: boolean;
}

// Curated flagship Gemini HD voices available as optional overrides to Instant Voice Replication
export const MALE_VOICES: VoiceOption[] = [
  { id: 'Puck', label: 'Puck (Upbeat)', gender: 'male', recommended: true },
  { id: 'Charon', label: 'Charon (Clear)', gender: 'male' },
  { id: 'Orus', label: 'Orus (Decisive)', gender: 'male' },
];

export const FEMALE_VOICES: VoiceOption[] = [
  { id: 'Aoede', label: 'Aoede (Natural)', gender: 'female', recommended: true },
  { id: 'Kore', label: 'Kore (Confident)', gender: 'female' },
  { id: 'Zephyr', label: 'Zephyr (Bright)', gender: 'female' },
];

export const VOICE_OPTIONS: VoiceOption[] = [...MALE_VOICES, ...FEMALE_VOICES];

/** Sentinel value telling gemini-4-live-translate to omit speechConfig and replicate the speaker's voice. */
export const VOICE_REPLICATE_ID = 'replicate';

/** Default voice for new profiles (Instant Voice Replication on gemini-4-live-translate). */
export const DEFAULT_VOICE = VOICE_REPLICATE_ID;
