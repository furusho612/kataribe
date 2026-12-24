/**
 * 会議メタデータのうち、利用者が変更する項目 (Pin、タグ、要約言語、タイトル) の更新。
 *
 * 更新は会議 ID ごとに直列化する (ADR-0029)。
 * タイトル変更は会議フォルダの改名と front matter の更新を伴う (ADR-0010)。
 */
import { rename } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { MAX_TAGS_PER_MEETING, MAX_TAG_LENGTH, validateMeetingTags } from '../shared/tags';
import {
  formatMeetingDatePrefix,
  sanitizeMeetingTitle,
  splitMeetingDatePrefix,
} from '../shared/title';
import type { MeetingSummary, SummaryLanguage } from '../shared/types';
import { CLEANED_TRANSCRIPT_FILE } from './cleaned-transcript';
import { t } from './i18n';
import {
  TRANSLATION_FILES,
  isInside,
  pathExists,
  replaceFrontMatterTitle,
} from './meeting-files';
import {
  updateMeetingMeta,
  withMeetingLock,
  type MeetingMeta,
} from './meeting-meta';
import type { MeetingStore } from './meetings';

async function requireMeeting(
  store: MeetingStore,
  meetingId: string,
): Promise<MeetingSummary> {
  const meeting = await store.find(meetingId);
  if (!meeting) {
    throw new Error(t('会議が見つかりません。'));
  }
  return meeting;
}

async function requireUpdatedMeeting(
  store: MeetingStore,
  meetingId: string,
): Promise<MeetingSummary> {
  const updated = await store.find(meetingId);
  if (!updated) {
    throw new Error(t('会議の更新後に会議が見つかりません。'));
  }
  return updated;
}

/**
 * 会議の Pin を設定し、更新後の会議を返す。会議 ID ごとに直列化する。
 */
export async function setMeetingPinned(
  store: MeetingStore,
  meetingId: string,
  pinned: boolean,
): Promise<MeetingSummary> {
  return withMeetingLock(meetingId, async () => {
    const meeting = await requireMeeting(store, meetingId);
    await updateMeetingMeta(join(meeting.meetingDir, 'meta.json'), (meta) => {
      if (pinned) {
        meta.pinned = true;
        meta.pinned_at = new Date().toISOString();
      } else {
        delete meta.pinned;
        delete meta.pinned_at;
      }
    });
    return requireUpdatedMeeting(store, meetingId);
  });
}

/**
 * 会議のタグを検証して保存し、更新後の会議を返す。会議 ID ごとに直列化する。
 *
 * 空の配列を渡すと `meta.json` から `tags` を削除する。
 */
export async function setMeetingTags(
  store: MeetingStore,
  meetingId: string,
  rawTags: readonly string[],
): Promise<MeetingSummary> {
  return withMeetingLock(meetingId, async () => {
    const meeting = await requireMeeting(store, meetingId);
    const validation = validateMeetingTags(rawTags);
    if (!validation.ok) {
      if (validation.reason === 'too-long') {
        throw new Error(
          t('タグは {count} 文字以内で入力してください。', {
            count: MAX_TAG_LENGTH,
          }),
        );
      }
      throw new Error(
        t('タグは 1 つの会議に {count} 個まで付けられます。', {
          count: MAX_TAGS_PER_MEETING,
        }),
      );
    }
    await updateMeetingMeta(join(meeting.meetingDir, 'meta.json'), (meta) => {
      if (validation.tags.length === 0) {
        delete meta.tags;
      } else {
        meta.tags = validation.tags;
      }
    });
    return requireUpdatedMeeting(store, meetingId);
  });
}

/**
 * 会議の要約言語を設定し、更新後の会議を返す。会議 ID ごとに直列化する。
 *
 * `null` を渡すと `meta.json` から `summary_language` を削除する。
 */
export async function setMeetingSummaryLanguage(
  store: MeetingStore,
  meetingId: string,
  language: SummaryLanguage | null,
): Promise<MeetingSummary> {
  return withMeetingLock(meetingId, async () => {
    const meeting = await requireMeeting(store, meetingId);
    if (language !== null && language !== 'ja' && language !== 'en') {
      throw new Error('summary language is invalid');
    }
    await updateMeetingMeta(join(meeting.meetingDir, 'meta.json'), (meta) => {
      if (language === null) {
        delete meta.summary_language;
      } else {
        meta.summary_language = language;
      }
    });
    return requireUpdatedMeeting(store, meetingId);
  });
}

/**
 * 会議のタイトルを保存し、更新後の会議を返す。会議 ID ごとに直列化する。
 *
 * タイトルは会議フォルダ名と各 Markdown の front matter へ反映する。
 * `updateMeta` は同じ `meta.json` の更新の中で、タイトルを書いた後に呼ぶ。
 * 改名後の更新に失敗したときは、元のフォルダ名へ戻す。
 */
export async function updateMeetingTitle(
  store: MeetingStore,
  meetingId: string,
  rawTitle: string,
  updateMeta?: (meta: MeetingMeta) => void,
): Promise<MeetingSummary> {
  return withMeetingLock(meetingId, async () => {
    const meeting = await requireMeeting(store, meetingId);
    const sanitized = sanitizeMeetingTitle(rawTitle);
    const parent = dirname(meeting.meetingDir);
    const currentName = basename(meeting.meetingDir);
    const folderDate =
      currentName.match(/^(\d{4}-\d{2}-\d{2})(?:_|$)/u)?.[1] ?? null;
    const meetingDate = formatMeetingDatePrefix(meeting.startedAt);
    const datePrefix = folderDate ?? meetingDate ?? '';
    const split = splitMeetingDatePrefix(sanitized);
    const title = split ? `${split.date}_${split.title}` : sanitized;
    const baseName = split
      ? `${split.date}_${split.title}`
      : datePrefix
        ? `${datePrefix}_${sanitized}`
        : sanitized;

    let targetDir = join(parent, baseName);
    let index = 2;
    while (targetDir !== meeting.meetingDir && (await pathExists(targetDir))) {
      targetDir = join(parent, `${baseName}_${index}`);
      index += 1;
    }
    if (!isInside(store.getSaveRoot(), targetDir)) {
      throw new Error(t('会議フォルダのパスが保存先の外になります。'));
    }

    const renamed = targetDir !== meeting.meetingDir;
    if (renamed) {
      await rename(meeting.meetingDir, targetDir);
    }

    try {
      const metaPath = join(targetDir, 'meta.json');
      await updateMeetingMeta(metaPath, (meta) => {
        meta.title = title;
        delete meta.title_generation;
        updateMeta?.(meta);
      });
      for (const name of [
        'transcript.md',
        'transcript.raw.md',
        'transcript.nemotronlabs.md',
        'transcript.previous.md',
        CLEANED_TRANSCRIPT_FILE,
        ...TRANSLATION_FILES.map((entry) => entry.file),
        'summary.md',
        'summary.previous.md',
      ]) {
        await replaceFrontMatterTitle(join(targetDir, name), title);
      }
    } catch (error) {
      if (renamed) {
        await rename(targetDir, meeting.meetingDir).catch((rollbackError: unknown) => {
          console.error(
            `failed to roll back meeting folder rename: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`,
          );
        });
      }
      throw error;
    }

    return requireUpdatedMeeting(store, meetingId);
  });
}
