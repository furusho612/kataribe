/**
 * 会議一覧と会議詳細が共有するタグ保存の入口と、一覧の差し替えを検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import type { MeetingSummary } from '../../shared/types';
import {
  replaceMeetingSummary,
  requestMeetingTags,
  type MeetingTagWriter,
} from './meeting-tag-request';

function meeting(id: string, tags: string[]): MeetingSummary {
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
  };
}

describe('req_tag_001_request_meeting_tags', () => {
  it('passes the meeting id and a copy of the tags to the writer', async () => {
    const calls: Array<{ meetingId: string; tags: string[] }> = [];
    const writer: MeetingTagWriter = {
      setMeetingTags: async (meetingId, tags) => {
        calls.push({ meetingId, tags });
        return meeting(meetingId, tags);
      },
    };

    const updated = await requestMeetingTags(writer, 'meeting-1', [
      'Weekly',
      'release',
    ]);

    expect(calls).toEqual([
      { meetingId: 'meeting-1', tags: ['Weekly', 'release'] },
    ]);
    expect(updated.tags).toEqual(['Weekly', 'release']);
  });
});

describe('req_tag_001_replace_meeting_summary', () => {
  it('replaces only the updated meeting and keeps the order', () => {
    const original = [
      meeting('a', ['old-a']),
      meeting('b', ['old-b']),
      meeting('c', ['old-c']),
    ];

    const replaced = replaceMeetingSummary(original, meeting('b', ['new-b']));

    expect(replaced.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    expect(replaced.map((entry) => entry.tags)).toEqual([
      ['old-a'],
      ['new-b'],
      ['old-c'],
    ]);
    expect(original.map((entry) => entry.tags)).toEqual([
      ['old-a'],
      ['old-b'],
      ['old-c'],
    ]);
  });
});
