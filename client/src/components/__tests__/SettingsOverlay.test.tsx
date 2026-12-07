/**
 * Component integration tests for SettingsOverlay.tsx
 *
 * Uses @testing-library/react to render the component and verify:
 *  - Renders correctly when isVisible = true
 *  - API key input: autocomplete=off, type=password, spellCheck=false
 *  - API key format-warning behaviour (accepts both AIza... and AQ.... keys)
 *  - API key whitespace trimming
 *  - Close button invokes onClose with the correct didChange argument
 *  - Gemini 4 Live Translate controls (Two-Way / One-Way, Echo Target Language, Voice Replication)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsOverlay from '../SettingsOverlay';
import type { AudioConfig } from '../../hooks/useLiveSession';

vi.mock('../../utils/logger', () => ({
  logger: {
    ui: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('../LegalPages', () => ({
  ImpressumPage: () => null,
  DatenschutzPage: () => null,
}));

Object.defineProperty(HTMLMediaElement.prototype, 'play', { writable: true, value: vi.fn() });
Object.defineProperty(HTMLMediaElement.prototype, 'pause', { writable: true, value: vi.fn() });

const mockFetch = vi.fn().mockResolvedValue({
  text: () => Promise.resolve("const CACHE_NAME = 'native-translator-v6.3.0';"),
});
global.fetch = mockFetch as unknown as typeof fetch;

const DEFAULT_CONFIG: AudioConfig = {
  echoCancellation: true,
  noiseSuppression: false,
  autoGainControl: false,
  outputGain: 2.5,
  softClipDrive: 1.5,
  voiceName: 'replicate',
  showDebugInfo: false,
  userApiKey: '',
  modelName: 'gemini-4-live-translate',
  audioTestMode: false,
  inputBufferSize: 960,
  playerPrebufferMs: 0,
  translationMode: 'two-way',
  echoTargetLanguage: false,
  systemInstructionEnabled: false,
};

function buildProps(overrides: Partial<typeof DEFAULT_CONFIG> = {}) {
  const config: AudioConfig = { ...DEFAULT_CONFIG, ...overrides };
  return {
    isVisible: true,
    onClose: vi.fn(),
    latency: 0,
    processingTime: 0,
    config,
    setConfig: vi.fn(),
    sourceLangCode: 'en',
    setSourceLangCode: vi.fn(),
    targetLangCode: 'de',
    setTargetLangCode: vi.fn(),
    customPrompt: '',
    setCustomPrompt: vi.fn(),
  };
}

describe('SettingsOverlay rendering', () => {
  it('renders when isVisible=true', () => {
    render(<SettingsOverlay {...buildProps()} />);
    expect(screen.getByTestId('settings-overlay')).toBeInTheDocument();
  });

  it('does NOT render panel content when isVisible=false', () => {
    render(<SettingsOverlay {...buildProps()} isVisible={false} />);
    expect(screen.queryByTestId('settings-overlay')).not.toBeInTheDocument();
  });
});

describe('API key input', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('has autocomplete="off", type="password", and spellCheck disabled', () => {
    render(<SettingsOverlay {...buildProps()} />);
    const input = screen.getByTestId('input-api-key') as HTMLInputElement;
    expect(input.autocomplete).toBe('off');
    expect(input.type).toBe('password');
    expect(input.getAttribute('spellcheck')).toBe('false');
  });

  it('shows the stored API key value', () => {
    const props = buildProps();
    props.config.userApiKey = 'AIzaTestExistingKey';
    render(<SettingsOverlay {...props} />);
    const input = screen.getByTestId('input-api-key') as HTMLInputElement;
    expect(input.value).toBe('AIzaTestExistingKey');
  });

  it('shows format warning for key that does not match AIza or AQ. format', () => {
    const badKey = 'badkey123456789012345678901234567890';
    render(<SettingsOverlay {...buildProps({ userApiKey: badKey })} />);
    expect(screen.getByTestId('warning-api-key-format')).toBeInTheDocument();
  });

  it('hides format warning when key is empty', () => {
    render(<SettingsOverlay {...buildProps({ userApiKey: '' })} />);
    expect(screen.queryByTestId('warning-api-key-format')).not.toBeInTheDocument();
  });

  it('hides format warning for a valid AIza key', () => {
    const goodKey = 'AIzaSyTestKeyABCDEFGHIJKLMNOPQRSTUVWXYZ'; // AIza + 35 = 39 chars
    render(<SettingsOverlay {...buildProps({ userApiKey: goodKey })} />);
    expect(screen.queryByTestId('warning-api-key-format')).not.toBeInTheDocument();
  });

  it('hides format warning for a valid AQ. key', () => {
    const aqKey = 'AQ.Ab8RN6L_testKey_1234567890abcdefghijklmnopqrstuvwxyz';
    render(<SettingsOverlay {...buildProps({ userApiKey: aqKey })} />);
    expect(screen.queryByTestId('warning-api-key-format')).not.toBeInTheDocument();
  });

  it('strips leading/trailing whitespace from the API key on change', async () => {
    const setConfig = vi.fn();
    render(<SettingsOverlay {...buildProps()} setConfig={setConfig} />);
    const input = screen.getByTestId('input-api-key');

    fireEvent.change(input, { target: { value: '  AIzaKeyWithSpaces  ' } });

    await waitFor(() => {
      expect(setConfig).toHaveBeenCalled();
      const updater = setConfig.mock.calls[setConfig.mock.calls.length - 1][0];
      if (typeof updater === 'function') {
        const next = updater(DEFAULT_CONFIG);
        expect(next.userApiKey).toBe('AIzaKeyWithSpaces');
      }
    });
  });
});

describe('close button', () => {
  const propsWithKey = () => buildProps({ userApiKey: 'AIzaTestKey1234567890123456789012345' });

  it('is enabled when an API key is set and disabled when empty', () => {
    const { rerender } = render(<SettingsOverlay {...propsWithKey()} />);
    expect((screen.getByTestId('button-close-settings') as HTMLButtonElement).disabled).toBe(false);
    rerender(<SettingsOverlay {...buildProps({ userApiKey: '' })} />);
    expect((screen.getByTestId('button-close-settings') as HTMLButtonElement).disabled).toBe(true);
  });

  it('calls onClose with false when nothing was changed', async () => {
    const onClose = vi.fn();
    render(<SettingsOverlay {...propsWithKey()} onClose={onClose} />);
    await userEvent.click(screen.getByTestId('button-close-settings'));
    expect(onClose).toHaveBeenCalledWith(false);
  });
});

describe('output gain', () => {
  it('renders the output gain slider after opening advanced settings', async () => {
    render(<SettingsOverlay {...buildProps()} />);
    await userEvent.click(screen.getByTestId('toggle-advanced-settings'));
    await waitFor(() => {
      expect(screen.getByTestId('slider-output-gain')).toBeInTheDocument();
    });
  });
});

describe('Gemini 4 Live Translate controls', () => {
  it('renders Two-Way / One-Way mode selector and Instant Voice Replication', () => {
    render(<SettingsOverlay {...buildProps()} />);
    expect(screen.getByTestId('button-mode-two-way')).toBeInTheDocument();
    expect(screen.getByTestId('button-mode-one-way')).toBeInTheDocument();
    expect(screen.getByTestId('button-voice-replicate')).toBeInTheDocument();
    expect(screen.queryByTestId('toggle-echo-target-language')).not.toBeInTheDocument();
  });

  it('shows Echo Target Language toggle in One-Way mode', () => {
    render(<SettingsOverlay {...buildProps({ translationMode: 'one-way' })} />);
    expect(screen.getByTestId('toggle-echo-target-language')).toBeInTheDocument();
  });

  it('renders Funny Mode visibly greyed-out and disabled on Gemini 4', () => {
    render(<SettingsOverlay {...buildProps()} />);
    const funnySelect = screen.getByTestId('select-funny-mode') as HTMLSelectElement;
    expect(funnySelect.disabled).toBe(true);
    expect(funnySelect.value).toBe('off');
  });

  it('renders System Instruction with an On/Off toggle (Off by default) while keeping the text editable', async () => {
    const setConfig = vi.fn();
    render(<SettingsOverlay {...buildProps()} setConfig={setConfig} />);
    await userEvent.click(screen.getByTestId('toggle-advanced-settings'));
    const toggle = screen.getByTestId('toggle-system-instruction');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    const textarea = screen.getByTestId('textarea-system-prompt') as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(false);
    await userEvent.click(toggle);
    expect(setConfig).toHaveBeenCalled();
    const updater = setConfig.mock.calls[setConfig.mock.calls.length - 1][0];
    const next = updater(DEFAULT_CONFIG);
    expect(next.systemInstructionEnabled).toBe(true);
  });

  it('resets custom model IDs back to gemini-4-live-translate via Reset to Default', async () => {
    const setConfig = vi.fn();
    render(<SettingsOverlay {...buildProps({ modelName: 'gemini-4-live-translate-exp', inputBufferSize: 1920 })} setConfig={setConfig} />);
    await userEvent.click(screen.getByTestId('toggle-advanced-settings'));
    await userEvent.click(screen.getByTestId('button-model-reset'));
    expect(setConfig).toHaveBeenCalled();
    const updater = setConfig.mock.calls[setConfig.mock.calls.length - 1][0];
    const next = updater({ ...DEFAULT_CONFIG, modelName: 'gemini-4-live-translate-exp', inputBufferSize: 1920 });
    expect(next.modelName).toBe('gemini-4-live-translate');
    expect(next.inputBufferSize).toBe(960);
  });

  it('exposes Playback Pre-Buffer options and Hardware Echo Cancellation toggle in Advanced Settings', async () => {
    const setConfig = vi.fn();
    render(<SettingsOverlay {...buildProps()} setConfig={setConfig} />);
    await userEvent.click(screen.getByTestId('toggle-advanced-settings'));
    expect(screen.getByTestId('button-buffer-size-768')).toBeInTheDocument();
    expect(screen.getByTestId('button-buffer-size-960')).toBeInTheDocument();
    expect(screen.getByTestId('button-buffer-size-1152')).toBeInTheDocument();
    expect(screen.getByTestId('button-buffer-size-1920')).toBeInTheDocument();
    expect(screen.getByTestId('button-prebuffer-0')).toBeInTheDocument();
    expect(screen.getByTestId('button-prebuffer-100')).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('button-prebuffer-100'));
    const prebufferUpdater = setConfig.mock.calls[setConfig.mock.calls.length - 1][0];
    expect(prebufferUpdater(DEFAULT_CONFIG).playerPrebufferMs).toBe(100);

    const aecToggle = screen.getByTestId('toggle-echo-cancellation');
    expect(aecToggle.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(aecToggle);
    const aecUpdater = setConfig.mock.calls[setConfig.mock.calls.length - 1][0];
    expect(aecUpdater(DEFAULT_CONFIG).echoCancellation).toBe(false);
  });
});
