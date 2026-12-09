/**
 * 状態、年、月の絞り込みとタグの AND 絞り込みの合成を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import { meetingSummary } from '../../../tests/helpers/meeting-fixture';
import type { MeetingSummary } from '../../shared/types';
import { filterMeetings, type MeetingFilter } from './meeting-filter';

const meetings = [
  meetingSummary({
    id: 'a',
    startedAt: '2026-10-29T05:00:00.000Z',
    tags: ['meeting', 'release'],
  }),
  meetingSummary({
    id: 'b',
    startedAt: '2026-10-15T05:00:00.000Z',
    tags: ['meeting'],
    status: 'transcribing',
  }),
  meetingSummary({
    id: 'c',
    startedAt: '2025-10-29T05:00:00.000Z',
    tags: ['meeting'],
  }),
  meetingSummary({
    id: 'd',
    startedAt: '2026-11-15T05:00:00.000Z',
    tags: ['release'],
    status: 'error',
  }),
  meetingSummary({
    id: 'e',
    startedAt: 'invalid',
    tags: ['meeting'],
  }),
  meetingSummary({
    id: 'f',
    startedAt: '2026-12-01T05:00:00.000Z',
    tags: ['ops'],
    status: 'recording',
  }),
  meetingSummary({
    id: 'g',
    startedAt: '2026-12-02T05:00:00.000Z',
    tags: ['ops'],
    status: 'encoding',
  }),
  meetingSummary({
    id: 'h',
    startedAt: '2026-12-03T05:00:00.000Z',
    tags: ['ops'],
    status: 'enhancing',
  }),
];

function ids(filter: MeetingFilter, tags: string[]): string[] {
  return filterMeetings(meetings, filter, tags).map((entry) => entry.id);
}

describe('req_tag_001_filter_meetings', () => {
  it('applies the tag filter without a date or status filter', () => {
    expect(ids('all', ['meeting'])).toEqual(['a', 'b', 'c', 'e']);
    expect(ids('all', ['meeting', 'release'])).toEqual(['a']);
  });

  it('combines the processing filter with tags', () => {
    expect(ids('processing', [])).toEqual(['b', 'g', 'h']);
    expect(ids('processing', ['ops'])).toEqual(['g', 'h']);
    expect(ids('processing', ['release'])).toEqual([]);
  });

  it('combines the recording and error filters with tags', () => {
    expect(ids('recording', ['ops'])).toEqual(['f']);
    expect(ids('recording', ['meeting'])).toEqual([]);
    expect(ids('error', ['release'])).toEqual(['d']);
    expect(ids('error', ['meeting'])).toEqual([]);
  });

  it('combines year and month filters with tags', () => {
    expect(ids('year:2026', ['meeting'])).toEqual(['a', 'b']);
    expect(ids('year:2025', ['meeting'])).toEqual(['c']);
    expect(ids('month:2026-10', ['meeting'])).toEqual(['a', 'b']);
    expect(ids('month:2026-11', ['release'])).toEqual(['d']);
    expect(ids('month:2026-11', ['meeting'])).toEqual([]);
  });

  it('excludes meetings without tags and invalid dates from month filters', () => {
    expect(ids('all', ['release'])).toEqual(['a', 'd']);
    expect(ids('month:2026-10', ['meeting'])).not.toContain('e');
  });

  it('returns no meeting when a selected tag does not exist', () => {
    expect(ids('all', ['missing'])).toEqual([]);
  });
});
