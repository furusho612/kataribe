/**
 * タグの正規化、候補の集計、AND 絞り込み、上限を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_TAGS_PER_MEETING,
  MAX_TAG_LENGTH,
  collectMeetingTags,
  filterMeetingsByTags,
  normalizeTag,
  normalizeTags,
  pruneTagKeys,
  validateMeetingTags,
} from '../src/shared/tags';

describe('req_tag_001_normalize_tag', () => {
  it('removes surrounding spaces, leading hashes, and collapses inner spaces', () => {
    expect(normalizeTag('  #  Weekly   sync  ')).toBe('Weekly sync');
  });

  it('normalizes full-width characters with NFKC', () => {
    expect(normalizeTag('Ｍｅｅｔｉｎｇ　Ａ')).toBe('Meeting A');
  });

  it('keeps an empty value empty', () => {
    expect(normalizeTag('   #  ')).toBe('');
  });
});

describe('req_tag_001_normalize_tags', () => {
  it('removes duplicates without distinguishing case and keeps the first spelling', () => {
    expect(
      normalizeTags(['Meeting', 'meeting', ' MEETING ', 'Release', 'release']),
    ).toEqual(['Meeting', 'Release']);
  });

  it('drops empty tags', () => {
    expect(normalizeTags(['', '   ', '#'])).toEqual([]);
  });
});

describe('req_tag_001_validate_tags', () => {
  it('accepts exactly the maximum number of tags', () => {
    const tags = Array.from(
      { length: MAX_TAGS_PER_MEETING },
      (_, index) => `tag-${index}`,
    );
    expect(validateMeetingTags(tags)).toEqual({ ok: true, tags });
  });

  it('rejects more than the maximum number of tags', () => {
    const tags = Array.from(
      { length: MAX_TAGS_PER_MEETING + 1 },
      (_, index) => `tag-${index}`,
    );
    expect(validateMeetingTags(tags)).toEqual({
      ok: false,
      reason: 'too-many',
    });
  });

  it('accepts a tag at the maximum length and rejects a longer one', () => {
    const accepted = 'あ'.repeat(MAX_TAG_LENGTH);
    expect(validateMeetingTags([accepted])).toEqual({
      ok: true,
      tags: [accepted],
    });

    const rejected = 'あ'.repeat(MAX_TAG_LENGTH + 1);
    const result = validateMeetingTags([rejected]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('too-long');
    }
  });

  it('accepts an empty list to clear all tags', () => {
    expect(validateMeetingTags([])).toEqual({ ok: true, tags: [] });
  });
});

describe('req_tag_001_collect_meeting_tags', () => {
  it('groups case-insensitive tags and counts meetings', () => {
    const tags = collectMeetingTags([
      { tags: ['Meeting', 'release'] },
      { tags: ['meeting', 'Design'] },
      { tags: ['Release', 'meeting'] },
      { tags: [] },
    ]);

    expect(tags).toEqual([
      { key: 'meeting', label: 'Meeting', count: 3 },
      { key: 'release', label: 'release', count: 2 },
      { key: 'design', label: 'Design', count: 1 },
    ]);
  });

  it('sorts ties by the displayed label', () => {
    const tags = collectMeetingTags([
      { tags: ['beta'] },
      { tags: ['alpha'] },
    ]);
    expect(tags.map((tag) => tag.label)).toEqual(['alpha', 'beta']);
  });
});

describe('req_tag_001_prune_tag_keys', () => {
  it('removes selected keys that no meeting has and keeps the order', () => {
    const meetings = [
      { tags: ['Meeting', 'release'] },
      { tags: ['Design'] },
    ];

    expect(pruneTagKeys(['release', 'missing', 'meeting'], meetings)).toEqual([
      'release',
      'meeting',
    ]);
    expect(pruneTagKeys(['meeting'], meetings)).toEqual(['meeting']);
  });

  it('returns an empty list when no selected key remains', () => {
    expect(pruneTagKeys(['missing'], [{ tags: [] }])).toEqual([]);
  });
});

describe('req_tag_001_filter_meetings_by_tags', () => {
  const meetings = [
    { id: 'a', tags: ['meeting', 'release'] },
    { id: 'b', tags: ['meeting'] },
    { id: 'c', tags: [] },
  ];

  it('returns all meetings when no tag is selected', () => {
    expect(filterMeetingsByTags(meetings, []).map((meeting) => meeting.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('requires every selected tag', () => {
    expect(
      filterMeetingsByTags(meetings, ['meeting', 'release']).map(
        (meeting) => meeting.id,
      ),
    ).toEqual(['a']);
    expect(filterMeetingsByTags(meetings, ['meeting']).map((meeting) => meeting.id)).toEqual([
      'a',
      'b',
    ]);
  });

  it('excludes meetings without tags when a tag is selected', () => {
    expect(filterMeetingsByTags(meetings, ['release']).map((meeting) => meeting.id)).toEqual([
      'a',
    ]);
  });

  it('matches tags without distinguishing case', () => {
    expect(
      filterMeetingsByTags(
        [{ id: 'case', tags: ['Meeting'] }],
        ['meeting'],
      ).map((meeting) => meeting.id),
    ).toEqual(['case']);
  });
});
