/**
 * Config deserialization helpers shared between useLiveSession and test suites.
 * Enforces an allowlist of active Gemini 4 Live Translate settings and automatically
 * upgrades legacy Gemini 2.5 / 3.1 / 3.8 model IDs while stripping obsolete 3.x fields.
 * @exports AUDIO_CONFIG_KEYS, sanitizeStorageConfig
 */

import type { AudioConfig } from '../hooks/useLiveSession';
import { AUDIO_CONFIG, GEMINI_DEFAULTS } from '../config';

/**
 * Ordered allowlist of every key that may legally appear in a persisted AudioConfig.
 * Any key NOT in this list (including obsolete Gemini 3.x fields like VAD, temperature,
 * triggerTokens, funnyMode, or attacker-injected __proto__/constructor keys) is silently dropped.
 */
export const AUDIO_CONFIG_KEYS: ReadonlyArray<keyof AudioConfig> = [
  'echoCancellation',
  'noiseSuppression',
  'autoGainControl',
  'outputGain',
  'softClipDrive',
  'voiceName',
  'showDebugInfo',
  'userApiKey',
  'modelName',
  'audioTestMode',
  'inputBufferSize',
  'playerPrebufferMs',
  'translationMode',
  'echoTargetLanguage',
  'systemInstructionEnabled',
] as const;

const PREVIOUS_DEFAULT_MODELS = [
  'gemini-3.8-live',
  'gemini-3.1-flash-live-preview',
  'gemini-live-2.5-flash-preview',
  'gemini-2.5-flash-native-audio-preview-12-2025',
];

/**
 * Returns a copy of `raw` containing only the keys present in AUDIO_CONFIG_KEYS.
 * Non-object inputs are treated as an empty object.
 */
export function sanitizeStorageConfig(raw: Record<string, unknown>): Partial<AudioConfig> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Partial<AudioConfig> = {};
  for (const key of AUDIO_CONFIG_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (clean as any)[key] = (raw as any)[key];
    }
  }
  // Upgrade previous 2.5 / 3.1 / 3.8 defaults to Gemini 4 Live Translate while preserving custom 4.x model IDs.
  if (typeof clean.modelName !== 'string' || !clean.modelName.trim() ||
      PREVIOUS_DEFAULT_MODELS.includes(clean.modelName)) {
    if ('modelName' in clean) clean.modelName = GEMINI_DEFAULTS.MODEL;
  }
  if ('echoCancellation' in clean && typeof clean.echoCancellation !== 'boolean') {
    clean.echoCancellation = Boolean(clean.echoCancellation);
  }
  // Reset temporary 100ms (4800) buffer value back to the 20ms (960) default.
  if ('inputBufferSize' in clean && clean.inputBufferSize === 4800) {
    clean.inputBufferSize = AUDIO_CONFIG.TRANSLATE_INPUT_BUFFER_SIZE;
  }
  if ('playerPrebufferMs' in clean) {
    const num = Number(clean.playerPrebufferMs);
    clean.playerPrebufferMs = Number.isFinite(num) ? Math.min(300, Math.max(0, Math.round(num))) : 0;
  }
  if ('translationMode' in clean &&
      clean.translationMode !== 'two-way' && clean.translationMode !== 'one-way') {
    clean.translationMode = 'two-way';
  }
  if ('echoTargetLanguage' in clean && typeof clean.echoTargetLanguage !== 'boolean') {
    clean.echoTargetLanguage = Boolean(clean.echoTargetLanguage);
  }
  if ('systemInstructionEnabled' in clean && typeof clean.systemInstructionEnabled !== 'boolean') {
    clean.systemInstructionEnabled = Boolean(clean.systemInstructionEnabled);
  }
  return clean;
}
