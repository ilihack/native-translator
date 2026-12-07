# Changelog

All notable changes to Native Translator are documented here.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
Versioning: [Semantic Versioning](https://semver.org/)

---

## [2.0.1] — 2026-12-07

### Added
- **Playback Pre-Buffer** selector in Advanced Settings (`0ms` Off [Default/TOP], `60ms`, `100ms`, `140ms`) — instant playback at `0ms` by default, with optional jitter buffering for choppy Wi-Fi/mobile networks.
- **Hardware Echo Cancellation (AEC)** toggle in Advanced Settings (Default: On) controlling browser/device AEC in both Two-Way and One-Way modes, with granted audio track settings logged for diagnostics.
- **System Instruction On/Off toggle** in Advanced Settings (Default: Off — keeps saved/classic prompt text intact without sending it unless enabled).

### Changed
- Restored ultra-low-latency audio defaults: `20ms` (`960` samples @ 48 kHz, `TOP`) default input buffer with classic `16 / 20 / 24 / 40 ms` presets (automatically migrating temporary `4800` configs back to `960`), `latencyHint: 0`, and `0ms` default playback pre-buffer.
- Curated preset voices to 6 flagship Gemini HD voices (`Puck`, `Charon`, `Orus`, `Aoede`, `Kore`, `Zephyr`) alongside **Instant Voice Replication** (`TOP` default).
- Removed client-side One-Way RMS hangover gating (`lastPrimarySpeechAtRef`) and tightened Two-Way natural completion & echo tail timing (`450ms` silence window + `80ms` post-drain margin).

### Fixed
- **One-Way language swap `"API Key Problem"` flash:** added WebSocket generation guards (`sessionGenRef`), synchronous `IDLE` transition in `hardReset()`, auth vs. transient close-code classification, and a 12 s validation timeout.
- **Two-Way audio dropouts & self-interruption:** guarded `serverContent.interrupted` by active `DualSessionRouter` owner, removed mid-conversation pause beeps on continuous-stream silence gaps, fixed `turnHadRealAudioRef` async race on playback start, and removed destructive debug jitter resampler resets.

---

## [2.0.0] — 2026-12-06

### Added
- **Gemini 4 Live Translate (`gemini-4-live-translate`, `v1beta`)** powered by `@google/genai` 3 with native `translationConfig` continuous speech-to-speech streaming.
- **Instant Voice Replication** (`voiceName: 'replicate'`, default) preserving the speaker's vocal tone and cadence, alongside all HD preset voices.
- **Two-Way & One-Way translation modes:**
  - **Two-Way (default):** Two parallel `gemini-4-live-translate` streams (`A → B` & `B → A`, `echoTargetLanguage: false`) coordinated by `DualSessionRouter` with Int16 RMS noise-floor gating, acquire-threshold blip suppression, `inputTranscription.languageCode` routing, and immediate blip preemption.
  - **One-Way:** Single full-duplex continuous stream with optional `echoTargetLanguage` toggle and a 1-tap direction swap button on the main screen.
- Support for both `AIza…` and `AQ.…` Google AI API key formats in client-side validation.
- Unit & integration tests for `DualSessionRouter`, `calculateRmsFromPcmBytes`, `buildLiveConfig`, `SettingsOverlay`, and continuous-stream `player.worklet.ts` (141 passing tests).

### Changed
- Migrated exclusively to the Gemini 4 Live Translate series; saved configurations from previous default models (`gemini-3.8-live` and earlier) migrate automatically to `gemini-4-live-translate` without losing API keys or preferences, while obsolete 3.x fields (`vad*`, `temperature`, `topP`, `topK`, `triggerTokens`) are stripped.
- **Funny Mode** is displayed greyed-out (`Unavailable on Gemini 4`) in Settings and not sent to the API, because `gemini-4-live-translate` ignores stylistic/persona prompts; personality definitions remain preserved in code for future models.
- **System Instruction / Glossary** remains active under Advanced Settings specifically for glossary and terminology overrides.
- Updated input framing to Google's recommended 100 ms cadence (`4800` samples at 48 kHz) and continuous-stream natural utterance completion (`STREAM_END_SILENCE_MS`).
- Updated dependencies across the stack: `@google/genai` 3, React 19.3, Vite 8, Express 5, Tailwind CSS 4, Vitest 5, Node 24, and the native TypeScript 7 compiler (with the official TypeScript 6 compiler API bridge for ESLint).
- Updated vulnerable transitive dependencies via targeted overrides.
- Updated landing page highlights and FAQ to feature Instant Voice Replication and refreshed the Service Worker cache.

### Fixed
- Eliminated Two-Way cross-session lockouts and transition blips caused by idle ~5 RMS comfort noise and unconfirmed spikes on `echoTargetLanguage: false` streams.
- Player resampling no longer drops the final sample of each PCM packet or loses downsampling phase.
- Latency estimation ignores silent input frames and does not discard responses outside the previous 50–5000 ms display window.
- Production server shares development's security headers, compression, body limits, and safe error handling; shipped inline landing scripts receive exact CSP hashes.
- Build configuration no longer substitutes server API keys into frontend code.
- Type and lint checks preserve tool failures instead of passing when an error does not match a text filter.

---

## [7.0.0] — 2026-03-30

### Changed
- All user-facing text translated to English (was partially German)
- Service Worker bumped to `native-translator-v7.0.0`

### Fixed
- False reconnects on long AI responses (speaking watchdog now resets on every PCM chunk)
- AI silence hang: 3 s watchdog detects model generating only null PCM bytes (`AAA=`)
- No-response hang: 15 s guard detects AI not responding while in LISTENING state

### Added
- Log persistence: logs flushed to `localStorage` every 3 s, restored on next session
- "Copy Logs (+ last session)" button merges current + previous session logs
- Privacy notice below API key input (green shield box)
- Open-source release: LICENSE, README, CONTRIBUTING, SECURITY, CHANGELOG, GitHub templates

---

## [6.4.0] — 2026-03 (pre-OSS)

### Changed
- Default temperature: 0.3 → 0.7
- Default VAD prefix padding: 100 ms → 50 ms
- Default VAD silence duration: 500 ms → 300 ms
- VAD controls grayed out with informational note

### Added
- Context Window Trigger field with ALPHA badge
- `withCtxTimeout()`: 3 s timeout wrapper for `AudioContext` suspend/resume calls
- `selfInitiatedCloseRef`: prevents double-reconnect in `onclose` handler
- Exponential backoff reconnect (1 s, 2 s, 4 s, 8 s — max 4 attempts)

---

## [6.3.0] — 2026-02

### Added
- Script-based language detection (`scriptDetection.ts`)
- Prompt sanitizer: strips bidi override characters and control chars
- `promptBuilder.ts` with placeholder replacement (`{source}`, `{target}`, etc.)
- Personality mode (random translation style)
- `storageConfig.ts` allowlist-based config sanitizer

### Fixed
- iOS PWA ↔ Safari context switch losing consent state (now dual localStorage + cookie)

---

## [6.0.0] — 2026-01

### Added
- Two-page routing: `/` (SEO landing page, pure HTML) + `/app` (React SPA)
- JSON-LD schemas: `WebSite`, `SoftwareApplication`, `FAQPage`
- PWA installation support, screen wake lock
- Service Worker offline caching
- `ServiceWorkerUpdateToast` for update notifications

### Changed
- Moved from single-page to split landing/app architecture for SEO

---

## [5.0.0] — 2025-12

### Added
- Initial public release
- Real-time bidirectional voice translation via Gemini Live API
- 24 language support
- AudioWorklet-based recorder (48 kHz → 16 kHz resampling) and player (24 kHz PCM)
- Finite state machine: `IDLE → CONNECTING → LISTENING → SPEAKING → ERROR`
- `localStorage`-based config persistence
