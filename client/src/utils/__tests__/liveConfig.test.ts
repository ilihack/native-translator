/**
 * Unit tests for Gemini 4 Live Translate WebSocket setup payload construction.
 * @inputs Representative user settings, preset voices, and optional glossary instructions
 * @exports None
 */
import { describe, expect, it } from 'vitest';
import * as sdk from '@google/genai';
import type { AudioConfig } from '../../hooks/useLiveSession';
import { buildLiveConfig } from '../liveConfig';
import { GEMINI_DEFAULTS, VOICE_REPLICATE_ID } from '../../constants';

const baseConfig = {
  modelName: GEMINI_DEFAULTS.MODEL,
  voiceName: VOICE_REPLICATE_ID,
  translationMode: 'two-way',
  echoTargetLanguage: false,
} as AudioConfig;

describe('Gemini 4 Live Translate setup', () => {
  it('builds a minimal translationConfig with Instant Voice Replication by default', () => {
    const setup = buildLiveConfig(baseConfig, undefined, sdk, {
      targetLanguageCode: 'de',
      echoTargetLanguage: false,
    });
    expect(setup.responseModalities).toEqual(['AUDIO']);
    expect(setup.translationConfig).toEqual({
      targetLanguageCode: 'de',
      echoTargetLanguage: false,
    });
    expect(setup).toHaveProperty('inputAudioTranscription');
    expect(setup).toHaveProperty('outputAudioTranscription');
    expect(setup).not.toHaveProperty('speechConfig');
    expect(setup).not.toHaveProperty('systemInstruction');
    for (const key of ['temperature', 'topP', 'topK', 'realtimeInputConfig', 'contextWindowCompression', 'thinkingConfig']) {
      expect(setup).not.toHaveProperty(key);
    }
  });

  it('includes speechConfig when a preset voice is chosen instead of replicate', () => {
    const setup = buildLiveConfig({ ...baseConfig, voiceName: 'Kore' }, undefined, sdk, {
      targetLanguageCode: 'zh-Hans',
      echoTargetLanguage: true,
    });
    expect(setup.translationConfig).toEqual({
      targetLanguageCode: 'zh-Hans',
      echoTargetLanguage: true,
    });
    expect(setup.speechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName).toBe('Kore');
  });

  it('includes systemInstruction when optional glossary/formality context is provided', () => {
    const setup = buildLiveConfig(baseConfig, 'Use formal register.', sdk, {
      targetLanguageCode: 'de',
      echoTargetLanguage: false,
    });
    expect(setup.systemInstruction).toBe('Use formal register.');
  });

  it('omits systemInstruction when context is blank whitespace', () => {
    const setup = buildLiveConfig(baseConfig, '   \n\t  ', sdk, {
      targetLanguageCode: 'en',
    });
    expect(setup).not.toHaveProperty('systemInstruction');
    expect(setup.translationConfig).toEqual({
      targetLanguageCode: 'en',
      echoTargetLanguage: false,
    });
  });
});
