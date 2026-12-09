/**
 * タグのチップ表示と編集 UI が保存済みのタグと候補を描画することを検証する。
 * 対応する要求: REQ-TAG-001
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from './i18n';
import { MeetingTagChips, MeetingTagEditor } from './MeetingTagEditor';

function render(value: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(
    createElement(I18nProvider, { initialLocale: 'ja', children: value }),
  );
}

describe('req_tag_001_meeting_tag_chips', () => {
  it('renders the visible tags and the hidden count', () => {
    const html = render(
      createElement(MeetingTagChips, {
        tags: ['Weekly', 'release', 'Design', 'urgent'],
        limit: 3,
      }),
    );

    expect(html).toContain('>Weekly</span>');
    expect(html).toContain('>release</span>');
    expect(html).toContain('>Design</span>');
    expect(html).toContain('>+1</span>');
    expect(html).not.toContain('>urgent</span>');
  });

  it('renders the empty label only when it is provided', () => {
    expect(
      render(createElement(MeetingTagChips, { tags: [], emptyLabel: 'タグなし' })),
    ).toContain('>タグなし</span>');
    expect(render(createElement(MeetingTagChips, { tags: [] }))).toBe('');
  });
});

describe('req_tag_001_meeting_tag_editor', () => {
  it('renders the draft tags and the existing suggestions', () => {
    const html = render(
      createElement(MeetingTagEditor, {
        initialTags: ['Weekly', 'release'],
        suggestions: [
          { key: 'weekly', label: 'Weekly', count: 2 },
          { key: 'design', label: 'Design', count: 1 },
          { key: 'release', label: 'release', count: 1 },
          { key: 'urgent', label: 'urgent', count: 1 },
        ],
        onSave: async () => undefined,
        onClose: () => undefined,
      }),
    );

    expect(html).toContain('>Weekly<');
    expect(html).toContain('>release<');
    expect(html).toContain('value="Design"');
    expect(html).toContain('value="urgent"');
    expect(html).toContain('Design (1)');
    expect(html).toContain('aria-label="タグ「Weekly」を削除"');
    expect(html).not.toContain('value="Weekly"');
    expect(html).toContain('タグを入力');
    expect(html).toContain('>閉じる</button>');
    expect(html).not.toContain('>保存</button>');
  });
});
