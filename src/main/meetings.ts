import { randomUUID } from 'node:crypto';
import { chmod, copyFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import {
  detectSummaryLanguage,
  frontMatterString,
  parseFrontMatter,
  type FrontMatterValue,
} from '../shared/markdown';
import { DEFAULT_MEETING_TITLE, sanitizeMeetingTitle } from '../shared/title';
import { meetingAudioUrl } from '../shared/meeting-audio-url';
import { normalizeTags } from '../shared/tags';
import {
  diarizationCachePath,
  readDiarizationCache,
} from './diarization-cache';
import type {
  EnhancementAudioSource,
  EnhancementFile,
  EnhancementState,
  MeetingDetail,
  MeetingSearchHit,
  MeetingSearchResult,
  MeetingStatus,
  MeetingSummary,
  MeetingTitleGeneration,
  MeetingWaveform,
  RecordingErrorInfo,
  ReuseModel,
  SummaryDocument,
  SummaryLanguage,
  TranscriptDocument,
  TranscriptTranslation,
} from '../shared/types';
import { REUSE_MODELS } from '../shared/types';
import {
  readMeetingMeta,
  recordingErrorFromMeta,
  updateMeetingMeta,
  writeMeetingMeta,
  type MeetingMeta,
} from './meeting-meta';
import { hashFile } from './asset-download';
import {
  readEnhancementFile,
  rebuildEnhancementFile,
  updateMetaEnhancement,
  writeEnhancementFile,
} from './reuse-metadata';
import { t } from './i18n';
import {
  TRANSLATION_FILES,
  fileExists,
  fileUpdatedAt,
  isInside,
  pathExists,
} from './meeting-files';
import {
  locateAudio,
  meetingAudioPath,
  meetingEnhancedAudioPath,
  meetingWaveform,
} from './meeting-audio';
import {
  setMeetingPinned,
  setMeetingSummaryLanguage,
  setMeetingTags,
  updateMeetingTitle,
} from './meeting-properties';
import {
  renameMeetingSpeakers,
  resolveTranscriptSpeakers,
} from './meeting-speakers';

const MEETING_STATUSES: MeetingStatus[] = [
  'recording',
  'encoding',
  'enhancing',
  'transcribing',
  'transcribed',
  'summarized',
  'error',
];
const ENHANCEMENT_STATES: EnhancementState[] = [
  'pending',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'interrupted',
];
const INPUT_SOURCES = ['microphone', 'system', 'both'] as const;

function toStatus(value: unknown): MeetingStatus {
  return MEETING_STATUSES.includes(value as MeetingStatus)
    ? (value as MeetingStatus)
    : 'error';
}

function reuseModelsFrom(value: unknown): ReuseModel[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return REUSE_MODELS.filter((model) => value.includes(model));
}

function enhancementStateFrom(value: unknown): EnhancementState | null {
  return ENHANCEMENT_STATES.includes(value as EnhancementState)
    ? (value as EnhancementState)
    : null;
}

function toInputSource(value: unknown): MeetingSummary['inputSource'] {
  return INPUT_SOURCES.includes(value as (typeof INPUT_SOURCES)[number])
    ? (value as MeetingSummary['inputSource'])
    : null;
}

function asString(value: FrontMatterValue | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asBoolean(value: FrontMatterValue | undefined): boolean {
  return value === true;
}

function titleGenerationFromMeta(
  meta: MeetingMeta,
): MeetingTitleGeneration | null {
  const value = meta.title_generation;
  if (
    !value ||
    (value.state !== 'running' &&
      value.state !== 'completed' &&
      value.state !== 'failed')
  ) {
    return null;
  }
  return {
    state: value.state,
    provider:
      typeof value.provider === 'string' && value.provider.length > 0
        ? value.provider
        : null,
    model:
      typeof value.model === 'string' && value.model.length > 0
        ? value.model
        : null,
    generatedAt:
      typeof value.generated_at === 'string' && value.generated_at.length > 0
        ? value.generated_at
        : null,
    error:
      typeof value.error === 'string' && value.error.length > 0
        ? value.error
        : null,
  };
}

const SEARCH_FILES: Array<{
  file: string;
  kind: MeetingSearchHit['kind'];
}> = [
  { file: 'transcript.md', kind: 'transcript' },
  { file: 'transcript.ja.md', kind: 'translation-ja' },
  { file: 'transcript.en.md', kind: 'translation-en' },
  { file: 'summary.md', kind: 'summary' },
];

/**
 * 会議フォルダの `meta.json` と成果物から、一覧に出す会議を組み立てる。
 *
 * `meta.json` を読めないフォルダは呼び出し側で無視する。
 */
async function readMeetingSummaryFromDir(
  store: MeetingStore,
  meetingDir: string,
  fallbackId: string,
): Promise<MeetingSummary> {
  const meta = await readMeetingMeta(join(meetingDir, 'meta.json'));
  const id =
    typeof meta.id === 'string' && meta.id.length > 0 ? meta.id : fallbackId;
  const sampleRate =
    typeof meta.sample_rate === 'number' && meta.sample_rate > 0
      ? meta.sample_rate
      : 48000;
  const duration =
    typeof meta.duration === 'number' && Number.isFinite(meta.duration)
      ? Math.max(0, meta.duration)
      : 0;
  const audio = await locateAudio(store, meta, meetingDir);
  const transcriptPath = join(meetingDir, 'transcript.md');
  const summaryPath = join(meetingDir, 'summary.md');
  const hasTranscript = await fileExists(transcriptPath);
  const hasSummary = await fileExists(summaryPath);
  const translationLanguages: SummaryLanguage[] = [];
  for (const translation of TRANSLATION_FILES) {
    if (await fileExists(join(meetingDir, translation.file))) {
      translationLanguages.push(translation.language);
    }
  }
  return {
    id,
    title:
      typeof meta.title === 'string' && meta.title.length > 0
        ? meta.title
        : DEFAULT_MEETING_TITLE,
    meetingDir,
    startedAt: typeof meta.started_at === 'string' ? meta.started_at : '',
    duration,
    status: toStatus(meta.status),
    inputSource: toInputSource(meta.source?.input),
    sampleRate,
    audioUrl: audio === null ? null : meetingAudioUrl(id, audio.version),
    chunkCount: Array.isArray(meta.chunks) ? meta.chunks.length : 0,
    hasTranscript,
    hasSummary,
    transcriptPartial:
      meta.transcription?.partial === true ||
      meta.transcription?.state === 'partial',
    translationLanguages,
    summaryLanguage:
      meta.summary_language === 'ja' || meta.summary_language === 'en'
        ? meta.summary_language
        : null,
    pinned: meta.pinned === true,
    tags: normalizeTags(
      Array.isArray(meta.tags)
        ? meta.tags.filter(
            (value): value is string => typeof value === 'string',
          )
        : [],
    ),
    enhancedModels: reuseModelsFrom(meta.enhancement?.savedAudioModels),
    hasRawTranscript: meta.enhancement?.hasRawTranscript === true,
    transcriptModels: reuseModelsFrom(meta.enhancement?.transcriptModels),
    enhancementState: enhancementStateFrom(meta.enhancement?.savedAudioState),
  };
}

export class MeetingStore {
  private saveRoot: string;
  private readonly tempRoot: string | null;

  constructor(saveRoot: string, tempRoot?: string) {
    this.saveRoot = resolve(saveRoot);
    this.tempRoot = tempRoot ? resolve(tempRoot) : null;
  }

  getSaveRoot(): string {
    return this.saveRoot;
  }

  setSaveRoot(saveRoot: string): void {
    this.saveRoot = resolve(saveRoot);
  }

  async list(): Promise<MeetingSummary[]> {
    let years;
    try {
      years = await readdir(this.saveRoot, { withFileTypes: true });
    } catch {
      return [];
    }

    const meetings: MeetingSummary[] = [];
    for (const yearEntry of years) {
      if (!yearEntry.isDirectory() || !/^\d{4}$/.test(yearEntry.name)) {
        continue;
      }
      const yearRoot = join(this.saveRoot, yearEntry.name);
      let entries;
      try {
        entries = await readdir(yearRoot, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) {
          continue;
        }
        const meetingDir = join(yearRoot, entry.name);
        try {
          meetings.push(
            await readMeetingSummaryFromDir(this, meetingDir, entry.name),
          );
        } catch {
          // meta.json を読めないフォルダは無視する。
        }
      }
    }

    meetings.sort(
      (left, right) =>
        Number(right.pinned) - Number(left.pinned) ||
        right.startedAt.localeCompare(left.startedAt),
    );
    return meetings;
  }

  async find(meetingId: string): Promise<MeetingSummary | null> {
    const meetings = await this.list();
    return meetings.find((meeting) => meeting.id === meetingId) ?? null;
  }

  async detail(meetingId: string): Promise<MeetingDetail | null> {
    const meeting = await this.find(meetingId);
    if (!meeting) {
      return null;
    }
    let recordingError: RecordingErrorInfo | null = null;
    let meta: MeetingMeta | null = null;
    try {
      meta = await readMeetingMeta(join(meeting.meetingDir, 'meta.json'));
      recordingError = recordingErrorFromMeta(meta);
    } catch {
      // 詳細の読み込み中に meta.json が消えることがある。
    }
    const translations: Partial<Record<SummaryLanguage, TranscriptTranslation>> = {};
    for (const entry of TRANSLATION_FILES) {
      const translation = await this.readTranslation(meeting, entry.language);
      if (translation) {
        translations[entry.language] = translation;
      }
    }
    const transcript = await this.readTranscript(meeting);
    const diarizationCache = await readDiarizationCache(
      diarizationCachePath(meeting.meetingDir),
    );
    const storedSpeakers = Array.isArray(meta?.speakers)
      ? meta.speakers.filter((value): value is string => typeof value === 'string')
      : [];
    const cacheLabels = diarizationCache
      ? Object.keys(diarizationCache.labels)
      : [];
    const speakers =
      transcript === null
        ? storedSpeakers
        : resolveTranscriptSpeakers(
            transcript.body,
            storedSpeakers,
            cacheLabels,
            diarizationCache !== null,
          );
    const enhancement = await this.readEnhancement(meeting.meetingDir, meta);
    const transcriptComparisons = transcript
      ? {
          raw: await this.readTranscriptFile(meeting, 'transcript.raw.md'),
          models: Object.fromEntries(
            (
              await Promise.all(
                REUSE_MODELS.map(async (model) => [
                  model,
                  await this.readTranscriptFile(
                    meeting,
                    `transcript.${model}.md`,
                  ),
                ] as const),
              )
            ).filter(([, document]) => document !== null),
          ),
        }
      : { raw: null, models: {} };
    return {
      meeting,
      recordingError,
      transcript,
      transcriptComparisons,
      summary: await this.readSummary(meeting),
      translations,
      speakers,
      diarizationError:
        meta?.diarization?.state === 'failed'
          ? meta.diarization.error ?? t('話者分離に失敗しました。')
          : null,
      enhancement: enhancement.file,
      enhancementWarning: enhancement.warning,
      titleGeneration: meta ? titleGenerationFromMeta(meta) : null,
    };
  }

  private async readEnhancement(
    meetingDir: string,
    meta: MeetingMeta | null,
  ): Promise<{ file: EnhancementFile | null; warning: string | null }> {
    const read = await readEnhancementFile(meetingDir);
    if (read.state === 'ok') {
      if (meta && !meta.enhancement) {
        await updateMeetingMeta(join(meetingDir, 'meta.json'), (value) => {
          updateMetaEnhancement(value, read.file);
        }).catch(() => undefined);
      }
      return { file: read.file, warning: null };
    }
    if (read.state === 'missing' || !meta) {
      return { file: null, warning: null };
    }
    const audioName =
      typeof meta.audio_path === 'string' && meta.audio_path.length > 0
        ? meta.audio_path
        : 'audio.mp3';
    let source: EnhancementAudioSource | null = null;
    try {
      source = {
        path: audioName,
        sha256: await hashFile(join(meetingDir, audioName)),
        sample_rate: meta.sample_rate,
        channels: 1,
      };
    } catch {
      source = null;
    }
    if (!source) {
      return {
        file: null,
        warning: `enhancement.json is broken and the source audio is missing: ${read.error}`,
      };
    }
    const rebuilt = await rebuildEnhancementFile(meetingDir, source);
    if (!rebuilt) {
      return {
        file: null,
        warning: `enhancement.json is broken and could not be rebuilt: ${read.error}`,
      };
    }
    await writeEnhancementFile(meetingDir, rebuilt).catch((error: unknown) => {
      console.error(
        `failed to rebuild enhancement.json: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
    await updateMeetingMeta(join(meetingDir, 'meta.json'), (value) => {
      updateMetaEnhancement(value, rebuilt);
    }).catch(() => undefined);
    return { file: rebuilt, warning: null };
  }

  async readTranscript(
    meeting: MeetingSummary,
  ): Promise<TranscriptDocument | null> {
    return this.readTranscriptFile(meeting, 'transcript.md');
  }

  private async readTranscriptFile(
    meeting: MeetingSummary,
    fileName: string,
  ): Promise<TranscriptDocument | null> {
    const path = join(meeting.meetingDir, fileName);
    let markdown: string;
    try {
      markdown = await readFile(path, 'utf8');
    } catch {
      return null;
    }
    const parsed = parseFrontMatter(markdown);
    return {
      markdown,
      body: parsed.body,
      language: frontMatterString(parsed, 'language'),
      model: frontMatterString(parsed, 'model'),
      partial:
        asBoolean(parsed.frontMatter.partial) ||
        (fileName === 'transcript.md' && meeting.transcriptPartial),
      updatedAt: await fileUpdatedAt(path),
    };
  }

  async readSummary(meeting: MeetingSummary): Promise<SummaryDocument | null> {
    const path = join(meeting.meetingDir, 'summary.md');
    let markdown: string;
    try {
      markdown = await readFile(path, 'utf8');
    } catch {
      return null;
    }
    const parsed = parseFrontMatter(markdown);
    return {
      markdown,
      body: parsed.body,
      language:
        frontMatterString(parsed, 'language') ?? detectSummaryLanguage(markdown),
      provider: frontMatterString(parsed, 'provider'),
      model: asString(parsed.frontMatter.model),
      generatedAt: frontMatterString(parsed, 'generated_at'),
      updatedAt: await fileUpdatedAt(path),
    };
  }

  async readTranslation(
    meeting: MeetingSummary,
    language: SummaryLanguage,
  ): Promise<TranscriptTranslation | null> {
    const entry = TRANSLATION_FILES.find((item) => item.language === language);
    if (!entry) {
      return null;
    }
    const path = join(meeting.meetingDir, entry.file);
    let markdown: string;
    try {
      markdown = await readFile(path, 'utf8');
    } catch {
      return null;
    }
    const parsed = parseFrontMatter(markdown);
    return {
      language,
      sourceLanguage: frontMatterString(parsed, 'source_language'),
      markdown,
      body: parsed.body,
      provider: frontMatterString(parsed, 'provider'),
      model: asString(parsed.frontMatter.model),
      generatedAt: frontMatterString(parsed, 'generated_at'),
      updatedAt: await fileUpdatedAt(path),
      partial: asBoolean(parsed.frontMatter.partial),
    };
  }

  async search(query: string, limit = 100): Promise<MeetingSearchResult> {
    const normalizedQuery = query
      .normalize('NFKC')
      .toLocaleLowerCase('ja-JP')
      .trim();
    if (normalizedQuery.length < 2) {
      return { query, hits: [], truncated: false };
    }
    const meetings = await this.list();
    const hits: MeetingSearchHit[] = [];
    let truncated = false;

    outer: for (const meeting of meetings) {
      if (
        meeting.title
          .normalize('NFKC')
          .toLocaleLowerCase('ja-JP')
          .includes(normalizedQuery)
      ) {
        hits.push({
          meetingId: meeting.id,
          title: meeting.title,
          startedAt: meeting.startedAt,
          kind: 'title',
          lineNumber: null,
          timestamp: null,
          text: meeting.title,
        });
        if (hits.length >= limit) {
          truncated = true;
          break;
        }
      }

      for (const entry of SEARCH_FILES) {
        if (!(await fileExists(join(meeting.meetingDir, entry.file)))) {
          continue;
        }
        let markdown: string;
        try {
          markdown = await readFile(join(meeting.meetingDir, entry.file), 'utf8');
        } catch {
          continue;
        }
        const body = parseFrontMatter(markdown).body;
        const lines = body.replaceAll('\r\n', '\n').split('\n');
        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index];
          if (
            !line
              .normalize('NFKC')
              .toLocaleLowerCase('ja-JP')
              .includes(normalizedQuery)
          ) {
            continue;
          }
          const timestamp = line.match(/^\[(\d{2}:\d{2}:\d{2})\]/u)?.[1] ?? null;
          hits.push({
            meetingId: meeting.id,
            title: meeting.title,
            startedAt: meeting.startedAt,
            kind: entry.kind,
            lineNumber: index + 1,
            timestamp,
            text: line.trim().slice(0, 500),
          });
          if (hits.length >= limit) {
            truncated = true;
            break outer;
          }
        }
      }
    }

    return { query, hits, truncated };
  }

  async importAudio(
    sourcePath: string,
    appVersion: string,
  ): Promise<MeetingSummary> {
    const extension = extname(sourcePath).toLowerCase();
    if (extension !== '.mp3' && extension !== '.wav') {
      throw new Error(t('mp3 または wav を選択してください。'));
    }
    const info = await stat(sourcePath);
    if (!info.isFile() || info.size <= 0) {
      throw new Error(t('音声ファイルが空です。'));
    }
    const title = sanitizeMeetingTitle(
      basename(sourcePath, extension),
      '取り込んだ音声',
    );
    const now = new Date();
    const year = String(now.getFullYear());
    const date = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const base = `${date}_${title}`;
    const yearRoot = join(this.saveRoot, year);
    await mkdir(yearRoot, { recursive: true, mode: 0o700 });
    let meetingDir = join(yearRoot, base);
    let index = 2;
    while (await pathExists(meetingDir)) {
      meetingDir = join(yearRoot, `${base}_${index}`);
      index += 1;
    }
    await mkdir(meetingDir, { mode: 0o700 });
    await chmod(meetingDir, 0o700);

    const fileName = extension === '.mp3' ? 'audio.mp3' : 'audio.wav';
    const meetingId = randomUUID();
    const meta: MeetingMeta = {
      schema_version: 1,
      id: meetingId,
      status: 'encoding',
      title,
      started_at: now.toISOString(),
      duration: 0,
      source: { input: 'both' },
      sample_rate: 48000,
      channels: 1,
      bits_per_sample: 16,
      chunks: [],
      expected_samples: 0,
      actual_samples: 0,
      app_version: appVersion,
      audio_path: fileName,
    };
    try {
      const target = join(meetingDir, fileName);
      await copyFile(sourcePath, target);
      await chmod(target, 0o600);
      await writeMeetingMeta(join(meetingDir, 'meta.json'), meta);
    } catch (error) {
      await rm(meetingDir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    const imported = await this.find(meetingId);
    if (!imported) {
      throw new Error(t('取り込んだ会議が見つかりません。'));
    }
    return imported;
  }

  async setPinned(meetingId: string, pinned: boolean): Promise<MeetingSummary> {
    return setMeetingPinned(this, meetingId, pinned);
  }

  async setTags(meetingId: string, rawTags: readonly string[]): Promise<MeetingSummary> {
    return setMeetingTags(this, meetingId, rawTags);
  }

  async delete(meetingId: string): Promise<void> {
    const meeting = await this.find(meetingId);
    if (!meeting) {
      throw new Error(t('会議が見つかりません。'));
    }
    if (!isInside(this.saveRoot, meeting.meetingDir)) {
      throw new Error(t('会議フォルダが保存先の外にあります。'));
    }
    await rm(meeting.meetingDir, { recursive: true, force: true });
    if (this.tempRoot) {
      await rm(join(this.tempRoot, meetingId), {
        recursive: true,
        force: true,
      }).catch(() => undefined);
    }
  }

  async setSummaryLanguage(
    meetingId: string,
    language: SummaryLanguage | null,
  ): Promise<MeetingSummary> {
    return setMeetingSummaryLanguage(this, meetingId, language);
  }

  async updateTitle(
    meetingId: string,
    rawTitle: string,
    updateMeta?: (meta: MeetingMeta) => void,
  ): Promise<MeetingSummary> {
    return updateMeetingTitle(this, meetingId, rawTitle, updateMeta);
  }

  async renameSpeakers(
    meetingId: string,
    rawNames: readonly string[],
  ): Promise<MeetingDetail> {
    return renameMeetingSpeakers(this, meetingId, rawNames);
  }

  async audioPath(meetingId: string): Promise<string | null> {
    return meetingAudioPath(this, meetingId);
  }

  async enhancedAudioPath(
    meetingId: string,
    model: ReuseModel,
  ): Promise<string | null> {
    return meetingEnhancedAudioPath(this, meetingId, model);
  }

  async waveform(meetingId: string, bars = 96): Promise<MeetingWaveform> {
    return meetingWaveform(this, meetingId, bars);
  }
}
