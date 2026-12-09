import type { MeetingSummary } from './types';

/** 1 つの会議に付けられるタグの上限。 */
export const MAX_TAGS_PER_MEETING = 20;

/** タグ名の上限文字数。 */
export const MAX_TAG_LENGTH = 30;

/** サイドバーに表示する、大文字と小文字を区別せずにまとめたタグ。 */
export type MeetingTag = {
  key: string;
  label: string;
  count: number;
};

/** タグの保存内容の検証結果。 */
export type MeetingTagValidation =
  | { ok: true; tags: string[] }
  | { ok: false; reason: 'too-long'; tag: string }
  | { ok: false; reason: 'too-many' };

/**
 * タグ名を保存と比較に使う表記へ正規化する。
 *
 * 全角と半角の差、前後の空白、語間の連続空白、先頭の `#` を吸収する。
 */
export function normalizeTag(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .replace(/^#+/u, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * 大文字と小文字を区別せずにタグを比較するキーを返す。
 */
export function tagKey(value: string): string {
  return normalizeTag(value).toLocaleLowerCase('ja-JP');
}

/**
 * 空のタグを取り除き、大文字と小文字を区別せずに重複を除いたタグを返す。
 *
 * 同じタグが複数回現れたときは、最初に現れた表記を残す。
 */
export function normalizeTags(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const value of values) {
    const tag = normalizeTag(value);
    if (tag.length === 0) {
      continue;
    }
    const key = tagKey(tag);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

/**
 * 全会議のタグを大文字と小文字を区別せずにまとめ、会議数とともに返す。
 *
 * 会議数の多い順、同じ会議数では表示名の順に並べる。
 */
export function collectMeetingTags(
  meetings: ReadonlyArray<Pick<MeetingSummary, 'tags'>>,
): MeetingTag[] {
  const groups = new Map<string, MeetingTag>();
  for (const meeting of meetings) {
    const seen = new Set<string>();
    for (const value of meeting.tags) {
      const tag = normalizeTag(value);
      if (tag.length === 0) {
        continue;
      }
      const key = tagKey(tag);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const group = groups.get(key);
      if (group) {
        group.count += 1;
      } else {
        groups.set(key, { key, label: tag, count: 1 });
      }
    }
  }
  return [...groups.values()].sort(
    (left, right) =>
      right.count - left.count || left.label.localeCompare(right.label, 'ja'),
  );
}

/**
 * 全会議のタグに存在しない選択キーを取り除く。
 */
export function pruneTagKeys(
  selectedTagKeys: readonly string[],
  meetings: ReadonlyArray<Pick<MeetingSummary, 'tags'>>,
): string[] {
  const available = new Set(
    collectMeetingTags(meetings).map((tag) => tag.key),
  );
  return selectedTagKeys.filter((key) => available.has(key));
}

/**
 * 選択したタグをすべて持つ会議だけを、元の順序で返す。
 */
export function filterMeetingsByTags<T extends Pick<MeetingSummary, 'tags'>>(
  meetings: readonly T[],
  selectedTagKeys: readonly string[],
): T[] {
  if (selectedTagKeys.length === 0) {
    return [...meetings];
  }
  return meetings.filter((meeting) => {
    const keys = new Set(meeting.tags.map(tagKey));
    return selectedTagKeys.every((key) => keys.has(key));
  });
}

/**
 * タグの保存内容を検証し、正規化した配列を返す。
 */
export function validateMeetingTags(
  values: readonly string[],
): MeetingTagValidation {
  const tags = normalizeTags(values);
  const tooLong = tags.find((tag) => [...tag].length > MAX_TAG_LENGTH);
  if (tooLong !== undefined) {
    return { ok: false, reason: 'too-long', tag: tooLong };
  }
  if (tags.length > MAX_TAGS_PER_MEETING) {
    return { ok: false, reason: 'too-many' };
  }
  return { ok: true, tags };
}
