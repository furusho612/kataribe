/**
 * タグ編集の下書き操作、入力中のタグの取り込み、上限の境界を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import { MAX_TAGS_PER_MEETING, MAX_TAG_LENGTH } from '../../shared/tags';
import {
  addTagToDraft,
  mergePendingTag,
  tagsEqual,
} from './tag-editor-state';

describe('req_tag_001_tags_equal', () => {
  it('compares tags without distinguishing case and position', () => {
    expect(tagsEqual(['Weekly', 'release'], ['weekly', 'RELEASE'])).toBe(true);
    expect(tagsEqual(['Weekly'], ['Weekly', 'release'])).toBe(false);
    expect(tagsEqual(['Weekly', 'release'], ['release', 'Weekly'])).toBe(
      false,
    );
  });
});

describe('req_tag_001_add_tag_to_draft', () => {
  it('normalizes and adds a tag', () => {
    expect(addTagToDraft([], '  #Weekly ')).toEqual({
      ok: true,
      tags: ['Weekly'],
    });
  });

  it('ignores an empty value and a case-insensitive duplicate', () => {
    expect(addTagToDraft(['Weekly'], '   ')).toEqual({
      ok: true,
      tags: ['Weekly'],
    });
    expect(addTagToDraft(['Weekly'], 'weekly')).toEqual({
      ok: true,
      tags: ['Weekly'],
    });
  });

  it('rejects a tag longer than the limit', () => {
    const result = addTagToDraft([], 'あ'.repeat(MAX_TAG_LENGTH + 1));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('too-long');
    }
  });

  it('rejects a tag when the draft already has the maximum number', () => {
    const draft = Array.from(
      { length: MAX_TAGS_PER_MEETING },
      (_, index) => `tag-${index}`,
    );
    expect(addTagToDraft(draft, 'one-more')).toEqual({
      ok: false,
      reason: 'too-many',
    });
  });
});

describe('req_tag_001_merge_pending_tag', () => {
  it('includes the value left in the input field', () => {
    expect(mergePendingTag(['Weekly'], 'release')).toEqual({
      ok: true,
      tags: ['Weekly', 'release'],
    });
  });

  it('keeps the draft when the input is empty or a duplicate', () => {
    expect(mergePendingTag(['Weekly'], '   ')).toEqual({
      ok: true,
      tags: ['Weekly'],
    });
    expect(mergePendingTag(['Weekly'], 'WEEKLY')).toEqual({
      ok: true,
      tags: ['Weekly'],
    });
  });

  it('rejects input that exceeds the tag length limit', () => {
    const result = mergePendingTag(
      ['Weekly'],
      'あ'.repeat(MAX_TAG_LENGTH + 1),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('too-long');
    }
  });

  it('rejects input that exceeds the tag count limit', () => {
    const draft = Array.from(
      { length: MAX_TAGS_PER_MEETING },
      (_, index) => `tag-${index}`,
    );
    expect(mergePendingTag(draft, 'one-more')).toEqual({
      ok: false,
      reason: 'too-many',
    });
  });
});
