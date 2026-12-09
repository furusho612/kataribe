import type { RecordingAppStatus } from '../shared/types';

/** タグ変更を拒否する理由。 */
export type MeetingTagUpdateBlock = 'chat' | 'processing' | 'recording';

export type MeetingTagUpdateState = {
  chatActive: boolean;
  processing: boolean;
  recordingStatus: RecordingAppStatus;
};

/**
 * 会議のタグを変更できない状態なら、その理由を返す。
 */
export function meetingTagUpdateBlock(
  state: MeetingTagUpdateState,
): MeetingTagUpdateBlock | null {
  if (state.chatActive) {
    return 'chat';
  }
  if (state.processing) {
    return 'processing';
  }
  if (
    state.recordingStatus === 'starting' ||
    state.recordingStatus === 'recording' ||
    state.recordingStatus === 'stopping'
  ) {
    return 'recording';
  }
  return null;
}

/** IPC から受け取ったタグ変更の要求。 */
export type MeetingTagRequest =
  | { ok: true; meetingId: string; tags: string[] }
  | { ok: false };

/**
 * IPC から受け取った会議 ID とタグを、保存できる形か検証する。
 */
export function parseMeetingTagRequest(
  meetingId: unknown,
  tags: unknown,
): MeetingTagRequest {
  if (typeof meetingId !== 'string' || meetingId.length === 0) {
    return { ok: false };
  }
  if (
    !Array.isArray(tags) ||
    tags.some((tag) => typeof tag !== 'string')
  ) {
    return { ok: false };
  }
  return { ok: true, meetingId, tags: [...tags] };
}
