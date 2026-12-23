/**
 * 検索索引の一覧、全文検索、再構築、旧スキーマの移行を検証する。
 * 対応する要求: REQ-TAG-001、REQ-ENHANCE-001、REQ-DIAR-001
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MeetingStore } from '../src/main/meetings';
import { MeetingSearchIndex } from '../src/main/search-index';
import { writeMeetingMeta, type MeetingMeta } from '../src/main/meeting-meta';
import {
  formatTranscriptMarkdown,
  formatTranslationMarkdown,
  stringifyFrontMatter,
} from '../src/shared/markdown';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'kataribe-index-'));
  roots.push(root);
  const saveRoot = join(root, 'Kataribe');
  const meetingId = '00000000-0000-4000-8000-0000000000bb';
  const meetingDir = join(saveRoot, '2026', '2026-10-31_1200_検索テスト');
  await mkdir(meetingDir, { recursive: true });
  const meta: MeetingMeta = {
    schema_version: 1,
    id: meetingId,
    status: 'summarized',
    title: '検索テスト',
    started_at: '2026-10-31T03:00:00.000Z',
    duration: 60,
    source: { input: 'both' },
    sample_rate: 48000,
    channels: 1,
    bits_per_sample: 16,
    chunks: [],
    expected_samples: 0,
    actual_samples: 0,
    app_version: '0.1.0',
    audio_path: 'audio.mp3',
    summary_language: 'en',
    tags: ['検索', 'cache'],
    enhancement: {
      savedAudioModels: ['nemotronlabs'],
      savedAudioState: 'succeeded',
      hasRawTranscript: true,
      transcriptModels: ['nemotronlabs'],
      primarySource: 'nemotronlabs',
    },
  };
  await writeMeetingMeta(join(meetingDir, 'meta.json'), meta);
  await writeFile(
    join(meetingDir, 'transcript.md'),
    formatTranscriptMarkdown({
      title: meta.title,
      startedAt: meta.started_at,
      durationSeconds: 60,
      source: 'mic+system',
      model: 'small',
      language: 'ja',
      segments: [{ startSeconds: 5, text: 'キャッシュ設定の障害を直しました。' }],
    }),
  );
  await writeFile(
    join(meetingDir, 'transcript.en.md'),
    formatTranslationMarkdown({
      title: meta.title,
      startedAt: meta.started_at,
      durationSeconds: 60,
      source: 'mic+system',
      model: 'small',
      sourceLanguage: 'ja',
      targetLanguage: 'en',
      provider: 'chatgpt',
      generatedAt: '2026-10-31T04:00:00.000Z',
      segments: [{ startSeconds: 5, text: 'We fixed the cache configuration.' }],
    }),
  );
  await writeFile(
    join(meetingDir, 'summary.md'),
    stringifyFrontMatter(
      {
        title: meta.title,
        date: '2026-10-31',
        provider: 'chatgpt',
        generated_at: '2026-10-31T04:00:00.000Z',
        language: 'ja',
      },
      '## 要約\n\nリリースの準備を進めます。\n',
    ),
  );
  const store = new MeetingStore(saveRoot);
  const indexRoot = join(root, 'index');
  const index = await MeetingSearchIndex.open(indexRoot, saveRoot);
  await index.rebuild(store);
  return { root, saveRoot, indexRoot, meetingId, meetingDir, store, index };
}

describe('MeetingSearchIndex', () => {
  it('lists meetings and searches across title, transcript, translation, and summary', async () => {
    const { index, meetingId } = await setup();
    const list = index.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: meetingId,
      title: '検索テスト',
      translationLanguages: ['en'],
      summaryLanguage: 'en',
      tags: ['検索', 'cache'],
      enhancedModels: ['nemotronlabs'],
      hasRawTranscript: true,
      transcriptModels: ['nemotronlabs'],
      enhancementState: 'succeeded',
    });

    expect(index.search('キャッシュ').hits[0]).toMatchObject({
      kind: 'transcript',
      timestamp: '00:00:05',
    });
    expect(index.search('cache').hits[0]).toMatchObject({
      kind: 'translation-en',
    });
    expect(index.search('リリース').hits[0]).toMatchObject({ kind: 'summary' });
    expect(index.search('検索').hits[0]).toMatchObject({ kind: 'title' });
    expect(index.search('x').hits).toEqual([]);
    index.close();
  });

  it('refreshes a meeting after its transcript changes', async () => {
    const { index, store, meetingId, meetingDir } = await setup();
    await writeFile(
      join(meetingDir, 'transcript.md'),
      formatTranscriptMarkdown({
        title: '検索テスト',
        startedAt: '2026-10-31T03:00:00.000Z',
        durationSeconds: 60,
        source: 'mic+system',
        model: 'small',
        language: 'ja',
        segments: [{ startSeconds: 8, text: '新しいキーワードを追加しました。' }],
      }),
    );
    await index.refresh(store, meetingId);
    expect(index.search('キャッシュ').hits).toEqual([]);
    expect(index.search('新しいキーワード').hits[0]).toMatchObject({
      kind: 'transcript',
      timestamp: '00:00:08',
    });
    index.close();
  });

  it('req_tag_001_refreshes_tags_after_the_meta_file_changes', async () => {
    const { index, store, meetingId } = await setup();
    expect(index.list()[0].tags).toEqual(['検索', 'cache']);

    await store.setTags(meetingId, ['New tag', 'release']);
    await index.refresh(store, meetingId);

    expect(index.list()[0]).toMatchObject({
      id: meetingId,
      tags: ['New tag', 'release'],
    });
    index.close();
  });

  it('req_tag_001_serializes_concurrent_refreshes', async () => {
    const { index, store, meetingId } = await setup();

    await Promise.all([
      index.refresh(store, meetingId),
      index.rebuild(store),
      index.refresh(store, meetingId),
    ]);

    expect(index.list()[0]).toMatchObject({
      id: meetingId,
      tags: ['検索', 'cache'],
    });
    index.close();
  });

  it('req_tag_001_keeps_the_meeting_indexed_while_its_folder_is_renamed', async () => {
    const { index, store, meetingId } = await setup();
    await store.setTags(meetingId, ['Weekly']);

    await Promise.all([
      store.updateTitle(meetingId, '改名後のタイトル'),
      index.refresh(store, meetingId),
    ]);

    const list = index.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: meetingId,
      title: '改名後のタイトル',
      tags: ['Weekly'],
    });
    index.close();
  });

  it('removes a deleted meeting from the index', async () => {
    const { index, store, meetingId, meetingDir } = await setup();
    await rm(meetingDir, { recursive: true, force: true });
    await index.refresh(store, meetingId);
    expect(index.list()).toEqual([]);
    expect(index.search('キャッシュ').hits).toEqual([]);
    index.close();
  });

  it('rebuilds the enhancement columns from the meeting folder', async () => {
    const { index, indexRoot, store, saveRoot, meetingId } = await setup();
    index.close();
    const reopened = await MeetingSearchIndex.open(indexRoot, saveRoot);
    await reopened.rebuild(store);
    expect(reopened.list()[0]).toMatchObject({
      id: meetingId,
      tags: ['検索', 'cache'],
      enhancedModels: ['nemotronlabs'],
      hasRawTranscript: true,
      transcriptModels: ['nemotronlabs'],
      enhancementState: 'succeeded',
    });
    reopened.close();
  });

  it('adds the enhancement columns to an existing index', async () => {
    const { index, indexRoot, store, saveRoot, meetingId } = await setup();
    index.close();
    const { createHash } = await import('node:crypto');
    const name = `${createHash('sha256').update(saveRoot).digest('hex').slice(0, 24)}.sqlite`;
    await rm(join(indexRoot, name), { force: true });
    await rm(join(indexRoot, `${name}-wal`), { force: true });
    await rm(join(indexRoot, `${name}-shm`), { force: true });
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(join(indexRoot, name));
    db.exec(`
      CREATE TABLE meetings (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        meeting_dir TEXT NOT NULL,
        started_at TEXT NOT NULL,
        duration REAL NOT NULL,
        status TEXT NOT NULL,
        input_source TEXT,
        sample_rate INTEGER NOT NULL,
        audio_url TEXT,
        chunk_count INTEGER NOT NULL,
        has_transcript INTEGER NOT NULL,
        has_summary INTEGER NOT NULL,
        transcript_partial INTEGER NOT NULL,
        translation_languages TEXT NOT NULL,
        summary_language TEXT,
        pinned INTEGER NOT NULL DEFAULT 0
      )
    `);
    db.close();
    const migrated = await MeetingSearchIndex.open(indexRoot, saveRoot);
    await migrated.rebuild(store);
    expect(migrated.list()[0]).toMatchObject({
      id: meetingId,
      tags: ['検索', 'cache'],
      enhancedModels: ['nemotronlabs'],
      enhancementState: 'succeeded',
    });
    migrated.close();
  });
});
