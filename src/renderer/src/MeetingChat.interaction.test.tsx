// @vitest-environment jsdom
/**
 * 会議チャットの送信中に busy が通知され、完了後に解除されることを検証する。
 * 対応する要求: REQ-CHAT-001、REQ-TAG-001
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ChatHistory,
  ChatMessage,
  ChatSendResult,
  LlmProfilesState,
} from '../../shared/types';
import { I18nProvider } from './i18n';
import { MeetingChat } from './MeetingChat';

const profiles: LlmProfilesState = {
  profiles: [
    {
      id: 'p1',
      provider: 'custom',
      baseUrl: 'https://example.test/v1',
      endpoint: 'https://example.test/v1/chat/completions',
      model: 'test-model',
      providerLabel: 'Custom',
      kind: 'openai',
      apiKeyConfigured: true,
      apiKeyStored: true,
      storedHost: 'example.test',
      keychainAvailable: true,
      keychainError: null,
      host: 'example.test',
      hostMatchesKey: true,
      isDefault: true,
    },
  ],
  defaultProfileId: 'p1',
};

const history: ChatHistory = {
  meetingId: 'meeting-1',
  messages: [],
  context: {
    summaryChars: 100,
    transcriptChars: 200,
    usedTranscriptChars: 200,
    estimatedTokens: 300,
    transcriptState: 'ready',
    transcriptSource: 'cleaned',
    excerpted: false,
    summaryUpdatedAt: null,
    transcriptUpdatedAt: null,
    cleanedGeneratedAt: null,
  },
  lastProfileId: 'p1',
  contextChanged: false,
  warning: null,
};

function message(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: `${role}-1`,
    role,
    content,
    createdAt: '2026-12-09T00:00:00.000Z',
    profileId: 'p1',
    model: 'test-model',
    webSearch: false,
    sources: [],
    searchError: null,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('req_tag_001_meeting_chat_busy_notification', () => {
  it('notifies busy while sending and notifies idle after the reply', async () => {
    const busyChanges: boolean[] = [];
    let resolveSend: (result: ChatSendResult) => void = () => undefined;
    const pending = new Promise<ChatSendResult>((resolve) => {
      resolveSend = resolve;
    });
    vi.stubGlobal('kataribe', {
      getChatHistory: async () => history,
      sendChatMessage: async () => pending,
    });

    render(
      <I18nProvider initialLocale="ja">
        <MeetingChat
          meetingId="meeting-1"
          hasSummary
          hasTranscript
          llmProfiles={profiles}
          defaultWebSearch={false}
          contextVersion="v1"
          onOpenSettings={() => undefined}
          onBusyChange={(busy) => busyChanges.push(busy)}
        />
      </I18nProvider>,
    );

    const input = await screen.findByLabelText('会議について質問を入力');
    fireEvent.change(input, { target: { value: '質問です' } });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '送信' })).toHaveProperty(
        'disabled',
        false,
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: '送信' }));

    await waitFor(() => expect(busyChanges).toContain(true));

    const userMessage = message('user', '質問です');
    const assistantMessage = message('assistant', '回答です');
    await act(async () => {
      resolveSend({
        history: { ...history, messages: [userMessage, assistantMessage] },
        userMessage,
        assistantMessage,
        searchError: null,
        usage: null,
      });
      await pending;
    });

    await waitFor(() => expect(busyChanges.at(-1)).toBe(false));
  });
});
