/**
 * 会議の話者名の解決と変更。
 *
 * 文字起こしから話者名を解決し、変更時は文字起こし、翻訳、クリーニング済み文字起こし、
 * 話者分離キャッシュを同じ対応表で更新する (ADR-0020、ADR-0021)。
 */
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseFrontMatter, stringifyFrontMatter } from '../shared/markdown';
import {
  extractTranscriptSpeakers,
  recoverTranscriptSpeakers,
  renameTranscriptSpeakers,
  validateSpeakerNames,
} from '../shared/speakers';
import type { MeetingDetail, TranscriptDocument } from '../shared/types';
import {
  cleanedTranscriptPath,
  hashTranscriptBody,
} from './cleaned-transcript';
import {
  diarizationCachePath,
  readDiarizationCache,
  writeDiarizationCache,
  type DiarizationCache,
} from './diarization-cache';
import { getUiLanguage, t } from './i18n';
import { TRANSLATION_FILES, writePrivateMarkdown } from './meeting-files';
import { readMeetingMeta, updateMeetingMeta, type MeetingMeta } from './meeting-meta';
import type { MeetingStore } from './meetings';

/**
 * 文字起こしの本文から話者名を解決する。
 *
 * 本文のラベルを最優先し、ラベルが取れないときは保存済みの話者名から復元する。
 * 話者分離キャッシュがある会議では、ラベルが無い本文から話者名を推測しない。
 */
export function resolveTranscriptSpeakers(
  body: string,
  storedSpeakers: readonly string[],
  cacheLabels: readonly string[],
  hasCache: boolean,
): string[] {
  const knownNames = [...new Set([...storedSpeakers, ...cacheLabels])];
  const extracted = extractTranscriptSpeakers(body, knownNames);
  if (extracted.length > 0) {
    return extracted;
  }
  return hasCache ? [] : recoverTranscriptSpeakers(body, storedSpeakers.length);
}

function currentSpeakerNames(
  meta: MeetingMeta,
  diarizationCache: DiarizationCache | null,
  body: string,
): string[] {
  const stored = Array.isArray(meta.speakers)
    ? meta.speakers.filter((value): value is string => typeof value === 'string')
    : [];
  const cacheLabels = diarizationCache
    ? Object.keys(diarizationCache.labels)
    : [];
  return resolveTranscriptSpeakers(
    body,
    stored,
    cacheLabels,
    diarizationCache !== null,
  );
}

function assertSpeakerNames(
  currentNames: readonly string[],
  names: readonly string[],
): void {
  if (currentNames.length !== names.length) {
    throw new Error(
      t('話者数が一致しません。最新の文字起こしを読み直してください。'),
    );
  }
  if (new Set(currentNames).size !== currentNames.length) {
    throw new Error(t('文字起こしの話者名が重複しています。'));
  }
}

function buildUpdatedDiarizationCache(
  diarizationCache: DiarizationCache | null,
  currentNames: readonly string[],
  names: readonly string[],
): DiarizationCache | null {
  if (diarizationCache === null) {
    return null;
  }
  const clusters = currentNames.map((name) => {
    const cluster = diarizationCache.labels[name];
    if (cluster === undefined) {
      throw new Error(t('話者名に対応するクラスタが見つかりません。'));
    }
    return cluster;
  });
  const nextNames = { ...diarizationCache.names };
  const nextLabels: Record<string, string> = {};
  for (const [display, cluster] of Object.entries(diarizationCache.labels)) {
    if (!currentNames.includes(display)) {
      nextLabels[display] = cluster;
    }
  }
  for (let index = 0; index < currentNames.length; index += 1) {
    nextNames[clusters[index]] = names[index];
    nextLabels[names[index]] = clusters[index];
  }
  const allowedClusters = new Set(Object.values(nextLabels));
  const filteredNames = Object.fromEntries(
    Object.entries(nextNames).filter(([cluster]) =>
      allowedClusters.has(cluster),
    ),
  );
  return {
    ...diarizationCache,
    names: filteredNames,
    labels: nextLabels,
  };
}

async function updateCleanedTranscript(
  meetingDir: string,
  renamedTranscript: string,
  mapping: ReadonlyMap<string, string>,
): Promise<void> {
  const cleanedPath = cleanedTranscriptPath(meetingDir);
  try {
    const cleanedMarkdown = await readFile(cleanedPath, 'utf8');
    const renamedCleaned = renameTranscriptSpeakers(cleanedMarkdown, mapping);
    const cleanedParsed = parseFrontMatter(renamedCleaned);
    const sourceBody = parseFrontMatter(renamedTranscript).body.trim();
    await writePrivateMarkdown(
      cleanedPath,
      stringifyFrontMatter(
        {
          ...cleanedParsed.frontMatter,
          source_sha256: hashTranscriptBody(sourceBody),
        },
        cleanedParsed.body,
      ),
    );
  } catch (error) {
    if (
      !(
        error instanceof Error &&
        'code' in error &&
        (error as NodeJS.ErrnoException).code === 'ENOENT'
      )
    ) {
      console.error(
        `failed to update the cleaned transcript speaker labels: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

async function writeRenamedTranscripts(
  meetingDir: string,
  transcript: TranscriptDocument,
  mapping: ReadonlyMap<string, string>,
): Promise<void> {
  const transcriptPath = join(meetingDir, 'transcript.md');
  const renamedTranscript = renameTranscriptSpeakers(
    transcript.markdown,
    mapping,
  );
  if (renamedTranscript === transcript.markdown) {
    throw new Error(t('文字起こしに話者名が見つかりません。'));
  }
  for (const entry of TRANSLATION_FILES) {
    const path = join(meetingDir, entry.file);
    let markdown: string;
    try {
      markdown = await readFile(path, 'utf8');
    } catch {
      continue;
    }
    const renamed = renameTranscriptSpeakers(markdown, mapping);
    if (renamed !== markdown) {
      await writePrivateMarkdown(path, renamed);
    }
  }

  await writePrivateMarkdown(transcriptPath, renamedTranscript);
  await updateCleanedTranscript(meetingDir, renamedTranscript, mapping);
}

async function saveDiarizationCache(
  meetingDir: string,
  cache: DiarizationCache,
): Promise<void> {
  try {
    await writeDiarizationCache(diarizationCachePath(meetingDir), cache);
  } catch (error) {
    console.error(
      `failed to save speaker diarization cache: ${error instanceof Error ? error.message : String(error)}`,
    );
    await rm(diarizationCachePath(meetingDir), { force: true }).catch(
      () => undefined,
    );
  }
}

/**
 * 会議の話者名を変更し、更新後の会議詳細を返す。
 *
 * 文字起こしの話者数と一致しない名前は拒否する。
 * 話者分離キャッシュを保存できなかったときはキャッシュを削除し、古い対応を残さない。
 */
export async function renameMeetingSpeakers(
  store: MeetingStore,
  meetingId: string,
  rawNames: readonly string[],
): Promise<MeetingDetail> {
  const meeting = await store.find(meetingId);
  if (!meeting) {
    throw new Error(t('会議が見つかりません。'));
  }
  const names = validateSpeakerNames(rawNames, getUiLanguage());
  const transcript = await store.readTranscript(meeting);
  if (!transcript) {
    throw new Error(t('文字起こしがありません。'));
  }
  const meta = await readMeetingMeta(join(meeting.meetingDir, 'meta.json'));
  const diarizationCache = await readDiarizationCache(
    diarizationCachePath(meeting.meetingDir),
  );
  const currentNames = currentSpeakerNames(
    meta,
    diarizationCache,
    transcript.body,
  );
  assertSpeakerNames(currentNames, names);
  if (currentNames.every((name, index) => name === names[index])) {
    const unchanged = await store.detail(meetingId);
    if (!unchanged) {
      throw new Error(t('会議が見つかりません。'));
    }
    return unchanged;
  }

  const mapping = new Map(
    currentNames.map((name, index) => [name, names[index]] as const),
  );
  const updatedCache = buildUpdatedDiarizationCache(
    diarizationCache,
    currentNames,
    names,
  );
  await writeRenamedTranscripts(meeting.meetingDir, transcript, mapping);
  if (updatedCache !== null) {
    await saveDiarizationCache(meeting.meetingDir, updatedCache);
  }
  await updateMeetingMeta(join(meeting.meetingDir, 'meta.json'), (value) => {
    value.speakers = names;
  });
  const updated = await store.detail(meetingId);
  if (!updated) {
    throw new Error(t('会議が見つかりません。'));
  }
  return updated;
}
