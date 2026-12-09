import { filterMeetingsByTags } from '../../shared/tags';
import type { MeetingSummary } from '../../shared/types';

/** 会議一覧のサイドバーで選べる絞り込み。 */
export type MeetingFilter =
  | 'all'
  | 'processing'
  | 'error'
  | 'recording'
  | `year:${string}`
  | `month:${string}`;

function filterByStatusOrDate(
  meetings: readonly MeetingSummary[],
  filter: MeetingFilter,
): MeetingSummary[] {
  switch (filter) {
    case 'processing':
      return meetings.filter(
        (meeting) =>
          meeting.status === 'encoding' ||
          meeting.status === 'enhancing' ||
          meeting.status === 'transcribing',
      );
    case 'error':
      return meetings.filter((meeting) => meeting.status === 'error');
    case 'recording':
      return meetings.filter((meeting) => meeting.status === 'recording');
    case 'all':
      return [...meetings];
    default: {
      if (filter.startsWith('month:')) {
        const key = filter.slice('month:'.length);
        return meetings.filter((meeting) => {
          const date = new Date(meeting.startedAt);
          if (!Number.isFinite(date.getTime())) {
            return false;
          }
          const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          return month === key;
        });
      }
      const year = filter.slice('year:'.length);
      return meetings.filter(
        (meeting) =>
          meeting.startedAt.length >= 4 &&
          meeting.startedAt.slice(0, 4) === year,
      );
    }
  }
}

/**
 * 状態、年、月の絞り込みに、選択したタグの AND 条件を重ねた会議一覧を返す。
 */
export function filterMeetings(
  meetings: readonly MeetingSummary[],
  filter: MeetingFilter,
  selectedTagKeys: readonly string[],
): MeetingSummary[] {
  return filterMeetingsByTags(
    filterByStatusOrDate(meetings, filter),
    selectedTagKeys,
  );
}
