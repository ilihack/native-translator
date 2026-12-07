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
  /** Low-latency 20 ms input chunk cadence (960 samples @ 48 kHz). */
  TRANSLATE_INPUT_CHUNK_MS: 20,
  TRANSLATE_INPUT_BUFFER_SIZE: 960,
  /** Default playback jitter pre-buffer (ms): 0 = instant playback (lowest latency); user-configurable in Settings. */
  DEFAULT_PLAYER_PREBUFFER_MS: 0,
  /** Extra wait grace (ms) added on top of prebufferMs so short 1-word utterances flush automatically instead of stalling. */
  PLAYER_PREBUFFER_MAX_WAIT_OVERHEAD_MS: 80,
  PLAYER_TAIL_MS: 80,
  /** Natural silence gap (ms) after buffer drain before ending playback in continuous-stream mode (adds 0 ms to playback start). */
  STREAM_END_SILENCE_MS: 450,
  /** Int16 RMS digital silence floor (~5 RMS idle comfort noise vs real speech) for Two-Way dual-session arbitration. */
  TRANSLATE_SILENCE_RMS_THRESHOLD: 30,
  /** Higher Int16 RMS threshold required for an unconfirmed stream (no outputTranscription yet) to acquire an idle Two-Way lock, filtering brief ~650 RMS transition blips. */
  TRANSLATE_ACQUIRE_RMS_THRESHOLD: 800,
  /** Hangover window (ms) to preserve quiet pauses and trailing consonants of the active Two-Way stream. */
  TRANSLATE_AUDIO_HANGOVER_MS: 350,
  /** Idle window (ms) after which an inactive Two-Way stream yields speaker ownership. */
  SPEAKER_LOCK_IDLE_MS: 450,
  /** Post-playback mic suppression (ms) after explicit turnComplete in Two-Way mode alongside hardware AEC. */
  ECHO_SUPPRESSION_MS: 250,
  /** Brief post-drain mic margin (ms) after natural silence completion (buffer already stayed silent for STREAM_END_SILENCE_MS). */
  ECHO_SUPPRESSION_NATURAL_MS: 80,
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
