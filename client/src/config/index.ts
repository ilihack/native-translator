/**
 * Central configuration barrel re-exporting language definitions, voice options,
 * and application-wide constants like session duration and Gemini 4 Live Translate timings.
 * @exports All exports from languages.ts, voices.ts, plus MAX_SESSION_DURATION, BACKGROUND_TIMEOUT, AUDIO_CONFIG, GEMINI_DEFAULTS
 */
export * from './languages';
export * from './voices';

export const MAX_SESSION_DURATION = 30 * 60 * 1000;
export const BACKGROUND_TIMEOUT = 5 * 60 * 1000; // 5 minutes in background = auto-disconnect

export const AUDIO_CONFIG = {
  GEMINI_SAMPLE_RATE: 24000,
  INPUT_SAMPLE_RATE: 16000,
  /** Google's recommended 100 ms chunk cadence for gemini-4-live-translate (4800 samples @ 48 kHz). */
  TRANSLATE_INPUT_CHUNK_MS: 100,
  TRANSLATE_INPUT_BUFFER_SIZE: 4800,
  PLAYER_TAIL_MS: 80,
  /** Natural silence gap (ms) after buffer drain before ending playback in continuous-stream mode. */
  STREAM_END_SILENCE_MS: 450,
  /** Int16 RMS energy floor that filters idle echoTargetLanguage=false comfort noise (~5 RMS) while passing speech (~4000+ RMS). */
  TRANSLATE_SILENCE_RMS_THRESHOLD: 150,
  /** Higher Int16 RMS threshold required for an unconfirmed stream (no outputTranscription yet) to acquire an idle Two-Way lock, filtering brief ~650 RMS transition blips. */
  TRANSLATE_ACQUIRE_RMS_THRESHOLD: 900,
  /** Hangover window (ms) to preserve quiet trailing consonants of the active speaker stream. */
  TRANSLATE_AUDIO_HANGOVER_MS: 250,
  /** Idle window (ms) after which an inactive Two-Way stream yields speaker ownership. */
  SPEAKER_LOCK_IDLE_MS: 350,
  ECHO_SUPPRESSION_MS: 120,
  /** -46 dBFS peak; used only for approximate timing, never to discard input. */
  SPEECH_TIMING_PEAK: 0.005,
  MAX_DISPLAY_LATENCY_MS: 60_000,
} as const;

/** Gemini 4 Live Translate connection defaults used in the connect() call. */
export const GEMINI_DEFAULTS = {
  /** Dedicated continuous-stream speech-to-speech translation model (requires v1beta). */
  MODEL: 'gemini-4-live-translate',
  /** Live API WebSocket endpoint version (@google/genai v3 defaults to v1, where Live returns 404). */
  API_VERSION: 'v1beta',
} as const;
