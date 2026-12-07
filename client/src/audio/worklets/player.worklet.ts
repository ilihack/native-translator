/**
 * AudioWorkletProcessor source code (as string) for continuous-stream playback of
 * 24 kHz PCM Int16 audio from Gemini 4 Live Translate. Handles ring-buffer pooling,
 * phase-continuous linear resampling, and natural silence-gap utterance completion.
 * @inputs PCM Int16 chunks via MessagePort, processorOptions for sampleRate
 * @exports PCM_PLAYER_WORKLET_CODE string constant for Blob URL registration
 */
import { AUDIO_CONFIG } from '../../config';

export const PCM_PLAYER_WORKLET_CODE = `
class PCMPlayerProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.sourceSampleRate = options.processorOptions?.sampleRate || 24000;
    this.targetSampleRate = sampleRate;
    this.resampleRatio = this.sourceSampleRate / this.targetSampleRate;
    this.loggingEnabled = options.processorOptions?.loggingEnabled || false;
    // Gemini 4 Live Translate streams audio continuously without turnComplete signals,
    // so playback ends cleanly after STREAM_END_SILENCE_MS of drained buffer silence.
    this.streamEndSilenceSeconds = ${AUDIO_CONFIG.STREAM_END_SILENCE_MS / 1000};
    this.streamPauseStart = null;

    // Optional jitter pre-buffer (ms) configurable in Settings; 0 = instant playback (default).
    const prebufferMs = Math.max(0, Number(options.processorOptions?.prebufferMs ?? ${AUDIO_CONFIG.DEFAULT_PLAYER_PREBUFFER_MS}) || 0);
    this.prebufferSamples = Math.round(this.sourceSampleRate * (prebufferMs / 1000));
    this.prebufferMaxWaitSeconds = prebufferMs > 0
      ? Math.max(prebufferMs + ${AUDIO_CONFIG.PLAYER_PREBUFFER_MAX_WAIT_OVERHEAD_MS}, 180) / 1000
      : 0;
    this.prebufferStartTime = null;

    this.chunks = [];
    this.readIndex = 0;       // deque read pointer — avoids O(n) shift() in hot path
    this.currentChunk = null;
    this.chunkPosition = 0;
    this.isPlaying = false;

    // Float32Array pool keyed by length — avoids allocation on every incoming PCM chunk
    this.floatPool = new Map();

    // Optional explicit endOfStream tail (kept for clean explicit flushing if ever signalled)
    this.endOfStreamReceived = false;
    this.postStreamDelaySeconds = ${AUDIO_CONFIG.PLAYER_TAIL_MS / 1000};
    this.postStreamDelayStart = null;
    this.inPostStreamDelay = false;

    this.stats = {
      totalChunksReceived: 0,
      totalSamplesReceived: 0,
      totalSamplesPlayed: 0,
      maxBufferLevel: 0,
      minBufferLevelWhilePlaying: Infinity,
      playStartTime: 0,
      lastStatsReport: 0,
      peakAmplitude: 0
    };

    this.errorCount = 0;
    this.lastErrorTime = 0;

    this.port.onmessage = (e) => {
      try {
      if (e.data.type === 'pcm') {
        const int16 = new Int16Array(e.data.buffer, 0, e.data.length / 2);
        const len = int16.length;
        const pool = this.floatPool.get(len);
        const floatData = (pool && pool.length > 0) ? pool.pop() : new Float32Array(len);
        let maxAmp = 0;
        for (let i = 0; i < len; i++) {
          floatData[i] = int16[i] / 32768.0;
          const abs = floatData[i] < 0 ? -floatData[i] : floatData[i];
          if (abs > maxAmp) maxAmp = abs;
        }
        this.chunks.push(floatData);

        this.stats.totalChunksReceived++;
        this.stats.totalSamplesReceived += floatData.length;
        if (maxAmp > this.stats.peakAmplitude) this.stats.peakAmplitude = maxAmp;

        // Reset silence-gap timer when new speech audio arrives.
        this.streamPauseStart = null;
        if (this.inPostStreamDelay) {
          this.postStreamDelayStart = currentTime;
        }

        const bufferLevel = this.getBufferLevelMs();
        if (bufferLevel > this.stats.maxBufferLevel) {
          this.stats.maxBufferLevel = bufferLevel;
        }

        if (!this.isPlaying) {
          if (this.prebufferSamples === 0 || this.getTotalBufferedSamples() >= this.prebufferSamples || this.endOfStreamReceived) {
            this.startPlayback(bufferLevel);
          } else if (this.prebufferStartTime === null) {
            this.prebufferStartTime = currentTime;
          }
        }
      } else if (e.data.type === 'endOfStream') {
        this.endOfStreamReceived = true;
        if (!this.isPlaying && this.getTotalBufferedSamples() > 0) {
          this.startPlayback(this.getBufferLevelMs());
        }
      } else if (e.data.type === 'clear') {
        const droppedSamples = this.getTotalBufferedSamples();

        for (let i = this.readIndex; i < this.chunks.length; i++) {
          const arr = this.chunks[i];
          if (arr) {
            const pool = this.floatPool.get(arr.length) || [];
            if (pool.length < 8) pool.push(arr);
            this.floatPool.set(arr.length, pool);
          }
        }
        if (this.currentChunk) {
          const pool = this.floatPool.get(this.currentChunk.length) || [];
          if (pool.length < 8) pool.push(this.currentChunk);
          this.floatPool.set(this.currentChunk.length, pool);
        }

        this.chunks = [];
        this.readIndex = 0;
        this.currentChunk = null;
        this.chunkPosition = 0;
        this.endOfStreamReceived = false;
        this.postStreamDelayStart = null;
        this.inPostStreamDelay = false;
        this.streamPauseStart = null;
        this.prebufferStartTime = null;
        if (this.isPlaying) {
          this.isPlaying = false;
          this.port.postMessage({
            type: 'ended',
            reason: 'clear',
            droppedSamples,
            stats: this.getStatsSnapshot()
          });
        }
      } else if (e.data.type === 'enableLogging') {
        this.loggingEnabled = e.data.enabled;
      } else if (e.data.type === 'getStats') {
        this.port.postMessage({ type: 'stats', stats: this.getStatsSnapshot() });
      } else if (e.data.type === 'terminate') {
        this.terminated = true;
      }
      } catch (err) {
        this.reportError('onmessage', err);
      }
    };
  }

  startPlayback(bufferLevel) {
    this.isPlaying = true;
    this.prebufferStartTime = null;
    this.stats.playStartTime = currentTime;
    this.stats.minBufferLevelWhilePlaying = bufferLevel;
    this.endOfStreamReceived = false;
    this.port.postMessage({ type: 'started', bufferMs: bufferLevel });
  }

  reportError(context, err) {
    const now = currentTime * 1000;
    this.errorCount++;
    if (now - this.lastErrorTime < 1000) {
      return;
    }
    this.lastErrorTime = now;
    this.port.postMessage({
      type: 'error',
      context: context,
      message: String(err),
      errorCount: this.errorCount
    });
    this.errorCount = 0;
  }

  getTotalBufferedSamples() {
    let total = 0;
    for (let i = this.readIndex; i < this.chunks.length; i++) {
      total += this.chunks[i].length;
    }
    if (this.currentChunk) {
      total += this.currentChunk.length - Math.floor(this.chunkPosition);
    }
    return total;
  }

  getBufferLevelMs() {
    const samples = this.getTotalBufferedSamples();
    return Math.round((samples / this.sourceSampleRate) * 1000);
  }

  getStatsSnapshot() {
    const bufferMs = this.getBufferLevelMs();
    return {
      totalChunksReceived: this.stats.totalChunksReceived,
      totalSamplesReceived: this.stats.totalSamplesReceived,
      totalSamplesPlayed: this.stats.totalSamplesPlayed,
      maxBufferMs: this.stats.maxBufferLevel,
      minBufferMs: this.stats.minBufferLevelWhilePlaying === Infinity ? 0 : this.stats.minBufferLevelWhilePlaying,
      currentBufferMs: bufferMs,
      chunksQueued: this.chunks.length - this.readIndex,
      peakAmplitude: Math.round(this.stats.peakAmplitude * 100) / 100,
      resampleRatio: this.resampleRatio,
      sourceSampleRate: this.sourceSampleRate,
      targetSampleRate: this.targetSampleRate
    };
  }

  process(inputs, outputs, parameters) {
    if (this.terminated) return false;
    try {
      const output = outputs[0];
      if (!output || output.length === 0) return true;

      if (this.readIndex >= 32) {
        this.chunks.splice(0, this.readIndex);
        this.readIndex = 0;
      }

      const channel = output[0];
      const frameSize = channel.length;
      let samplesPlayedThisFrame = 0;

      // When the user enables a playback pre-buffer (> 0ms), wait from idle until
      // prebufferSamples accumulate or prebufferMaxWaitSeconds elapses so short replies never stall.
      if (!this.isPlaying && this.prebufferSamples > 0) {
        if (
          this.prebufferStartTime !== null &&
          this.getTotalBufferedSamples() > 0 &&
          (this.getTotalBufferedSamples() >= this.prebufferSamples ||
            this.endOfStreamReceived ||
            currentTime - this.prebufferStartTime >= this.prebufferMaxWaitSeconds)
        ) {
          this.startPlayback(this.getBufferLevelMs());
        } else {
          channel.fill(0);
          for (let ch = 1; ch < output.length; ch++) {
            output[ch].set(channel);
          }
          return true;
        }
      }

      for (let i = 0; i < frameSize; i++) {
        if (!this.currentChunk) {
          if (this.readIndex < this.chunks.length) {
            this.currentChunk = this.chunks[this.readIndex++];
          } else {
            if (this.isPlaying) {
              if (this.endOfStreamReceived) {
                if (!this.inPostStreamDelay) {
                  this.postStreamDelayStart = currentTime;
                  this.inPostStreamDelay = true;
                } else if (currentTime - this.postStreamDelayStart >= this.postStreamDelaySeconds) {
                  this.isPlaying = false;
                  this.endOfStreamReceived = false;
                  this.postStreamDelayStart = null;
                  this.inPostStreamDelay = false;
                  this.streamPauseStart = null;
                  this.port.postMessage({
                    type: 'ended',
                    reason: 'complete',
                    stats: this.getStatsSnapshot()
                  });
                }
              } else {
                // Continuous-stream natural completion after buffer stays empty for STREAM_END_SILENCE_MS.
                if (this.streamPauseStart === null) {
                  this.streamPauseStart = currentTime;
                } else if (currentTime - this.streamPauseStart >= this.streamEndSilenceSeconds) {
                  this.isPlaying = false;
                  this.streamPauseStart = null;
                  this.port.postMessage({
                    type: 'ended',
                    reason: 'natural',
                    stats: this.getStatsSnapshot()
                  });
                }
              }
            }
            channel.fill(0, i);
            break;
          }
        }

        const srcPos = this.chunkPosition;
        const srcIdx = Math.floor(srcPos);
        const frac = srcPos - srcIdx;

        if (srcIdx >= this.currentChunk.length) {
          const pool = this.floatPool.get(this.currentChunk.length) || [];
          if (pool.length < 8) pool.push(this.currentChunk);
          this.floatPool.set(this.currentChunk.length, pool);
          this.chunkPosition = srcPos - this.currentChunk.length;
          this.currentChunk = null;
          i--;
          continue;
        }

        const s0 = this.currentChunk[srcIdx];
        const nextChunk = this.chunks[this.readIndex];
        const s1 = srcIdx + 1 < this.currentChunk.length
          ? this.currentChunk[srcIdx + 1]
          : (nextChunk?.[0] ?? s0);
        channel[i] = s0 + (s1 - s0) * frac;
        samplesPlayedThisFrame++;

        this.chunkPosition += this.resampleRatio;
      }

      this.stats.totalSamplesPlayed += samplesPlayedThisFrame;

      if (this.isPlaying && this.loggingEnabled) {
        const bufferMs = this.getBufferLevelMs();
        if (bufferMs < this.stats.minBufferLevelWhilePlaying) {
          this.stats.minBufferLevelWhilePlaying = bufferMs;
        }

        if (currentTime - this.stats.lastStatsReport > 1.0) {
          this.stats.lastStatsReport = currentTime;
          this.port.postMessage({ type: 'bufferStatus', stats: this.getStatsSnapshot() });
        }
      }

      for (let ch = 1; ch < output.length; ch++) {
        output[ch].set(channel);
      }
    } catch (err) {
      this.reportError('process', err);
    }

    return true;
  }
}
registerProcessor('pcm-player-processor', PCMPlayerProcessor);
`;
