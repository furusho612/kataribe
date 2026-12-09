/**
 * 会議一覧がタグとタグ編集の入口を描画することを検証する。
 * 対応する要求: REQ-TAG-001
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MeetingSummary } from '../../shared/types';
import { I18nProvider } from './i18n';
import { MeetingTable } from './MeetingTable';

const meeting: MeetingSummary = {
  id: '00000000-0000-4000-8000-0000000000d1',
  title: '週次定例',
  meetingDir: '/tmp/weekly',
  startedAt: '2026-10-29T05:00:00.000Z',
  duration: 60,
  status: 'summarized',
  inputSource: 'both',
  sampleRate: 48_000,
  audioUrl: null,
  chunkCount: 0,
  hasTranscript: true,
  hasSummary: true,
  transcriptPartial: false,
  translationLanguages: [],
  summaryLanguage: 'ja',
  pinned: false,
  tags: ['Weekly', 'release', 'Design', 'urgent'],
  enhancedModels: [],
  hasRawTranscript: false,
  transcriptModels: [],
  enhancementState: null,
};

function render(value: MeetingSummary = meeting): string {
  return renderToStaticMarkup(
    createElement(I18nProvider, {
      initialLocale: 'ja',
      children: createElement(MeetingTable, {
        meetings: [value],
        hasMeetings: true,
        loading: false,
        selectedId: null,
        isRecording: false,
        recordingBusy: false,
        onSelect: () => undefined,
        onRefresh: () => undefined,
        onToggleRecording: () => undefined,
        onImportAudio: () => undefined,
        onSetPinned: () => undefined,
        onSetTags: async () => undefined,
        tagSuggestions: [
          { key: 'weekly', label: 'Weekly', count: 1 },
          { key: 'release', label: 'release', count: 1 },
          { key: 'design', label: 'Design', count: 1 },
          { key: 'urgent', label: 'urgent', count: 1 },
        ],
        onDeleteMeeting: () => undefined,
      }),
    }),
  );
}

describe('req_tag_001_meeting_table_tags', () => {
  it('renders the visible tags and the tag edit action', () => {
    const html = render();

    expect(html).toContain('>Weekly</span>');
    expect(html).toContain('>release</span>');
    expect(html).toContain('>Design</span>');
    expect(html).toContain('>+1</span>');
    expect(html).not.toContain('>urgent</span>');
    expect(html).toContain('aria-label="タグを編集"');
  });
});
