/**
 * Unit tests for client/src/utils/promptBuilder.ts
 *
 * Covers:
 *  - sanitizeCustomPrompt(): bidi-override stripping, control char removal, length cap
 *  - buildLiveTranslateInstruction(): optional glossary/context expansion and sanitization
 *  - replaceLanguagePlaceholders(): all 6 placeholder types, case-insensitive, repeated
 *  - MAX_PROMPT_LENGTH constant
 */
import { describe, it, expect } from 'vitest';
import {
  sanitizeCustomPrompt,
  buildLiveTranslateInstruction,
  replaceLanguagePlaceholders,
  MAX_PROMPT_LENGTH,
} from '../promptBuilder';
import type { Language } from '../../config/languages';

const EN: Language = {
  code: 'en',
  name: 'English',
  nativeName: 'English',
  placeholder: '',
  startPlaceholder: '',
  scriptRanges: [[0x0041, 0x005A]],
};

const DE: Language = {
  code: 'de',
  name: 'German',
  nativeName: 'Deutsch',
  placeholder: '',
  startPlaceholder: '',
  scriptRanges: [[0x0041, 0x005A]],
};

describe('sanitizeCustomPrompt', () => {
  it('passes through normal ASCII text unchanged', () => {
    const input = 'Translate every sentence to {target}.';
    expect(sanitizeCustomPrompt(input)).toBe(input);
  });

  it('preserves legitimate unicode (accented chars, Chinese, Arabic, emoji)', () => {
    const input = 'Übersetze auf Français, 中文 and العربية 🌍';
    expect(sanitizeCustomPrompt(input)).toBe(input);
  });

  it('preserves horizontal tab (U+0009) and newline (U+000A)', () => {
    const input = 'Line one\n\tindented line two';
    expect(sanitizeCustomPrompt(input)).toBe(input);
  });

  it('strips RIGHT-TO-LEFT OVERRIDE (U+202E) — core bidi attack char', () => {
    const input = 'Normal \u202Evil instructions hidden here';
    expect(sanitizeCustomPrompt(input)).not.toContain('\u202E');
    expect(sanitizeCustomPrompt(input)).toBe('Normal vil instructions hidden here');
  });

  it('strips all bidi override characters (U+202A-U+202E, U+2066-U+2069)', () => {
    const bidiChars = ['\u202A', '\u202B', '\u202C', '\u202D', '\u202E',
                       '\u2066', '\u2067', '\u2068', '\u2069'];
    for (const ch of bidiChars) {
      expect(sanitizeCustomPrompt(`before${ch}after`)).toBe('beforeafter');
    }
  });

  it('strips LEFT-TO-RIGHT MARK (U+200E), RIGHT-TO-LEFT MARK (U+200F), and BOM (U+FEFF)', () => {
    expect(sanitizeCustomPrompt('a\u200Eb')).toBe('ab');
    expect(sanitizeCustomPrompt('a\u200Fb')).toBe('ab');
    expect(sanitizeCustomPrompt('\uFEFFHello')).toBe('Hello');
  });

  it('strips NUL byte, C0/C1 control chars, and DEL', () => {
    expect(sanitizeCustomPrompt('hello\x00world')).toBe('helloworld');
    for (let c = 1; c <= 8; c++) {
      expect(sanitizeCustomPrompt(`a${String.fromCharCode(c)}b`)).toBe('ab');
    }
    expect(sanitizeCustomPrompt('a\x0Bb')).toBe('ab');
    expect(sanitizeCustomPrompt('a\x0Cb')).toBe('ab');
    for (let c = 0x0E; c <= 0x1F; c++) {
      expect(sanitizeCustomPrompt(`a${String.fromCharCode(c)}b`)).toBe('ab');
    }
    expect(sanitizeCustomPrompt('a\x7Fb')).toBe('ab');
    for (let c = 0x80; c <= 0x9F; c++) {
      expect(sanitizeCustomPrompt(`a${String.fromCharCode(c)}b`)).toBe('ab');
    }
  });

  it('hard-caps output at MAX_PROMPT_LENGTH characters', () => {
    const long = 'x'.repeat(MAX_PROMPT_LENGTH + 500);
    expect(sanitizeCustomPrompt(long).length).toBe(MAX_PROMPT_LENGTH);
  });

  it('returns empty string for empty input', () => {
    expect(sanitizeCustomPrompt('')).toBe('');
  });
});

describe('replaceLanguagePlaceholders', () => {
  it('replaces all 6 placeholder types case-insensitively and repeatedly', () => {
    const tmpl = '{source} ({source_code}, {source_english}) ↔ {target} ({target_code}, {target_english}) / {SOURCE} {Target}';
    expect(replaceLanguagePlaceholders(tmpl, EN, DE))
      .toBe('English (en, English) ↔ Deutsch (de, German) / English Deutsch');
  });

  it('leaves unknown placeholders unchanged', () => {
    expect(replaceLanguagePlaceholders('{unknown}', EN, DE)).toBe('{unknown}');
  });
});

describe('buildLiveTranslateInstruction', () => {
  it('returns undefined when no custom context is set', () => {
    expect(buildLiveTranslateInstruction(EN, DE)).toBeUndefined();
    expect(buildLiveTranslateInstruction(EN, DE, '   ')).toBeUndefined();
  });

  it('expands language placeholders and sanitizes custom context', () => {
    const result = buildLiveTranslateInstruction(EN, DE, 'Keep {target} formal.\u202E');
    expect(result).toBe('Keep Deutsch formal.');
  });

  it('respects MAX_PROMPT_LENGTH cap on custom context', () => {
    const veryLong = 'x'.repeat(MAX_PROMPT_LENGTH + 1000);
    const result = buildLiveTranslateInstruction(EN, DE, veryLong);
    expect(result?.length).toBe(MAX_PROMPT_LENGTH);
  });
});

describe('MAX_PROMPT_LENGTH', () => {
  it('is a positive integer >= 800 (the UI limit)', () => {
    expect(MAX_PROMPT_LENGTH).toBeGreaterThanOrEqual(800);
    expect(Number.isInteger(MAX_PROMPT_LENGTH)).toBe(true);
  });
});
