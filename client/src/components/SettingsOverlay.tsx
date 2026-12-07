/**
 * Full-screen settings overlay providing controls for Gemini 4 Live Translate:
 * API key entry, language pair & translation mode (Two-Way / One-Way), Instant Voice
 * Replication or preset voices, optional glossary/context, and client audio controls.
 * @inputs SettingsOverlayProps with current config, visibility state, and change callbacks
 * @exports Default SettingsOverlay component
 */

import { useEffect, useState, useRef } from 'react';
import { AudioConfig, STORAGE_KEY } from '../hooks/useLiveSession';
import { MALE_VOICES, FEMALE_VOICES, SUPPORTED_LANGUAGES, GEMINI_DEFAULTS, AUDIO_CONFIG, VOICE_REPLICATE_ID, LEGACY_LIVE_AGENT_PROMPT_TEMPLATE } from '../constants';
import { logger } from '../utils/logger';
import { useToast } from '@/hooks/use-toast';
import { HelpCircle, X, ShieldCheck, Sparkles, ArrowLeftRight, ArrowRight } from 'lucide-react';
import { ImpressumPage, DatenschutzPage } from './LegalPages';

/** Accepts both classic Google AI Studio keys (AIza..., 39 chars) and newer AQ.... keys. */
const isValidGeminiApiKeyFormat = (key: string): boolean =>
  /^AIza[0-9A-Za-z_-]{35}$/.test(key) || /^AQ\.[0-9A-Za-z_-]{40,}$/.test(key);

interface SettingsOverlayProps {
  isVisible: boolean;
  onClose: (didChange: boolean) => void;
  latency: number;
  processingTime: number;
  config: AudioConfig;
  setConfig: React.Dispatch<React.SetStateAction<AudioConfig>>;
  actualInRate?: number;
  actualOutRate?: number;
  inputBaseLatency?: number;
  outputBaseLatency?: number;
  sourceLangCode: string;
  setSourceLangCode: React.Dispatch<React.SetStateAction<string>>;
  targetLangCode: string;
  setTargetLangCode: React.Dispatch<React.SetStateAction<string>>;
  customPrompt: string;
  setCustomPrompt: React.Dispatch<React.SetStateAction<string>>;
  inputClipping?: boolean;
  inputPeakLevel?: number;
  canInstallPWA?: boolean;
  onInstallPWA?: () => void;
  audioTestReady?: boolean;
  isPlayingTestAudio?: boolean;
  playTestAudio?: () => void;
  clearTestBuffer?: () => void;
  isConnected?: boolean;
}

const SettingsOverlay: React.FC<SettingsOverlayProps> = ({
  isVisible,
  onClose,
  latency,
  config,
  setConfig,
  actualInRate: _actualInRate = 0,
  actualOutRate: _actualOutRate = 0,
  inputBaseLatency: _inputBaseLatency = 0,
  outputBaseLatency: _outputBaseLatency = 0,
  sourceLangCode,
  setSourceLangCode,
  targetLangCode,
  setTargetLangCode,
  customPrompt,
  setCustomPrompt,
  inputClipping: _inputClipping = false,
  inputPeakLevel: _inputPeakLevel = 0,
  canInstallPWA = false,
  onInstallPWA,
  audioTestReady = false,
  isPlayingTestAudio = false,
  playTestAudio,
  clearTestBuffer,
  isConnected = false
}) => {
  const [ping, setPing] = useState<number>(0);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState<string>('...');
  const [showImpressum, setShowImpressum] = useState(false);
  const [showDatenschutz, setShowDatenschutz] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'ok' | 'fail'>('idle');
  const { toast } = useToast();

  useEffect(() => {
    const getVersionFromServiceWorker = async () => {
      try {
        const response = await fetch('/sw.js');
        const text = await response.text();
        const match = text.match(/CACHE_NAME\s*=\s*['"]native-translator-v([^'"]+)['"]/);
        if (match && match[1]) {
          setAppVersion(match[1]);
        }
      } catch (e) {
        logger.ui.debug('Failed to read app version from SW', e);
        setAppVersion('?');
      }
    };
    getVersionFromServiceWorker();
  }, []);

  const helpContent: Record<string, { title: string; description: string }> = {
    apiKey: {
      title: "API Key",
      description: "The API key is your personal access key to Google Gemini, the AI that translates your speech. You need this key so the app can communicate with the Google service. The key is stored only on your device and is never shared with third parties. You can create a key for free at Google AI Studio."
    },
    languages: {
      title: "Languages & Mode",
      description: "Choose the two languages for your conversation. In Two-Way mode, two parallel Gemini 4 Live Translate streams run simultaneously so both speakers are translated hands-free. In One-Way mode, a single continuous stream translates any spoken language into your target language with a quick Swap button on the main screen."
    },
    installApp: {
      title: "Install App",
      description: "Installing as an app on your device offers several advantages: The app starts faster, and you have a convenient icon on your home screen. It also runs in full-screen mode without the browser bar. This is optional but recommended for the best user experience. Note: The app always requires an internet connection to work."
    }
  };

  const initialConfigRef = useRef<AudioConfig | null>(null);
  const initialSourceRef = useRef<string>('');
  const initialTargetRef = useRef<string>('');
  const initialPromptRef = useRef<string>('');

  const hasApiKey = config.userApiKey && config.userApiKey.trim() !== '';

  useEffect(() => {
    if (isVisible) {
      initialConfigRef.current = { ...config };
      initialSourceRef.current = sourceLangCode;
      initialTargetRef.current = targetLangCode;
      initialPromptRef.current = customPrompt;
    }
  }, [isVisible]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isVisible) {
      const measurePing = async () => {
        const start = performance.now();
        try {
          await fetch('https://generativelanguage.googleapis.com/', {
            mode: 'no-cors',
            cache: 'no-store',
          });
          const end = performance.now();
          setPing(Math.round(end - start));
        } catch (e) {
          logger.ui.debug('Ping measurement failed', e);
          setPing(-1);
        }
      };
      measurePing();
      interval = setInterval(measurePing, 2000);
    }
    return () => clearInterval(interval);
  }, [isVisible]);

  const updateOutputGain = (val: string) => {
    const num = parseFloat(val);
    if (!isNaN(num)) {
      setConfig(prev => ({ ...prev, outputGain: num }));
    }
  };

  const updateSoftClipDrive = (val: string) => {
    const num = parseFloat(val);
    if (!isNaN(num)) {
      setConfig(prev => ({ ...prev, softClipDrive: num }));
    }
  };

  const handleClose = () => {
    if (!hasApiKey) return;

    // Turn off audio test mode and clear buffer when leaving settings
    if (config.audioTestMode) {
      setConfig(prev => ({ ...prev, audioTestMode: false }));
    }
    if (clearTestBuffer) {
      clearTestBuffer();
    }

    const configChanged = JSON.stringify(config) !== JSON.stringify(initialConfigRef.current);
    const langChanged = sourceLangCode !== initialSourceRef.current || targetLangCode !== initialTargetRef.current;
    const promptChanged = customPrompt !== initialPromptRef.current;

    if (configChanged || langChanged || promptChanged) {
      logger.ui.info('Settings changed', {
        configChanged,
        langChanged,
        promptChanged,
        sourceLang: sourceLangCode,
        targetLang: targetLangCode,
        voice: config.voiceName,
        model: config.modelName,
        translationMode: config.translationMode,
      });
    }

    onClose(configChanged || langChanged || promptChanged);
  };

  const resetAdvancedSettings = async () => {
    if (isResetting) return;
    setIsResetting(true);
    logger.ui.info('Reset advanced settings requested');

    const savedApiKey = config.userApiKey;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      config: { userApiKey: savedApiKey }
    }));

    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      logger.ui.info('Clearing Service Worker cache');
      navigator.serviceWorker.controller.postMessage('clearCache');
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    if ('caches' in window) {
      const names = await caches.keys();
      logger.ui.info('Clearing browser caches', { count: names.length });
      await Promise.all(names.map(name => caches.delete(name)));
    }

    logger.ui.info('Settings reset complete, reloading app');
    window.location.reload();
  };

  const getPingColor = () => {
    if (ping <= 0) return 'text-zinc-400';
    if (ping < 100) return 'text-green-400';
    if (ping <= 500) return 'text-yellow-400';
    return 'text-red-400';
  };

  if (!isVisible) return null;

  return (
    <>
    <ImpressumPage isVisible={showImpressum} onClose={() => setShowImpressum(false)} />
    <DatenschutzPage isVisible={showDatenschutz} onClose={() => setShowDatenschutz(false)} />
    <div data-testid="settings-overlay" className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col p-6 items-center animate-in fade-in duration-200 overflow-y-auto">

      <div className="flex flex-col items-center mb-6 mt-4">
        <h1 className="text-blue-400 font-bold text-4xl tracking-tighter">Native Translator</h1>
        <p className="text-zinc-500 text-sm tracking-wide">Powered by Gemini 4 Live Translate</p>
      </div>

      {!hasApiKey && (
        <div className="bg-blue-600/20 border border-blue-500/50 rounded-lg p-3 mb-4 max-w-lg w-full">
          <p className="text-blue-300 text-sm text-center">
            Welcome! Follow the steps below to get started.
          </p>
        </div>
      )}

      <h2 className="text-xl font-bold mb-4 text-white uppercase tracking-widest shrink-0">
        {hasApiKey ? 'Settings' : 'Setup'}
      </h2>

      <div className="grid grid-cols-2 gap-4 w-full max-w-lg text-sm font-mono pb-8">

        <div className="col-span-2 flex items-center gap-2 mt-2">
          <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold">1</div>
          <span className="text-zinc-300 font-bold">API Key</span>
          <button
            data-testid="button-help-api-key"
            onClick={() => setHelpModalOpen('apiKey')}
            className="ml-1 text-zinc-500 hover:text-blue-400 transition-colors"
            aria-label="Help for API Key"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
          <label className="text-zinc-400 block mb-2">Google AI API Key (Gemini)</label>
          <input
            data-testid="input-api-key"
            type="password"
            value={config.userApiKey}
            onChange={(e) => {
              // Auto-strip whitespace: common paste artefact that silently breaks auth
              const cleaned = e.target.value.replace(/\s/g, '');
              setConfig(prev => ({ ...prev, userApiKey: cleaned }));
            }}
            placeholder="AIza... or AQ...."
            autoComplete="off"
            spellCheck={false}
            className="w-full bg-black text-white p-3 rounded border border-zinc-700 focus:border-green-500 focus:outline-none font-mono"
          />
          {config.userApiKey && !isValidGeminiApiKeyFormat(config.userApiKey) && (
            <p data-testid="warning-api-key-format" className="text-amber-500 text-xs mt-1" role="alert">
              Key format looks unusual — Google AI Studio keys start with &quot;AIza&quot; or &quot;AQ.&quot;
            </p>
          )}
          <div className="mt-3 flex gap-2.5 bg-green-950/40 border border-green-800/40 rounded-lg p-3">
            <ShieldCheck className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
            <p className="text-green-300/80 text-xs leading-relaxed">
              Your API key is stored <span className="font-semibold text-green-300">exclusively locally</span> in your browser (localStorage). It never leaves your device — we do not store, see, or transmit it. The connection to Google Gemini runs directly from your browser.
            </p>
          </div>
          <p className="text-zinc-600 text-xs mt-2">
            On shared devices, remove the key after use. ·{' '}
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-400 hover:text-blue-300"
            >
              Create key
            </a>
          </p>
        </div>

        <div className="col-span-2 flex items-center gap-2 mt-4">
          <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold">2</div>
          <span className="text-zinc-300 font-bold">Languages</span>
          <button
            data-testid="button-help-languages"
            onClick={() => setHelpModalOpen('languages')}
            className="ml-1 text-zinc-500 hover:text-blue-400 transition-colors"
            aria-label="Help for Languages"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
          <label className="text-zinc-400 block mb-2">
            {config.translationMode === 'one-way'
              ? 'Source Language (Swap Target)'
              : 'Source Language (Input)'}
          </label>
          <select
            data-testid="select-source-lang"
            value={sourceLangCode}
            onChange={(e) => setSourceLangCode(e.target.value)}
            className="w-full bg-black text-white p-3 rounded border border-zinc-700 focus:border-green-500 focus:outline-none"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>
        </div>

        <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
          <label className="text-zinc-400 block mb-2">Target Language (Output)</label>
          <select
            data-testid="select-target-lang"
            value={targetLangCode}
            onChange={(e) => setTargetLangCode(e.target.value)}
            className="w-full bg-black text-white p-3 rounded border border-zinc-700 focus:border-green-500 focus:outline-none"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.name})
              </option>
            ))}
          </select>
        </div>

        <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
          <label className="text-zinc-400 block mb-3">
            Translation Mode <span className="text-zinc-600 text-xs">(Default: Two-Way)</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="button-mode-two-way"
              onClick={() => setConfig(prev => ({ ...prev, translationMode: 'two-way' }))}
              className={`p-3 rounded-lg border text-left transition-all relative flex flex-col gap-1 ${
                config.translationMode === 'two-way'
                  ? 'bg-green-600/20 border-green-500 text-white'
                  : 'bg-zinc-800/60 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <span className="absolute -top-1.5 -right-1.5 bg-green-600 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-sm">
                DEFAULT
              </span>
              <span className="flex items-center gap-1.5 text-xs font-bold">
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Two-Way (A ↔ B)
              </span>
              <span className="text-[10px] text-zinc-400 leading-snug font-sans">
                Hands-free conversation via 2 parallel streams
              </span>
            </button>
            <button
              type="button"
              data-testid="button-mode-one-way"
              onClick={() => setConfig(prev => ({ ...prev, translationMode: 'one-way' }))}
              className={`p-3 rounded-lg border text-left transition-all flex flex-col gap-1 ${
                config.translationMode === 'one-way'
                  ? 'bg-blue-600/20 border-blue-500 text-white'
                  : 'bg-zinc-800/60 border-zinc-700 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-bold">
                <ArrowRight className="w-3.5 h-3.5" />
                One-Way (→ Target)
              </span>
              <span className="text-[10px] text-zinc-400 leading-snug font-sans">
                Continuous live stream with 1-tap swap button
              </span>
            </button>
          </div>
          {config.translationMode === 'one-way' && (
            <div className="mt-3 pt-3 border-t border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex flex-col text-left">
                <span className="text-white text-xs font-bold">Echo Target Language</span>
                <span className="text-zinc-500 text-[11px] font-sans">
                  Pass through speech that is already in the target language (Default: Off)
                </span>
              </div>
              <button
                type="button"
                data-testid="toggle-echo-target-language"
                onClick={() => setConfig(prev => ({ ...prev, echoTargetLanguage: !prev.echoTargetLanguage }))}
                className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${
                  config.echoTargetLanguage ? 'bg-blue-500' : 'bg-zinc-600'
                }`}
              >
                <div
                  className={`absolute top-0.5 w-6 h-6 bg-white rounded-full transition-transform ${
                    config.echoTargetLanguage ? 'left-5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        <div className="col-span-2 flex items-center gap-2 mt-4">
          <div className="w-6 h-6 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold">3</div>
          <span className="text-zinc-300 font-bold">Install App</span>
          <button
            data-testid="button-help-install-app"
            onClick={() => setHelpModalOpen('installApp')}
            className="ml-1 text-zinc-500 hover:text-blue-400 transition-colors"
            aria-label="Help for Install App"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
          {(() => {
            const isStandalone = window.matchMedia('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
            const isAndroid = /Android/.test(navigator.userAgent);

            if (isStandalone) {
              return (
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-green-600/20 flex items-center justify-center">
                    <svg className="w-5 h-5 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-green-400 font-bold">App installed</span>
                    <span className="text-zinc-500 text-xs">You are already using the app</span>
                  </div>
                </div>
              );
            }

            if (canInstallPWA) {
              return (
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-white font-bold">Install App</span>
                    <span className="text-zinc-500 text-xs">Save as app on your device</span>
                  </div>
                  <button
                    onClick={onInstallPWA}
                    data-testid="button-install-pwa"
                    className="px-4 py-2 bg-blue-600 text-white text-xs font-bold rounded-full hover:bg-blue-500 transition-colors"
                  >
                    INSTALL
                  </button>
                </div>
              );
            }

            if (isIOS) {
              return (
                <div className="flex flex-col gap-2">
                  <span className="text-white font-bold">Install App (iOS)</span>
                  <div className="flex items-center gap-2 text-zinc-400 text-sm">
                    <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                    </svg>
                    <span>Tap the Share icon</span>
                  </div>
                  <div className="flex items-center gap-2 text-zinc-400 text-sm">
                    <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                    </svg>
                    <span>Select &quot;Add to Home Screen&quot;</span>
                  </div>
                </div>
              );
            }

            if (isAndroid) {
              return (
                <div className="flex flex-col gap-2">
                  <span className="text-white font-bold">Install App (Android)</span>
                  <div className="flex items-center gap-2 text-zinc-400 text-sm">
                    <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                    </svg>
                    <span>Open the browser menu (⋮)</span>
                  </div>
                  <div className="flex items-center gap-2 text-zinc-400 text-sm">
                    <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                    </svg>
                    <span>Select &quot;Add to Home Screen&quot;</span>
                  </div>
                  <div className="flex items-center gap-2 text-zinc-400 text-sm">
                    <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    <span>Tap &quot;Install&quot;</span>
                  </div>
                </div>
              );
            }

            return (
              <div className="flex flex-col gap-2">
                <span className="text-white font-bold">Install App</span>
                <span className="text-zinc-500 text-sm">Use Chrome or Edge for the best experience</span>
              </div>
            );
          })()}
        </div>

        <div className="col-span-2 border-t border-zinc-800 my-4" />

        <div className="col-span-2 text-zinc-500 text-xs uppercase tracking-widest mb-2">Optional Settings</div>

        <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
          <label className="text-zinc-400 block mb-3">
            Voice <span className="text-zinc-600 text-xs">(Default: Instant Voice Replication)</span>
          </label>
          <div className="mb-3">
            <button
              type="button"
              data-testid="button-voice-replicate"
              onClick={() => setConfig(prev => ({ ...prev, voiceName: VOICE_REPLICATE_ID }))}
              className={`w-full p-2.5 rounded text-xs font-bold transition-all relative flex items-center justify-center gap-2 ${
                config.voiceName === VOICE_REPLICATE_ID
                  ? 'bg-green-600 text-white'
                  : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700 border border-zinc-700'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Instant Voice Replication (Match Speaker)</span>
              <span className="absolute -top-1 -right-1 bg-blue-500 text-white text-[8px] px-1 rounded-sm">TOP</span>
            </button>
            <p className="text-zinc-500 text-[10px] mt-1.5 text-center font-sans">
              Preserves the speaker&apos;s tone &amp; voice — or choose a fixed preset voice below
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-zinc-500 text-xs uppercase tracking-wider mb-2 text-center">♂ Male</div>
              <div className="flex flex-col gap-2">
                {MALE_VOICES.map((v) => (
                  <button
                    key={v.id}
                    data-testid={`button-voice-${v.id}`}
                    onClick={() => setConfig(prev => ({ ...prev, voiceName: v.id }))}
                    className={`p-2 rounded text-xs font-bold transition-all relative h-9 flex items-center justify-center text-center leading-tight ${config.voiceName === v.id ? 'bg-green-600 text-white' : 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600'}`}
                  >
                    <span className="truncate w-full">{v.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 text-xs uppercase tracking-wider mb-2 text-center">♀ Female</div>
              <div className="flex flex-col gap-2">
                {FEMALE_VOICES.map((v) => (
                  <button
                    key={v.id}
                    data-testid={`button-voice-${v.id}`}
                    onClick={() => setConfig(prev => ({ ...prev, voiceName: v.id }))}
                    className={`p-2 rounded text-xs font-bold transition-all relative h-9 flex items-center justify-center text-center leading-tight ${config.voiceName === v.id ? 'bg-green-600 text-white' : 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600'}`}
                  >
                    <span className="truncate w-full">{v.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div
          data-testid="card-funny-mode-disabled"
          className="bg-zinc-900/60 p-4 rounded-lg border border-zinc-800/80 col-span-2 opacity-60"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col text-left">
              <div className="flex items-center gap-2">
                <span className="text-zinc-400 text-sm font-semibold">Funny Mode</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-500 border border-zinc-700/80 font-sans">
                  Unavailable on Gemini 4
                </span>
              </div>
              <span className="text-zinc-500 text-xs">Add a fun personality to translations</span>
            </div>
            <select
              data-testid="select-funny-mode"
              value="off"
              disabled
              aria-disabled="true"
              className="bg-zinc-900 text-zinc-500 px-3 py-2 rounded border border-zinc-800 text-sm max-w-[180px] cursor-not-allowed"
            >
              <option value="off">Off (Disabled)</option>
              <option value="random">Random</option>
              <option value="Dramatic">Dramatic</option>
              <option value="Clickbait">Clickbait</option>
              <option value="Opposite">Opposite</option>
              <option value="Rambling">Rambling</option>
              <option value="Professor">Professor</option>
            </select>
          </div>
          <p className="text-zinc-500 text-[11px] mt-2 font-sans">
            Gemini 4 Live Translate ignores stylistic &amp; persona prompts, so Funny Mode is currently disabled and not sent to the API. Kept here for future models.
          </p>
        </div>

        <div className="col-span-2">
          <button
            data-testid="toggle-advanced-settings"
            onClick={() => setAdvancedOpen(!advancedOpen)}
            className="w-full flex items-center justify-between p-4 bg-zinc-800/50 rounded-lg border border-zinc-700 hover:bg-zinc-800 transition-colors"
          >
            <span className="text-zinc-300 font-bold">Advanced Settings</span>
            <svg
              className={`w-5 h-5 text-zinc-400 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>

        {advancedOpen && (
          <>
            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex justify-between items-center mb-1">
                <p className="text-zinc-500">Time to First Response</p>
                <p className="text-green-400 font-mono">
                  {latency > 0 ? `${latency}ms` : '--'}
                </p>
              </div>
              <p className="text-zinc-600 text-[10px] mb-2">Approx. last speech-level frame → First response packet; excludes device playback delay</p>
              <div className="flex justify-between items-center mb-1">
                <p className="text-zinc-500">Network RTT</p>
                <p className={`font-mono ${getPingColor()}`}>
                  {ping > 0 ? `${ping}ms` : '--'}
                </p>
              </div>
              <p className="text-zinc-600 text-[10px]">WebSocket Ping</p>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex justify-between mb-2">
                <div className="flex flex-col">
                  <label className="text-zinc-400">
                    Input Buffer Size <span className="text-zinc-600 text-xs">(Default: {AUDIO_CONFIG.TRANSLATE_INPUT_BUFFER_SIZE} = {AUDIO_CONFIG.TRANSLATE_INPUT_CHUNK_MS}ms)</span>
                  </label>
                  <span className="text-zinc-500 text-xs">Samples per audio chunk at 48kHz. Lower = less latency, higher = more stable</span>
                </div>
                <span className="text-white font-bold font-mono">{config.inputBufferSize} <span className="text-zinc-500 text-xs">({(config.inputBufferSize / 48).toFixed(1)}ms)</span></span>
              </div>
              <div className="flex gap-1.5 mt-2">
                {[
                  { value: 768, label: '768', sublabel: '16ms', top: false },
                  { value: 960, label: '960', sublabel: '20ms', top: true },
                  { value: 1152, label: '1152', sublabel: '24ms', top: false },
                  { value: 1920, label: '1920', sublabel: '40ms', top: false },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    data-testid={`button-buffer-size-${opt.value}`}
                    onClick={() => setConfig(prev => ({ ...prev, inputBufferSize: opt.value }))}
                    className={`flex-1 py-2 px-1 rounded text-xs font-bold transition-all flex flex-col items-center relative ${
                      config.inputBufferSize === opt.value
                        ? 'bg-blue-600 text-white'
                        : 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600'
                    }`}
                  >
                    {opt.top && (
                      <span className="absolute -top-1 -right-1 bg-blue-500 text-white text-[8px] px-1 rounded-sm">TOP</span>
                    )}
                    <span>{opt.label}</span>
                    <span className="text-[10px] opacity-70">{opt.sublabel}</span>
                  </button>
                ))}
              </div>
              <p className="text-zinc-600 text-[10px] mt-2">
                On mobile networks, values other than 20ms and 40ms may introduce additional latency.
              </p>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex justify-between mb-2">
                <div className="flex flex-col">
                  <label className="text-zinc-400">
                    Playback Pre-Buffer <span className="text-zinc-600 text-xs">(Default: {AUDIO_CONFIG.DEFAULT_PLAYER_PREBUFFER_MS}ms = Off)</span>
                  </label>
                  <span className="text-zinc-500 text-xs">Initial audio buffer before playback starts. 0ms = lowest latency; higher smooths choppy Wi-Fi/mobile audio</span>
                </div>
                <span className="text-white font-bold font-mono">{config.playerPrebufferMs}ms</span>
              </div>
              <div className="flex gap-1.5 mt-2">
                {[
                  { value: 0, label: '0ms', sublabel: 'Off', top: true },
                  { value: 60, label: '60ms', sublabel: 'Low', top: false },
                  { value: 100, label: '100ms', sublabel: 'Med', top: false },
                  { value: 140, label: '140ms', sublabel: 'High', top: false },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    data-testid={`button-prebuffer-${opt.value}`}
                    onClick={() => setConfig(prev => ({ ...prev, playerPrebufferMs: opt.value }))}
                    className={`flex-1 py-2 px-1 rounded text-xs font-bold transition-all flex flex-col items-center relative ${
                      config.playerPrebufferMs === opt.value
                        ? 'bg-blue-600 text-white'
                        : 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600'
                    }`}
                  >
                    {opt.top && (
                      <span className="absolute -top-1 -right-1 bg-blue-500 text-white text-[8px] px-1 rounded-sm">TOP</span>
                    )}
                    <span>{opt.label}</span>
                    <span className="text-[10px] opacity-70">{opt.sublabel}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex justify-between mb-2">
                <div className="flex flex-col">
                  <label className="text-zinc-400">Output Gain (Speaker)</label>
                  <span className="text-zinc-600 text-xs">Default: 125%</span>
                </div>
                <span className="text-white font-bold">{Math.round((config.outputGain / 2) * 100)}%</span>
              </div>
              <input
                type="range" min="0.5" max="3.0" step="0.1"
                value={config.outputGain}
                onChange={(e) => updateOutputGain(e.target.value)}
                className="w-full accent-green-500 h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer"
                data-testid="slider-output-gain"
              />
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex justify-between mb-2">
                <label className="text-zinc-400">Soft Clipping <span className="text-zinc-600 text-xs">(Default: 1.5)</span></label>
                <span className="text-white font-bold">{config.softClipDrive.toFixed(1)}</span>
              </div>
              <input
                type="range" min="1.0" max="3.0" step="0.1"
                value={config.softClipDrive}
                onChange={(e) => updateSoftClipDrive(e.target.value)}
                className="w-full accent-blue-500 h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer"
                data-testid="slider-soft-clip-drive"
              />
              <p className="text-zinc-600 text-[10px] mt-1">Saturation curve to avoid digital clipping (1.0 = linear, 3.0 = strong)</p>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex justify-between items-center mb-2">
                <label className="text-zinc-400">Model</label>
                {config.modelName !== GEMINI_DEFAULTS.MODEL && (
                  <button
                    type="button"
                    data-testid="button-model-reset"
                    onClick={() => setConfig(prev => ({
                      ...prev,
                      modelName: GEMINI_DEFAULTS.MODEL,
                      inputBufferSize: AUDIO_CONFIG.TRANSLATE_INPUT_BUFFER_SIZE,
                    }))}
                    className="text-xs text-blue-400 hover:text-blue-300"
                  >
                    Reset to Default
                  </button>
                )}
              </div>
              <input
                data-testid="input-model-name"
                type="text"
                value={config.modelName}
                onChange={(e) => setConfig(prev => ({ ...prev, modelName: e.target.value }))}
                placeholder={GEMINI_DEFAULTS.MODEL}
                className="w-full bg-black text-white p-3 rounded border border-zinc-700 focus:border-green-500 focus:outline-none font-mono text-xs"
              />
              <p className="text-zinc-600 text-xs mt-2">
                Gemini 4 Live Translate model ID (v1beta). Default: {GEMINI_DEFAULTS.MODEL}
              </p>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex flex-col text-left">
                  <div className="flex items-center gap-2">
                    <label className="text-zinc-300 font-semibold">System Instruction</label>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded border font-sans ${
                        config.systemInstructionEnabled
                          ? 'bg-green-900/40 text-green-300 border-green-700/60'
                          : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                      }`}
                    >
                      {config.systemInstructionEnabled ? 'On — sent to API' : 'Off — not sent'}
                    </span>
                  </div>
                  <span className="text-zinc-500 text-[11px] font-sans">
                    Optional glossary/prompt override (Default: Off — Gemini 4 translates natively)
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="toggle-system-instruction"
                  aria-pressed={config.systemInstructionEnabled}
                  onClick={() =>
                    setConfig(prev => ({
                      ...prev,
                      systemInstructionEnabled: !prev.systemInstructionEnabled,
                    }))
                  }
                  className={`w-12 h-7 rounded-full transition-colors relative flex-shrink-0 ${
                    config.systemInstructionEnabled ? 'bg-green-500' : 'bg-zinc-600'
                  }`}
                >
                  <div
                    className={`absolute top-0.5 w-6 h-6 bg-white rounded-full transition-transform ${
                      config.systemInstructionEnabled ? 'left-5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              <div className="flex justify-end gap-3 mb-1.5">
                {customPrompt !== LEGACY_LIVE_AGENT_PROMPT_TEMPLATE && (
                  <button
                    type="button"
                    data-testid="button-restore-legacy-prompt"
                    onClick={() => setCustomPrompt(LEGACY_LIVE_AGENT_PROMPT_TEMPLATE)}
                    className="text-xs text-blue-400 hover:text-blue-300"
                  >
                    Restore Classic Text
                  </button>
                )}
                {customPrompt && (
                  <button
                    type="button"
                    data-testid="button-clear-prompt"
                    onClick={() => setCustomPrompt('')}
                    className="text-xs text-zinc-500 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
              <textarea
                data-testid="textarea-system-prompt"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                maxLength={800}
                className={`w-full h-28 bg-black text-xs text-zinc-300 p-3 rounded border border-zinc-700 focus:border-green-500 focus:outline-none font-mono leading-relaxed transition-opacity ${
                  config.systemInstructionEnabled ? 'opacity-100' : 'opacity-55'
                }`}
                placeholder="Optional glossary or terminology rules (e.g. Translate 'train station' as 'Hauptbahnhof'. Keep product names untranslated.)"
              />
              <p className="text-zinc-500 text-[10px] mt-2 font-sans">
                Your text stays saved when turned Off. Works for glossary &amp; terminology on Gemini 4 Live Translate (style/persona prompts are ignored). Placeholders:{' '}
                <code className="text-zinc-400 font-mono">{'{source}'}</code>,{' '}
                <code className="text-zinc-400 font-mono">{'{target}'}</code>
              </p>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2 flex items-center justify-between">
              <div className="flex flex-col text-left">
                <span className="text-white text-lg">Hardware Echo Cancellation</span>
                <span className="text-zinc-500 text-xs">Browser/device AEC to suppress speaker echo (Default: On)</span>
              </div>
              <button
                data-testid="toggle-echo-cancellation"
                aria-pressed={config.echoCancellation}
                onClick={() => setConfig(prev => ({ ...prev, echoCancellation: !prev.echoCancellation }))}
                className={`w-14 h-8 rounded-full transition-colors relative flex-shrink-0 ${
                  config.echoCancellation ? 'bg-green-500' : 'bg-zinc-600'
                }`}
              >
                <div
                  className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform ${
                    config.echoCancellation ? 'left-7' : 'left-1'
                  }`}
                />
              </button>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2 flex items-center justify-between">
              <div className="flex flex-col text-left">
                <span className="text-white text-lg">Auto Gain Control</span>
                <span className="text-zinc-500 text-xs">Automatic microphone level adjustment (Default: Off)</span>
              </div>
              <button
                data-testid="toggle-auto-gain"
                onClick={() => setConfig(prev => ({ ...prev, autoGainControl: !prev.autoGainControl }))}
                className={`w-14 h-8 rounded-full transition-colors relative flex-shrink-0 ${
                  config.autoGainControl ? 'bg-green-500' : 'bg-zinc-600'
                }`}
              >
                <div
                  className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform ${
                    config.autoGainControl ? 'left-7' : 'left-1'
                  }`}
                />
              </button>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2 flex items-center justify-between">
              <div className="flex flex-col text-left">
                <span className="text-white text-lg">Noise Suppression</span>
                <span className="text-zinc-500 text-xs">Browser noise reduction (Default: Off)</span>
              </div>
              <button
                data-testid="toggle-noise-suppression"
                onClick={() => setConfig(prev => ({ ...prev, noiseSuppression: !prev.noiseSuppression }))}
                className={`w-14 h-8 rounded-full transition-colors relative flex-shrink-0 ${
                  config.noiseSuppression ? 'bg-green-500' : 'bg-zinc-600'
                }`}
              >
                <div
                  className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform ${
                    config.noiseSuppression ? 'left-7' : 'left-1'
                  }`}
                />
              </button>
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex items-center justify-between mb-3">
                <div className="flex flex-col">
                  <span className="text-white text-lg">Logging</span>
                  <span className="text-zinc-500 text-xs">Collect logs for debugging (Default: Off)</span>
                </div>
                <button
                  data-testid="toggle-debug-info"
                  onClick={() => setConfig(prev => ({ ...prev, showDebugInfo: !prev.showDebugInfo }))}
                  className={`w-14 h-8 rounded-full transition-colors relative flex-shrink-0 ${
                    config.showDebugInfo ? 'bg-blue-500' : 'bg-zinc-600'
                  }`}
                >
                  <div
                    className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform ${
                      config.showDebugInfo ? 'left-7' : 'left-1'
                    }`}
                  />
                </button>
              </div>
              {config.showDebugInfo && (
                <div className="flex gap-2">
                  <button
                    data-testid="button-copy-logs"
                    onClick={() => {
                      const current = logger.exportLogs(400_000);
                      const prev = logger.getPreviousSessionLog();
                      const combined = prev
                        ? `${current}\n\n${'─'.repeat(60)}\nPREVIOUS SESSION\n${'─'.repeat(60)}\n${prev}`
                        : current;
                      navigator.clipboard.writeText(combined).then(() => {
                        setCopyStatus('ok');
                        setTimeout(() => setCopyStatus('idle'), 2500);
                      }).catch(() => {
                        setCopyStatus('fail');
                        setTimeout(() => setCopyStatus('idle'), 2500);
                      });
                    }}
                    className={`flex-1 px-3 py-2 text-xs font-bold rounded border transition-colors ${
                      copyStatus === 'ok'
                        ? 'bg-green-600/20 text-green-400 border-green-600/50'
                        : copyStatus === 'fail'
                        ? 'bg-red-600/20 text-red-400 border-red-600/50'
                        : 'bg-blue-600/20 text-blue-400 border-blue-600/50 hover:bg-blue-600/40'
                    }`}
                  >
                    {copyStatus === 'ok'
                      ? '✓ Copied'
                      : copyStatus === 'fail'
                      ? '✗ Error'
                      : logger.hasPreviousSessionLog()
                      ? 'Copy Logs (+ last session)'
                      : 'Copy Logs'}
                  </button>
                  <button
                    data-testid="button-clear-logs"
                    onClick={() => logger.clearBuffer()}
                    className="px-3 py-2 bg-zinc-700 text-zinc-300 text-xs font-bold rounded border border-zinc-600 hover:bg-zinc-600 transition-colors"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="bg-zinc-900 p-4 rounded-lg border border-zinc-800 col-span-2">
              <div className="flex items-center justify-between mb-3">
                <div className="flex flex-col">
                  <span className="text-white text-lg">Audio Test Mode</span>
                  <span className="text-zinc-500 text-xs leading-snug">Record 5s and play back what Gemini would hear</span>
                </div>
                <button
                  data-testid="toggle-audio-test-mode"
                  onClick={() => setConfig(prev => ({ ...prev, audioTestMode: !prev.audioTestMode }))}
                  className={`w-14 h-8 rounded-full transition-colors relative flex-shrink-0 ${
                    config.audioTestMode ? 'bg-orange-500' : 'bg-zinc-600'
                  }`}
                >
                  <div
                    className={`absolute top-1 w-6 h-6 bg-white rounded-full transition-transform ${
                      config.audioTestMode ? 'left-7' : 'left-1'
                    }`}
                  />
                </button>
              </div>
              {config.audioTestMode && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-zinc-400">Status:</span>
                    <span className={`font-mono ${audioTestReady ? 'text-green-400' : isConnected ? 'text-yellow-400' : 'text-zinc-500'}`}>
                      {isPlayingTestAudio ? 'Playing...' : audioTestReady ? 'Ready (5s recorded)' : isConnected ? 'Recording...' : 'Not started'}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      data-testid="button-play-test-audio"
                      onClick={() => {
                        if (!isConnected && !audioTestReady) {
                          toast({
                            title: "Session not started",
                            description: "Please start the session before recording audio.",
                            variant: "destructive"
                          });
                          return;
                        }
                        playTestAudio?.();
                      }}
                      disabled={isPlayingTestAudio || (isConnected && !audioTestReady)}
                      className={`flex-1 px-3 py-2 text-xs font-bold rounded border transition-colors ${
                        isPlayingTestAudio || (isConnected && !audioTestReady)
                          ? 'bg-zinc-700 text-zinc-500 border-zinc-600 cursor-not-allowed'
                          : audioTestReady
                            ? 'bg-green-600/20 text-green-400 border-green-600/50 hover:bg-green-600/40'
                            : 'bg-blue-600/20 text-blue-400 border-blue-600/50 hover:bg-blue-600/40'
                      }`}
                    >
                      {isPlayingTestAudio ? 'Playing...' : audioTestReady ? 'Play Recording' : isConnected ? 'Recording...' : 'Start Recording'}
                    </button>
                    <button
                      data-testid="button-clear-test-audio"
                      onClick={clearTestBuffer}
                      disabled={isPlayingTestAudio}
                      className="px-3 py-2 bg-zinc-700 text-zinc-300 text-xs font-bold rounded border border-zinc-600 hover:bg-zinc-600 transition-colors disabled:opacity-50"
                    >
                      Clear
                    </button>
                  </div>
                  <p className="text-orange-400/80 text-[10px] italic border-t border-zinc-800/50 pt-2">
                    Audio will NOT be sent to Gemini while test mode is active. Mic auto-mutes during playback.
                  </p>
                </div>
              )}
            </div>

            <div className="bg-zinc-900/50 p-4 rounded-lg border border-zinc-800 col-span-2 text-center">
              <button
                data-testid="button-reset-advanced"
                onClick={resetAdvancedSettings}
                disabled={isResetting}
                className={`mt-1 px-4 py-2 text-xs font-bold rounded border transition-colors mb-2 flex items-center gap-2 mx-auto ${
                  isResetting
                    ? 'bg-red-600/10 text-red-600/50 border-red-600/20 cursor-not-allowed'
                    : 'bg-red-600/20 text-red-400 border-red-600/50 hover:bg-red-600/40'
                }`}
              >
                {isResetting && (
                  <div className="w-3 h-3 border-2 border-red-400/50 border-t-transparent rounded-full animate-spin" />
                )}
                {isResetting ? 'Resetting…' : 'Reset Settings & Cache'}
              </button>
              <p className="text-zinc-600 text-[10px] mt-1">
                Resets model, voice, translation mode, glossary context, and audio settings.
              </p>
            </div>
          </>
        )}
      </div>

      <button
        data-testid="button-close-settings"
        onClick={handleClose}
        disabled={!hasApiKey}
        className={`mt-2 mb-6 px-8 py-3 font-bold rounded-full transition-all shrink-0 ${
          hasApiKey
            ? 'bg-white text-black hover:bg-zinc-200 active:scale-95'
            : 'bg-zinc-700 text-zinc-500 cursor-not-allowed'
        }`}
      >
        {hasApiKey ? 'SAVE' : 'Enter API Key to continue'}
      </button>

      <div className="text-center mb-8 shrink-0">
        <div className="flex items-center justify-center gap-4 mb-3">
          <button
            onClick={() => setShowImpressum(true)}
            className="text-zinc-500 hover:text-blue-400 text-xs transition-colors"
            data-testid="link-impressum"
          >
            Legal Notice
          </button>
          <span className="text-zinc-700">|</span>
          <button
            onClick={() => setShowDatenschutz(true)}
            className="text-zinc-500 hover:text-blue-400 text-xs transition-colors"
            data-testid="link-datenschutz"
          >
            Privacy Policy
          </button>
        </div>
        <p className="text-zinc-300 font-mono text-xs" data-testid="text-app-version">Native Translator v{appVersion}</p>
        <p className="text-zinc-600 text-[10px] mt-1 uppercase tracking-widest">© 2026 Ilyas Demir</p>
      </div>

      {helpModalOpen && helpContent[helpModalOpen] && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-zinc-900 border border-zinc-700 rounded-lg max-w-sm w-full p-5 relative shadow-xl">
            <button
              data-testid="button-close-help-modal"
              onClick={() => setHelpModalOpen(null)}
              className="absolute top-3 right-3 text-zinc-500 hover:text-white transition-colors"
              aria-label="Close help"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 mb-3">
              <HelpCircle className="w-5 h-5 text-blue-400" />
              <h3 className="text-white font-bold text-lg">{helpContent[helpModalOpen].title}</h3>
            </div>
            <p className="text-zinc-300 text-sm leading-relaxed">
              {helpContent[helpModalOpen].description}
            </p>
            <button
              data-testid="button-ok-help-modal"
              onClick={() => setHelpModalOpen(null)}
              className="mt-4 w-full py-2 bg-blue-600 text-white text-sm font-bold rounded hover:bg-blue-500 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
    </>
  );
};

export default SettingsOverlay;
