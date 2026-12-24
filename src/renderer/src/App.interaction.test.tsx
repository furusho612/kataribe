// @vitest-environment jsdom
/**
 * 会議一覧でタグを保存したとき、一覧の行に反映されることを検証する。
 * 対応する要求: REQ-TAG-001
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_APP_SETTINGS } from '../../shared/settings';
import type {
  ProcessingState,
  RecordingAppState,
} from '../../shared/types';
import { meetingSummary } from '../../../tests/helpers/meeting-fixture';
import App from './App';
import { I18nProvider } from './i18n';

const meeting = meetingSummary({
  id: '00000000-0000-4000-8000-0000000000d4',
  title: '週次定例',
  tags: ['Weekly'],
});

const processing: ProcessingState = {
  stage: null,
  meetingId: null,
  progress: null,
  etaSeconds: null,
  message: null,
  cancellable: false,
  error: null,
};

function recordingState(): RecordingAppState {
  return {
    status: 'idle',
    inputSource: 'both',
    session: null,
    startedAt: null,
    elapsedSeconds: 0,
    level: null,
    captureStats: null,
    chunkCount: 0,
    lastResult: null,
    lastMeetingDir: null,
    notice: null,
    clipping: null,
    clippingConfig: DEFAULT_APP_SETTINGS.clippingConfig,
    silence: null,
    silenceConfig: DEFAULT_APP_SETTINGS.silenceConfig,
    error: null,
  };
}

type TagCall = {
  meetingId: string;
  tags: string[];
};

type ApiOptions = {
  processing?: ProcessingState;
  recording?: RecordingAppState;
  tagSaveError?: Error;
};

function installApi({
  processing: processingState = processing,
  recording = recordingState(),
  tagSaveError,
}: ApiOptions = {}): TagCall[] {
  const calls: TagCall[] = [];
  const api = {
    getAppInfo: async () => ({
      version: '1.0.1',
      platform: 'darwin',
      saveRoot: '/tmp/kataribe',
    }),
    getSettings: async () => ({
      ...DEFAULT_APP_SETTINGS,
      saveRoot: '/tmp/kataribe',
      uiLanguage: 'ja' as const,
    }),
    listMeetings: async () => [meeting],
    listMeetingTodos: async () => [],
    listWhisperModels: async () => ({
      models: [{ installed: true }],
      modelsDir: '/tmp/models',
    }),
    getProcessingState: async () => processingState,
    getRecordingState: async () => recording,
    getMicrophoneStatus: async () => 'granted' as const,
    listRecoverableRecordings: async () => [],
    onProcessingState: () => () => undefined,
    onMeetingUpdated: () => () => undefined,
    onMeetingsChanged: () => () => undefined,
    onRecordingState: () => () => undefined,
    onRecordingCommand: () => () => undefined,
    onRecordingPower: () => () => undefined,
    onEnhancementStart: () => () => undefined,
    onEnhancementCancel: () => () => undefined,
    reportEnhancementReady: async () => undefined,
    setMeetingTags: async (meetingId: string, tags: string[]) => {
      if (tagSaveError !== undefined) {
        throw tagSaveError;
      }
      calls.push({ meetingId, tags });
      return { ...meeting, tags };
    },
    ready: () => undefined,
  };
  vi.stubGlobal('kataribe', api);
  return calls;
}

beforeEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      enumerateDevices: async () => [],
      getUserMedia: async () => {
        throw new Error('not used');
      },
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderApp() {
  render(
    <I18nProvider initialLocale="ja">
      <App initialUiLanguage="ja" />
    </I18nProvider>,
  );
}

describe('req_tag_001_app_meeting_tag_reflection', () => {
  it('updates the meeting row after saving tags', async () => {
    const calls = installApi();
    renderApp();

    await screen.findByTestId(`meeting-${meeting.id}`);
    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      meetingId: meeting.id,
      tags: ['Weekly', 'release'],
    });
    await waitFor(() => {
      const row = screen.getByTestId(`meeting-${meeting.id}`);
      expect(within(row).getByText('release')).toBeTruthy();
    });
  });

  it('shows a toast when a background tag save fails', async () => {
    installApi({ tagSaveError: new Error('disk full') });
    renderApp();

    await screen.findByTestId(`meeting-${meeting.id}`);
    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByLabelText('タグを編集'));

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain(
        'タグを保存できませんでした',
      ),
    );
  });

  it('saves tags while a meeting is processed', async () => {
    const calls = installApi({
      processing: {
        ...processing,
        stage: 'transcribing',
        meetingId: meeting.id,
      },
    });
    renderApp();

    await screen.findByTestId(`meeting-${meeting.id}`);
    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      meetingId: meeting.id,
      tags: ['Weekly', 'release'],
    });
  });

  it('saves tags while a meeting is recorded', async () => {
    const calls = installApi({
      recording: { ...recordingState(), status: 'recording' },
    });
    renderApp();

    await screen.findByTestId(`meeting-${meeting.id}`);
    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      meetingId: meeting.id,
      tags: ['Weekly', 'release'],
    });
  });
});
