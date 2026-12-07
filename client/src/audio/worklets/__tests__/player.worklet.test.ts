/**
 * Runs the real AudioWorklet source in a VM to verify packet boundaries and EOS timing.
 * @inputs PCM ramps at representative device sample rates
 * @exports None
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { PCM_PLAYER_WORKLET_CODE } from '../player.worklet';
import { AUDIO_CONFIG } from '../../../config';

function createPlayer(targetRate = 48000, extraOptions: Record<string, unknown> = {}) {
  const events: Array<{ type: string; reason?: string }> = [];
  let Processor: any;
  const context = {
    sampleRate: targetRate, currentTime: 0,
    AudioWorkletProcessor: class {
      port = { onmessage: null, postMessage: (message: any) => events.push(message) };
    },
    registerProcessor: (_name: string, ctor: any) => { Processor = ctor; },
  };
  runInNewContext(PCM_PLAYER_WORKLET_CODE, context);
  const player = new Processor({ processorOptions: { sampleRate: 24000, ...extraOptions } });
  const pcm = (values: number[]) => {
    const data = new Int16Array(values);
    player.port.onmessage({ data: { type: 'pcm', buffer: data.buffer, length: data.byteLength } });
  };
  const render = (size: number) => {
    const output = new Float32Array(size);
    player.process([], [[output]], {});
    return Array.from(output, sample => sample * 32768);
  };
  return { player, pcm, render, events, context };
}

describe('PCM packet boundaries', () => {
  it.each([24000, 48000, 96000])('plays every last sample at %s Hz', rate => {
    const { pcm, render } = createPlayer(rate);
    pcm([100, 200, 300]); pcm([400, 500, 600]);
    const ratio = rate / 24000;
    const output = render(6 * ratio);
    for (let source = 0; source < 6; source++) {
      expect(output[source * ratio]).toBeCloseTo((source + 1) * 100);
    }
    expect(output[3 * ratio - 1]).toBeCloseTo(400 - 100 / ratio);
  });
  it('preserves downsampling overshoot even with one-sample packets', () => {
    const { pcm, render } = createPlayer(16000);
    for (let i = 0; i < 9; i++) pcm([100 * (i + 1)]);
    expect(render(6)).toEqual([100, 250, 400, 550, 700, 850]);
  });
  it('keeps fractional phase at 44.1 kHz across packets', () => {
    const { pcm, render } = createPlayer(44100);
    pcm([100, 200, 300]); pcm([400, 500, 600, 700]);
    const output = render(10);
    output.forEach((value, i) => expect(value).toBeCloseTo(100 + i * 100 * 24000 / 44100, 3));
  });
  it('ends after the configured tail, not immediately or after the old 180ms', () => {
    const { player, pcm, render, events, context } = createPlayer(24000);
    pcm([100, 200]);
    player.port.onmessage({ data: { type: 'endOfStream' } });
    render(4);
    expect(events.some(event => event.type === 'ended')).toBe(false);
    context.currentTime = AUDIO_CONFIG.PLAYER_TAIL_MS / 1000 + 0.001;
    render(4);
    expect(events).toContainEqual(expect.objectContaining({ type: 'ended', reason: 'complete' }));
  });
  it('resets the tail when an ordered late packet arrives', () => {
    const { player, pcm, render, events, context } = createPlayer(24000);
    pcm([100]); player.port.onmessage({ data: { type: 'endOfStream' } }); render(4);
    context.currentTime = 0.06; pcm([200]); render(4);
    context.currentTime = 0.09; render(4);
    expect(events.some(event => event.type === 'ended')).toBe(false);
    context.currentTime = 0.15; render(4);
    expect(events).toContainEqual(expect.objectContaining({ reason: 'complete' }));
  });
  it('releases the processor after termination', () => {
    const { player } = createPlayer();
    player.port.onmessage({ data: { type: 'terminate' } });
    expect(player.process([], [[new Float32Array(128)]], {})).toBe(false);
  });
  it('ends continuous streams naturally after silence without turnSignalMissing', () => {
    const { pcm, render, events, context } = createPlayer(24000);
    pcm([100, 200, 300, 400]);
    render(8);
    expect(events.some(event => event.type === 'ended')).toBe(false);
    // Advance past STREAM_END_SILENCE_MS without sending endOfStream
    context.currentTime = AUDIO_CONFIG.STREAM_END_SILENCE_MS / 1000 + 0.05;
    render(4);
    expect(events).toContainEqual(expect.objectContaining({ type: 'ended', reason: 'natural' }));
    expect(events.some(event => event.type === 'turnSignalMissing')).toBe(false);
    // Subsequent speech burst starts cleanly
    pcm([500, 600]);
    render(4);
    expect(events.filter(event => event.type === 'started').length).toBe(2);
  });
  it('holds playback when optional prebufferMs > 0 and flushes short utterances automatically', () => {
    const { pcm, render, events, context } = createPlayer(24000, { prebufferMs: 100 });
    // Queue 40 ms (< 100 ms pre-buffer): stays silent and waits
    pcm(new Array(960).fill(1000));
    const silentOut = render(128);
    expect(events.some(event => event.type === 'started')).toBe(false);
    expect(silentOut.every(v => v === 0)).toBe(true);
    // Advance past max wait (180 ms): short utterance flushes automatically
    context.currentTime = 0.2;
    const flushedOut = render(128);
    expect(events).toContainEqual(expect.objectContaining({ type: 'started' }));
    expect(flushedOut[0]).toBeCloseTo(1000, 0);
  });
  it('starts playback immediately when buffered PCM reaches configured prebufferMs', () => {
    const { pcm, render, events } = createPlayer(24000, { prebufferMs: 60 });
    const samples60ms = Math.ceil(24000 * 0.06);
    pcm(new Array(samples60ms).fill(2000));
    expect(events).toContainEqual(expect.objectContaining({ type: 'started' }));
    expect(render(64)[0]).toBeCloseTo(2000, 0);
  });
});
