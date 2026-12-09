/**
 * タグ変更の入力検証と、録音、処理、チャット実行中の拒否判定を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import {
  meetingTagUpdateBlock,
  parseMeetingTagRequest,
} from '../src/main/meeting-tags';
import type { RecordingAppStatus } from '../src/shared/types';

const idleState = {
  chatActive: false,
  processing: false,
  recordingStatus: 'idle' as RecordingAppStatus,
};

describe('req_tag_001_meeting_tag_update_block', () => {
  it('rejects a chat, processing, or recording state in that order', () => {
    expect(
      meetingTagUpdateBlock({
        chatActive: true,
        processing: true,
        recordingStatus: 'recording',
      }),
    ).toBe('chat');
    expect(
      meetingTagUpdateBlock({
        chatActive: false,
        processing: true,
        recordingStatus: 'recording',
      }),
    ).toBe('processing');
    expect(
      meetingTagUpdateBlock({
        chatActive: false,
        processing: false,
        recordingStatus: 'recording',
      }),
    ).toBe('recording');
  });

  it('rejects every recording transition', () => {
    for (const status of [
      'starting',
      'recording',
      'stopping',
    ] as const) {
      expect(
        meetingTagUpdateBlock({ ...idleState, recordingStatus: status }),
      ).toBe('recording');
    }
  });

  it('accepts idle, encoding, and error states', () => {
    for (const status of ['idle', 'encoding', 'error'] as const) {
      expect(
        meetingTagUpdateBlock({ ...idleState, recordingStatus: status }),
      ).toBeNull();
    }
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
