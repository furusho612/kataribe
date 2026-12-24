/**
 * タグ変更の入力検証と、チャット実行中の拒否判定を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import {
  meetingTagUpdateBlock,
  parseMeetingTagRequest,
} from '../src/main/meeting-tags';

describe('req_tag_001_meeting_tag_update_block', () => {
  it('rejects tag changes only while the meeting chat is active', () => {
    expect(meetingTagUpdateBlock({ chatActive: true })).toBe('chat');
    expect(meetingTagUpdateBlock({ chatActive: false })).toBeNull();
  });
});

describe('req_tag_001_parse_meeting_tag_request', () => {
  it('accepts a meeting id and an array of strings', () => {
    const tags = ['Weekly', 'release'];
    const request = parseMeetingTagRequest('meeting-1', tags);

    expect(request).toEqual({
      ok: true,
      meetingId: 'meeting-1',
      tags: ['Weekly', 'release'],
    });
    if (request.ok) {
      expect(request.tags).not.toBe(tags);
    }
  });

  it('rejects a missing or non-string meeting id', () => {
    expect(parseMeetingTagRequest(undefined, [])).toEqual({ ok: false });
    expect(parseMeetingTagRequest('', [])).toEqual({ ok: false });
    expect(parseMeetingTagRequest(1, [])).toEqual({ ok: false });
  });

  it('rejects a non-array or non-string tag', () => {
    expect(parseMeetingTagRequest('meeting-1', undefined)).toEqual({
      ok: false,
    });
    expect(parseMeetingTagRequest('meeting-1', 'Weekly')).toEqual({
      ok: false,
    });
    expect(parseMeetingTagRequest('meeting-1', ['Weekly', 1])).toEqual({
      ok: false,
    });
    expect(parseMeetingTagRequest('meeting-1', ['Weekly', null])).toEqual({
      ok: false,
    });
  });
});
