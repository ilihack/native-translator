/**
 * Unit tests for client/src/utils/storageConfig.ts
 *
 * Covers:
 *  - AUDIO_CONFIG_KEYS: completeness, readonly, no duplicates
 *  - sanitizeStorageConfig(): allowlist enforcement, legacy 2.5/3.x migration & stripping,
 *    prototype pollution resistance, type preservation, edge cases
 */
import { describe, it, expect } from 'vitest';
import { AUDIO_CONFIG_KEYS, sanitizeStorageConfig } from '../storageConfig';
import { GEMINI_DEFAULTS } from '../../config';

describe('AUDIO_CONFIG_KEYS', () => {
  it('contains every active Gemini 4 Live Translate AudioConfig field', () => {
    const expected = [
      'echoCancellation', 'noiseSuppression', 'autoGainControl', 'outputGain', 'softClipDrive',
      'voiceName', 'showDebugInfo', 'userApiKey', 'modelName',
      'audioTestMode', 'inputBufferSize', 'playerPrebufferMs', 'translationMode', 'echoTargetLanguage',
      'systemInstructionEnabled',
    ];
    expect(AUDIO_CONFIG_KEYS).toEqual(expected);
  });

  it('has no duplicate entries', () => {
    const uniq = new Set(AUDIO_CONFIG_KEYS);
    expect(uniq.size).toBe(AUDIO_CONFIG_KEYS.length);
  });
});

describe('sanitizeStorageConfig', () => {
  it.each([
    'gemini-3.8-live',
    'gemini-3.1-flash-live-preview',
    'gemini-live-2.5-flash-preview',
    'gemini-2.5-flash-native-audio-preview-12-2025',
    '',
    null,
  ])('migrates the previous model default %s to Gemini 4 Live Translate while keeping valid settings', (modelName) => {
    expect(sanitizeStorageConfig({
      modelName, userApiKey: 'test-key', voiceName: 'Aoede',
    })).toEqual({
      modelName: GEMINI_DEFAULTS.MODEL, userApiKey: 'test-key', voiceName: 'Aoede',
    });
  });

  it('preserves a custom Gemini 4 model selection', () => {
    expect(sanitizeStorageConfig({ modelName: 'gemini-4-live-translate-exp' }).modelName)
      .toBe('gemini-4-live-translate-exp');
  });

  it('returns an empty object for empty input', () => {
    expect(sanitizeStorageConfig({})).toEqual({});
  });

  it('strips obsolete Gemini 3.x fields and unknown keys', () => {
    const input = {
      outputGain: 2.5,
      vadPrefixPaddingMs: 100,
      vadSilenceDurationMs: 500,
      vadStartSensitivity: 'low',
      temperature: 0.7,
      triggerTokens: 3000,
      funnyMode: 'Dramatic',
      proactiveMode: true,
      unknownField: 'danger',
    };
    const result = sanitizeStorageConfig(input as Record<string, unknown>);
    expect(result).toEqual({ outputGain: 2.5 });
  });

  it('does NOT transfer __proto__, constructor, or prototype keys', () => {
    const raw = JSON.parse('{"__proto__": {"evil": true}, "constructor": "pwned", "prototype": {}, "outputGain": 1.5}');
    const result = sanitizeStorageConfig(raw);
    expect('evil' in result).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(result, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(result, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(result, 'prototype')).toBe(false);
    expect(result.outputGain).toBe(1.5);
  });

  it('handles null, undefined, and array inputs gracefully', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeStorageConfig(null as any)).toEqual({});
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeStorageConfig(undefined as any)).toEqual({});
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(sanitizeStorageConfig(['outputGain', 2.5] as any)).toEqual({});
  });

  it('normalizes invalid echoCancellation, playerPrebufferMs, translationMode, echoTargetLanguage, and systemInstructionEnabled types', () => {
    expect(sanitizeStorageConfig({
      echoCancellation: 0,
      playerPrebufferMs: 999,
      translationMode: 'invalid',
      echoTargetLanguage: 1,
      systemInstructionEnabled: 'yes',
    })).toEqual({
      echoCancellation: false,
      playerPrebufferMs: 300,
      translationMode: 'two-way',
      echoTargetLanguage: true,
      systemInstructionEnabled: true,
    });
  });

  it('migrates temporary 4800 (100ms) inputBufferSize back to 960 (20ms)', () => {
    expect(sanitizeStorageConfig({ inputBufferSize: 4800 })).toEqual({ inputBufferSize: 960 });
    expect(sanitizeStorageConfig({ inputBufferSize: 1920 })).toEqual({ inputBufferSize: 1920 });
  });

  it('preserves falsy valid values (false, 0, empty string)', () => {
    const result = sanitizeStorageConfig({ echoCancellation: false, noiseSuppression: false, outputGain: 0, playerPrebufferMs: 0, userApiKey: '' });
    expect(result).toEqual({ echoCancellation: false, noiseSuppression: false, outputGain: 0, playerPrebufferMs: 0, userApiKey: '' });
  });

  it('handles a full realistic Gemini 4 config object correctly', () => {
    const full = {
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: false,
      outputGain: 2.5,
      softClipDrive: 1.5,
      voiceName: 'replicate',
      showDebugInfo: false,
      userApiKey: 'AQ.TestKey123',
      modelName: 'gemini-3.8-live',
      audioTestMode: false,
      inputBufferSize: 960,
      playerPrebufferMs: 0,
      translationMode: 'two-way',
      echoTargetLanguage: false,
      systemInstructionEnabled: false,
      // obsolete / rogue extras
      funnyMode: 'off',
      randomHackerField: 'ignored',
    };
    const result = sanitizeStorageConfig(full as Record<string, unknown>);
    expect(Object.keys(result).length).toBe(15);
    expect(result.modelName).toBe(GEMINI_DEFAULTS.MODEL);
    expect('funnyMode' in result).toBe(false);
    expect('randomHackerField' in result).toBe(false);
  });
});
