/**
 * 状態、年、月の絞り込みとタグの AND 絞り込みの合成を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import type { MeetingSummary } from '../../shared/types';
import { filterMeetings, type MeetingFilter } from './meeting-filter';

function meeting(
  id: string,
  startedAt: string,
  tags: string[],
  status: MeetingSummary['status'] = 'summarized',
): MeetingSummary {
  return {
    id,
    title: id,
    meetingDir: `/tmp/${id}`,
    startedAt,
    duration: 60,
    status,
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
  };
}

const meetings = [
  meeting('a', '2026-10-29T05:00:00.000Z', ['meeting', 'release']),
  meeting('b', '2026-10-15T05:00:00.000Z', ['meeting'], 'transcribing'),
  meeting('c', '2025-10-29T05:00:00.000Z', ['meeting']),
  meeting('d', '2026-11-01T05:00:00.000Z', ['release'], 'error'),
  meeting('e', 'invalid', ['meeting']),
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
    expect(ids('processing', [])).toEqual(['b']);
    expect(ids('processing', ['meeting'])).toEqual(['b']);
    expect(ids('processing', ['release'])).toEqual([]);
  });

  it('combines the error filter with tags', () => {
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

  it('excludes meetings without tags and ignores invalid dates in date filters', () => {
    expect(ids('all', ['release'])).toEqual(['a', 'd']);
    expect(ids('year:2026', ['meeting'])).not.toContain('e');
  });

  it('returns no meeting when a selected tag does not exist', () => {
    expect(ids('all', ['missing'])).toEqual([]);
  });
});
