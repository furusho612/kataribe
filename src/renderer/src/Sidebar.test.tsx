/**
 * サイドバーがタグと会議数を表示し、選択状態を反映することを検証する。
 * 対応する要求: REQ-TAG-001
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MeetingSummary } from '../../shared/types';
import { I18nProvider } from './i18n';
import { Sidebar } from './Sidebar';

function meeting(
  id: string,
  tags: string[],
  overrides: Partial<MeetingSummary> = {},
): MeetingSummary {
  return {
    id,
    title: id,
    meetingDir: `/tmp/${id}`,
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
    tags,
    enhancedModels: [],
    hasRawTranscript: false,
    transcriptModels: [],
    enhancementState: null,
    ...overrides,
  };
}

function render(
  meetings: MeetingSummary[],
  selectedTags: string[],
): string {
  return renderToStaticMarkup(
    createElement(I18nProvider, {
      initialLocale: 'ja',
      children: createElement(Sidebar, {
        meetings,
        view: 'meetings',
        filter: 'all',
        selectedTags,
        todoCount: 0,
        onFilter: () => undefined,
        onToggleTag: () => undefined,
        onOpenTodos: () => undefined,
        onOpenRecording: () => undefined,
        onOpenSettings: () => undefined,
      }),
    }),
  );
}

describe('req_tag_001_sidebar_tags', () => {
  const meetings = [
    meeting('a', ['Meeting', 'release']),
    meeting('b', ['meeting']),
    meeting('c', []),
    meeting('d', ['Meeting']),
  ];

  it('renders tags with meeting counts', () => {
    const html = render(meetings, []);

    expect(html).toContain(
      'class="side-tag-label">Meeting</span><span class="side-count">3</span>',
    );
    expect(html).toContain(
      'class="side-tag-label">release</span><span class="side-count">1</span>',
    );
    expect(html).toContain('aria-pressed="false"');
  });

  it('marks the selected tags as active', () => {
    const html = render(meetings, ['meeting']);

    expect(html).toContain('class="side side-tag is-active"');
    expect(html).toContain('aria-pressed="true"');
  });

  it('does not render the tag section when no meeting has tags', () => {
    const html = render([meeting('d', [])], []);

    expect(html).not.toContain('side-tag');
  });
});
