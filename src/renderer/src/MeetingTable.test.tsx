/**
 * 会議一覧がタグ、タグ編集の入口、空状態を描画することを検証する。
 * 対応する要求: REQ-TAG-001
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { meetingSummary } from '../../../tests/helpers/meeting-fixture';
import type { MeetingSummary } from '../../shared/types';
import { I18nProvider } from './i18n';
import { MeetingTable } from './MeetingTable';

const meeting = meetingSummary({
  id: '00000000-0000-4000-8000-0000000000d1',
  title: '週次定例',
  tags: ['Weekly', 'release', 'Design', 'urgent'],
});

type RenderOptions = {
  meetings?: MeetingSummary[];
  hasMeetings?: boolean;
  initialTagEditorId?: string | null;
};

function render({
  meetings = [meeting],
  hasMeetings = true,
  initialTagEditorId = null,
}: RenderOptions = {}): string {
  return renderToStaticMarkup(
    createElement(I18nProvider, {
      initialLocale: 'ja',
      children: createElement(MeetingTable, {
        meetings,
        hasMeetings,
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
        tagEditingDisabled: false,
        initialTagEditorId,
        onDeleteMeeting: () => undefined,
      }),
    }),
  );
}

describe('req_tag_001_meeting_table_tags', () => {
  it('renders the visible tags and the closed tag edit action', () => {
    const html = render();

    expect(html).toContain('>Weekly</span>');
    expect(html).toContain('>release</span>');
    expect(html).toContain('>Design</span>');
    expect(html).toContain('>+1</span>');
    expect(html).not.toContain('>urgent</span>');
    expect(html).toContain('aria-label="タグを編集"');
    expect(html).toContain('aria-expanded="false"');
  });

  it('renders the open tag editor with the rowgroup and editor relationship', () => {
    const html = render({ initialTagEditorId: meeting.id });

    expect(html).toContain('role="rowgroup"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain(
      `aria-controls="meeting-tags-${meeting.id}"`,
    );
    expect(html).toContain(`id="meeting-tags-${meeting.id}"`);
    expect(html).toContain(
      `class="meeting-tag-editor-row" id="meeting-tags-${meeting.id}" role="row"`,
    );
    expect(html).toContain('role="cell"');
    expect(html).toContain('aria-label="タグ「Weekly」を削除"');
  });
});

describe('req_tag_001_meeting_table_empty_state', () => {
  it('shows the first-meeting message when no meeting exists', () => {
    const html = render({ meetings: [], hasMeetings: false });

    expect(html).toContain('録音した会議はここに表示されます');
  });

  it('shows the filter message when meetings exist but all are filtered out', () => {
    const html = render({ meetings: [], hasMeetings: true });

    expect(html).toContain('条件に一致する会議はありません');
    expect(html).toContain('タグや年月の絞り込みを解除してください。');
  });
});
