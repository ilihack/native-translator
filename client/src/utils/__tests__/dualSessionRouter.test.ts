/**
 * Unit tests for client/src/utils/dualSessionRouter.ts verifying RMS noise-floor
 * gating, languageCode speaker guidance, blip preemption, and idle ownership release.
 * @inputs Simulated Two-Way Gemini 4 Live Translate audio & transcription events
 * @exports None
 */
import { describe, it, expect } from 'vitest';
import { DualSessionRouter } from '../dualSessionRouter';
import type { Language } from '../../config/languages';

const EN: Language = {
  code: 'en', name: 'English', nativeName: 'English',
  placeholder: '', startPlaceholder: '', scriptRanges: [],
};
const DE: Language = {
  code: 'de', name: 'German', nativeName: 'Deutsch',
  placeholder: '', startPlaceholder: '', scriptRanges: [],
};

describe('DualSessionRouter', () => {
  it('filters out low-RMS comfort noise frames from idle echoTargetLanguage=false streams', () => {
    const router = new DualSessionRouter();
    // Empirically observed idle noise floor from gemini-4-live-translate is ~5 RMS
    expect(router.shouldPlayAudioChunk('toTarget', 5, 1000)).toEqual({ play: false, preempted: false });
    expect(router.shouldPlayAudioChunk('toSource', 12, 1040)).toEqual({ play: false, preempted: false });
    expect(router.getOwner()).toBeNull();
  });

  it('plays speech chunks and preserves trailing consonant hangover for the active owner only', () => {
    const router = new DualSessionRouter();
    expect(router.shouldPlayAudioChunk('toTarget', 6500, 1000)).toEqual({ play: true, preempted: false });
    expect(router.getOwner()).toBe('toTarget');
    // Within 350ms hangover, quiet tail passes for owner but not opposite stream
    expect(router.shouldPlayAudioChunk('toTarget', 20, 1250)).toEqual({ play: true, preempted: false });
    expect(router.shouldPlayAudioChunk('toSource', 20, 1250)).toEqual({ play: false, preempted: false });
    // After hangover expires, quiet comfort noise is dropped again
    expect(router.shouldPlayAudioChunk('toTarget', 20, 1450)).toEqual({ play: false, preempted: false });
  });

  it('blocks a stray spike on the wrong-language stream once inputTranscription.languageCode is known', () => {
    const router = new DualSessionRouter();
    // Speaker speaks German -> toSource (DE->EN) is expected to translate
    router.noteInputLanguage('de', EN, DE, 2000);
    // toTarget emits a brief unconfirmed spike without any output text -> blocked!
    expect(router.shouldPlayAudioChunk('toTarget', 600, 2050)).toEqual({ play: false, preempted: false });
    expect(router.getOwner()).toBeNull();
    // toSource emits real translated speech -> acquires ownership immediately
    expect(router.shouldPlayAudioChunk('toSource', 7800, 2100)).toEqual({ play: true, preempted: false });
    expect(router.getOwner()).toBe('toSource');
  });

  it('blocks brief unconfirmed ~650 RMS transition blips when idle until speech energy or outputTranscription arrives', () => {
    const router = new DualSessionRouter();
    // Empirically observed idle transition blip on the opposite session (~647 RMS, no output text)
    expect(router.shouldPlayAudioChunk('toTarget', 647, 1000)).toEqual({ play: false, preempted: false });
    expect(router.getOwner()).toBeNull();
    // Same quiet level WITH confirmed outputTranscription text IS allowed to acquire cleanly
    router.noteOutputText('toSource', 'Yes, of course.', 1050);
    expect(router.shouldPlayAudioChunk('toSource', 647, 1060)).toEqual({ play: true, preempted: false });
    expect(router.getOwner()).toBe('toSource');
  });

  it('preempts an unconfirmed blip immediately when the opposite stream emits confirmed outputTranscription', () => {
    const router = new DualSessionRouter();
    // Even if toTarget grabbed ownership on a loud stray spike (>= 900 RMS) BEFORE languageCode arrived...
    expect(router.shouldPlayAudioChunk('toTarget', 1200, 3000)).toEqual({ play: true, preempted: false });
    expect(router.getOwner()).toBe('toTarget');
    // ...as soon as toSource emits real translated text, ownership is released & toSource plays cleanly!
    router.noteOutputText('toSource', 'Yes, of course, just go straight ahead.', 3080);
    expect(router.shouldPlayAudioChunk('toSource', 8200, 3090)).toEqual({ play: true, preempted: false });
    expect(router.getOwner()).toBe('toSource');
  });

  it('allows the opposite stream to preempt after SPEAKER_LOCK_IDLE_MS of silence on the owner', () => {
    const router = new DualSessionRouter();
    router.noteOutputText('toTarget', 'Guten Tag', 1000);
    expect(router.shouldPlayAudioChunk('toTarget', 7000, 1000)).toEqual({ play: true, preempted: false });
    // While toTarget is still actively speaking (< 450ms idle), toSource cannot interrupt
    expect(router.shouldPlayAudioChunk('toSource', 6000, 1300)).toEqual({ play: false, preempted: false });
    // After 500ms without speech from toTarget, toSource takes over with preemption
    expect(router.shouldPlayAudioChunk('toSource', 6000, 1500)).toEqual({ play: true, preempted: true });
    expect(router.getOwner()).toBe('toSource');
  });

  it('releases ownership and clears language bias on onPlaybackEnded and resets cleanly', () => {
    const router = new DualSessionRouter();
    router.noteInputLanguage('en', EN, DE, 1000);
    router.shouldPlayAudioChunk('toTarget', 5000, 1000);
    expect(router.getOwner()).toBe('toTarget');
    router.onPlaybackEnded();
    expect(router.getOwner()).toBeNull();
    // Next turn from opposite speaker (DE -> EN) is no longer biased by previous turn's 'en' languageCode
    expect(router.shouldPlayAudioChunk('toSource', 5000, 1200)).toEqual({ play: true, preempted: false });
    router.reset();
    expect(router.getOwner()).toBeNull();
  });
});
