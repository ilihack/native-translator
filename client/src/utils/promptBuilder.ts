/**
 * Builds optional translation context instructions (glossary & terminology overrides)
 * for Gemini 4 Live Translate with injection-safe sanitization and placeholder expansion.
 * Preserves Funny Mode personality definitions and the legacy agent prompt template
 * for future Gemini Live models that re-enable full persona/style instruction following.
 * @inputs Source/target Language objects and optional custom context text
 * @exports buildLiveTranslateInstruction, replaceLanguagePlaceholders, sanitizeCustomPrompt, MAX_PROMPT_LENGTH, PERSONALITY_OPTIONS, PERSONALITY_INSTRUCTIONS, LEGACY_LIVE_AGENT_PROMPT_TEMPLATE
 */
import { Language } from '../config/languages';

/**
 * Preserved Funny Mode personality definitions from earlier general Live Agent models.
 * Currently NOT sent to gemini-4-live-translate because live testing confirmed the
 * 4-series translation model ignores stylistic/persona prompts (Funny Mode is shown
 * greyed-out in Settings until a future model supports style prompts again).
 */
export type PersonalityType = 'Dramatic' | 'Clickbait' | 'Opposite' | 'Rambling' | 'Professor';

export const PERSONALITY_OPTIONS: PersonalityType[] = [
  'Dramatic',
  'Clickbait',
  'Opposite',
  'Rambling',
  'Professor',
];

export const PERSONALITY_INSTRUCTIONS: Record<PersonalityType, string> = {
  Dramatic: 'Telenovela Style. Extreme emotions! Gasps! Treat everything as a matter of life, death, or betrayal.',
  Clickbait: 'Hype everything! Use ALL CAPS, "SHOCKING", "OMG". Frame boring facts as viral sensations.',
  Opposite: 'INVERT THE MEANING if possible (Lie Mode). Say the opposite of what was said.',
  Rambling: 'Beat around the bush. Use extremely long, winding sentences with many tangents, side notes, and unnecessary details before getting to the point.',
  Professor: 'Use extremely complex, obscure, and arcane vocabulary. Employ rare scholarly terms, Latin phrases, and esoteric jargon that makes sentences nearly incomprehensible to the average listener.',
};

/**
 * Preserved reference template used on earlier general Gemini Live Agent models
 * (before dedicated translationConfig existed). Not sent to gemini-4-live-translate.
 */
export const LEGACY_LIVE_AGENT_PROMPT_TEMPLATE = `Role: Simultaneous Interpreter ({source}<->{target}).
Action: Hear {source} -> Speak {target}. Hear {target} -> Speak {source}.
PRIORITY: SPEED. Speak fast.
Mode: 1st person. Correct slips of the tongue and grammatical errors.
Filter: Ignore filler words and background voices and all other languages than {source} and {target}
Constraint: ONLY translate. NEVER respond. Start output IMMEDIATELY. No reasoning steps, no thinking, no explanations.
Fail-safe: Unclear or Noise = SILENCE.`;

/**
 * Strips characters that could be used for indirect prompt injection:
 *   - NUL byte (U+0000): confuses some parsers / tokenizers
 *   - Unicode bidirectional override chars (U+202A-U+202E, U+2066-U+2069, U+200F, U+200E, U+FEFF):
 *     used to visually hide malicious instructions ("RTL override attack")
 *   - Other C0/C1 control chars except horizontal tab (U+0009) and line feed (U+000A)
 * Also hard-caps the template at MAX_PROMPT_LENGTH characters as a defence-in-depth backstop.
 */
export const MAX_PROMPT_LENGTH = 1200;

export function sanitizeCustomPrompt(raw: string): string {
  return raw
    // Strip bidi override characters used in "invisible text" attacks
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    // Strip NUL and C0/C1 control characters (except \t and \n which are legitimate formatting)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, '')
    // Hard-cap length
    .slice(0, MAX_PROMPT_LENGTH);
}

/**
 * Builds an optional system instruction for gemini-4-live-translate (e.g. formality
 * register or domain glossary). Returns undefined when empty so the model runs with
 * zero prompt overhead by default.
 */
export function buildLiveTranslateInstruction(
  sourceLang: Language,
  targetLang: Language,
  customPrompt?: string,
): string | undefined {
  const trimmedCustom = customPrompt ? sanitizeCustomPrompt(customPrompt).trim() : '';
  if (!trimmedCustom) return undefined;
  return replaceLanguagePlaceholders(trimmedCustom, sourceLang, targetLang);
}

export function replaceLanguagePlaceholders(prompt: string, sourceLang: Language, targetLang: Language): string {
  return prompt
    .replace(/\{source\}/gi, sourceLang.nativeName)
    .replace(/\{target\}/gi, targetLang.nativeName)
    .replace(/\{source_code\}/gi, sourceLang.code)
    .replace(/\{target_code\}/gi, targetLang.code)
    .replace(/\{source_english\}/gi, sourceLang.name)
    .replace(/\{target_english\}/gi, targetLang.name);
}
