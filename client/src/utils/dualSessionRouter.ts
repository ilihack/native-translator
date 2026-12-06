/**
 * Coordinates audio chunk gating and speaker ownership between the two parallel
 * Gemini 4 Live Translate streams (toTarget & toSource) in Two-Way mode.
 * Filters comfort-noise frames from idle sessions and prevents brief blips from locking out speech.
 * @inputs Incoming PCM RMS levels, inputTranscription language codes, outputTranscription text
 * @exports DualSessionRouter, TranslateRole, AudioChunkDecision
 */
import { AUDIO_CONFIG } from '../config';
import { matchesLanguageCode, type Language } from '../config/languages';

export type TranslateRole = 'toTarget' | 'toSource';

export interface AudioChunkDecision {
  play: boolean;
  preempted: boolean;
}

const EXPECTED_SPEAKER_TTL_MS = 2500;
const OUTPUT_TEXT_FRESH_MS = 1500;
const OWNER_TEXT_GRACE_MS = 2000;

export class DualSessionRouter {
  private activeOwner: TranslateRole | null = null;
  private expectedSpeaker: TranslateRole | null = null;
  private expectedSpeakerAt = 0;
  private lastSpeechAt: Record<TranslateRole, number> = { toTarget: 0, toSource: 0 };
  private lastOutputTextAt: Record<TranslateRole, number> = { toTarget: 0, toSource: 0 };

  getOwner(): TranslateRole | null {
    return this.activeOwner;
  }

  /**
   * Records the spoken input language reported by Gemini's native inputTranscription.languageCode
   * so we know which parallel stream is expected to translate the current utterance.
   */
  noteInputLanguage(
    languageCode: string | undefined,
    sourceLang: Language,
    targetLang: Language,
    now: number,
  ): void {
    if (!languageCode) return;
    if (matchesLanguageCode(languageCode, sourceLang)) {
      this.expectedSpeaker = 'toTarget';
      this.expectedSpeakerAt = now;
    } else if (matchesLanguageCode(languageCode, targetLang)) {
      this.expectedSpeaker = 'toSource';
      this.expectedSpeakerAt = now;
    }
  }

  /**
   * Records non-empty outputTranscription text from a translating stream.
   * If the opposite stream had grabbed ownership on a noise blip without producing any
   * translated text, ownership is released immediately so real translation can play.
   */
  noteOutputText(role: TranslateRole, text: string | undefined, now: number): void {
    if (!text || !text.trim()) return;
    this.lastOutputTextAt[role] = now;
    if (
      this.activeOwner &&
      this.activeOwner !== role &&
      (this.lastOutputTextAt[this.activeOwner] === 0 ||
        now - this.lastOutputTextAt[this.activeOwner] > OWNER_TEXT_GRACE_MS)
    ) {
      this.activeOwner = null;
    }
  }

  /**
   * Decides whether a 24 kHz PCM chunk from `role` with measured Int16 `rms` should be
   * played to the speaker, filtering idle noise-floor frames and resolving speaker ownership.
   */
  shouldPlayAudioChunk(role: TranslateRole, rms: number, now: number): AudioChunkDecision {
    const isSpeech = rms >= AUDIO_CONFIG.TRANSLATE_SILENCE_RMS_THRESHOLD;
    const inHangover =
      this.lastSpeechAt[role] > 0 &&
      now - this.lastSpeechAt[role] <= AUDIO_CONFIG.TRANSLATE_AUDIO_HANGOVER_MS;

    if (!isSpeech) {
      if (this.activeOwner === role && inHangover) {
        return { play: true, preempted: false };
      }
      return { play: false, preempted: false };
    }

    this.lastSpeechAt[role] = now;

    if (this.activeOwner === role) {
      return { play: true, preempted: false };
    }

    const roleHasOutputText =
      this.lastOutputTextAt[role] > 0 &&
      now - this.lastOutputTextAt[role] <= OUTPUT_TEXT_FRESH_MS;
    const expectedFresh =
      this.expectedSpeaker !== null &&
      this.expectedSpeakerAt > 0 &&
      now - this.expectedSpeakerAt <= EXPECTED_SPEAKER_TTL_MS;

    if (this.activeOwner === null) {
      // If Gemini already identified the spoken language as this session's OWN target language
      // (so the OTHER session should translate), block unconfirmed blips from grabbing the lock.
      if (expectedFresh && this.expectedSpeaker !== role && !roleHasOutputText) {
        return { play: false, preempted: false };
      }
      // Require either confirmed outputTranscription text or strong speech energy (>= 900 RMS)
      // to acquire an idle lock, preventing brief ~650 RMS unconfirmed transition blips from playing.
      if (!roleHasOutputText && rms < AUDIO_CONFIG.TRANSLATE_ACQUIRE_RMS_THRESHOLD) {
        return { play: false, preempted: false };
      }
      this.activeOwner = role;
      return { play: true, preempted: false };
    }

    // Opposite session currently owns playback. Allow preemption if:
    //  (a) the owner has stopped sending real speech for SPEAKER_LOCK_IDLE_MS, OR
    //  (b) this session has confirmed outputTranscription text while the owner has none
    //      (meaning the owner only grabbed the lock on a brief stray spike).
    const ownerIdle =
      this.lastSpeechAt[this.activeOwner] === 0 ||
      now - this.lastSpeechAt[this.activeOwner] >= AUDIO_CONFIG.SPEAKER_LOCK_IDLE_MS;
    const ownerHasOutputText =
      this.lastOutputTextAt[this.activeOwner] > 0 &&
      now - this.lastOutputTextAt[this.activeOwner] <= OWNER_TEXT_GRACE_MS;

    if (ownerIdle || (roleHasOutputText && !ownerHasOutputText)) {
      this.activeOwner = role;
      return { play: true, preempted: true };
    }

    return { play: false, preempted: false };
  }

  /**
   * Releases speaker ownership and clears the previous turn's language bias once the PCM
   * player finishes draining a speech burst, so the next turn starts unbiased.
   */
  onPlaybackEnded(): void {
    this.activeOwner = null;
    this.expectedSpeaker = null;
    this.expectedSpeakerAt = 0;
  }

  /** Resets all router state on session start, teardown, or interruption. */
  reset(): void {
    this.activeOwner = null;
    this.expectedSpeaker = null;
    this.expectedSpeakerAt = 0;
    this.lastSpeechAt = { toTarget: 0, toSource: 0 };
    this.lastOutputTextAt = { toTarget: 0, toSource: 0 };
  }
}
