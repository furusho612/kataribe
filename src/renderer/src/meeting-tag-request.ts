import type { MeetingSummary } from '../../shared/types';

/** 会議一覧と会議詳細が共通で使うタグ保存の入口。 */
export type MeetingTagWriter = {
  setMeetingTags: (
    meetingId: string,
    tags: string[],
  ) => Promise<MeetingSummary>;
};

/**
 * 会議のタグを保存し、更新後の会議を返す。
 */
export async function requestMeetingTags(
  writer: MeetingTagWriter,
  meetingId: string,
  tags: readonly string[],
): Promise<MeetingSummary> {
  return writer.setMeetingTags(meetingId, [...tags]);
}

/**
 * 一覧の中で更新された会議だけを差し替え、並び順を保つ。
 */
export function replaceMeetingSummary(
  meetings: readonly MeetingSummary[],
  updated: MeetingSummary,
): MeetingSummary[] {
  return meetings.map((meeting) =>
    meeting.id === updated.id ? updated : meeting,
  );
}
