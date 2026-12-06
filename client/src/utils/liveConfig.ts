/**
 * Builds the Gemini 4 Live Translate WebSocket setup payload (`LiveConnectConfig`)
 * with native `translationConfig`, optional preset voice override, and optional glossary context.
 * @inputs User audio preferences, optional system instruction, SDK Modality enum, translation target options
 * @exports buildLiveConfig, LiveTranslateOptions
 */
import type { LiveConnectConfig } from '@google/genai';
import type { AudioConfig } from '../hooks/useLiveSession';
import { VOICE_REPLICATE_ID } from '../config';

type LiveEnums = Pick<typeof import('@google/genai'), 'Modality'>;

export interface LiveTranslateOptions {
  /** BCP-47 target language code for translationConfig.targetLanguageCode. */
  targetLanguageCode: string;
  /** Whether speech already in the target language should be echoed back. */
  echoTargetLanguage?: boolean;
}

export function buildLiveConfig(
  config: AudioConfig,
  instruction: string | undefined,
  sdk: LiveEnums,
  translateOptions: LiveTranslateOptions,
): LiveConnectConfig {
  const trimmedInstruction = instruction?.trim() ?? '';
  const usePresetVoice = Boolean(config.voiceName && config.voiceName !== VOICE_REPLICATE_ID);

  return {
    responseModalities: [sdk.Modality.AUDIO],
    translationConfig: {
      targetLanguageCode: translateOptions.targetLanguageCode || 'en',
      echoTargetLanguage: translateOptions.echoTargetLanguage ?? false,
    },
    // Omit speechConfig when voiceName === 'replicate' to enable Instant Voice Replication.
    ...(usePresetVoice && {
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voiceName } } },
    }),
    // Only send systemInstruction when optional glossary/formality context is set.
    ...(trimmedInstruction && { systemInstruction: trimmedInstruction }),
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
}
