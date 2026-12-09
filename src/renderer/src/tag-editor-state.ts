import {
  normalizeTag,
  normalizeTags,
  tagKey,
  validateMeetingTags,
  type MeetingTagValidation,
} from '../../shared/tags';

/**
 * 大文字と小文字、表記の揺れを無視してタグの並びが同じか返す。
 */
export function tagsEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((tag, index) => tagKey(tag) === tagKey(right[index]))
  );
}

/**
 * 入力欄のタグを下書きへ追加し、正規化と上限を検証した結果を返す。
 */
export function addTagToDraft(
  draft: readonly string[],
  value: string,
): MeetingTagValidation {
  const tag = normalizeTag(value);
  if (tag.length === 0) {
    return { ok: true, tags: normalizeTags(draft) };
  }
  return validateMeetingTags([...draft, tag]);
}

/**
 * 保存時に、入力欄に残ったタグを下書きへ含めた結果を返す。
 */
export function mergePendingTag(
  draft: readonly string[],
  input: string,
): MeetingTagValidation {
  const pending = normalizeTag(input);
  if (pending.length === 0) {
    return validateMeetingTags(draft);
  }
  const duplicate = draft.some((tag) => tagKey(tag) === tagKey(pending));
  return validateMeetingTags(duplicate ? draft : [...draft, pending]);
}
