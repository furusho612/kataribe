/**
 * meta.json の更新が同じファイルで直列化され、変更を取りこぼさないことを検証する。
 * 会議 ID ごとの直列化が操作の順序を保つことも検証する。
 * 対応する要求: REQ-TAG-001
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  readMeetingMeta,
  updateMeetingMeta,
  withMeetingLock,
  writeMeetingMeta,
  type MeetingMeta,
} from '../src/main/meeting-meta';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

function metaFixture(): MeetingMeta {
  return {
    schema_version: 1,
    id: '00000000-0000-4000-8000-0000000000e1',
    status: 'summarized',
    title: '週次定例',
    started_at: '2026-12-09T00:00:00.000Z',
    duration: 60,
    source: { input: 'both' },
    sample_rate: 48_000,
    channels: 1,
    bits_per_sample: 16,
    chunks: [],
    expected_samples: 0,
    actual_samples: 0,
    app_version: '1.0.1',
  };
}

async function createMetaPath(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'kataribe-meta-'));
  roots.push(root);
  const path = join(root, 'meta.json');
  await writeMeetingMeta(path, metaFixture());
  return path;
}

describe('req_tag_001_update_meeting_meta_serialization', () => {
  it('keeps both changes when updates overlap', async () => {
    const path = await createMetaPath();
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    let releaseGate: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    const first = updateMeetingMeta(path, async (meta) => {
      markStarted();
      await gate;
      meta.tags = ['Weekly'];
    });
    await started;
    const second = updateMeetingMeta(path, (meta) => {
      meta.pinned = true;
    });
    releaseGate();
    await Promise.all([first, second]);

    const loaded = await readMeetingMeta(path);
    expect(loaded.tags).toEqual(['Weekly']);
    expect(loaded.pinned).toBe(true);
  });

  it('continues with a queued update after the previous update fails', async () => {
    const path = await createMetaPath();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const failing = updateMeetingMeta(path, async () => {
      await gate;
      throw new Error('update failed');
    });
    const next = updateMeetingMeta(path, (meta) => {
      meta.tags = ['After failure'];
    });

    release();

    await expect(failing).rejects.toThrow('update failed');
    await next;
    expect((await readMeetingMeta(path)).tags).toEqual(['After failure']);
  });
});

describe('req_tag_001_with_meeting_lock', () => {
  it('serializes operations for the same meeting id', async () => {
    const events: string[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let markFirstStarted: () => void = () => undefined;
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });

    const first = withMeetingLock('meeting-1', async () => {
      events.push('first:start');
      markFirstStarted();
      await gate;
      events.push('first:end');
    });
    await firstStarted;
    const second = withMeetingLock('meeting-1', async () => {
      events.push('second:start');
    });

    await Promise.resolve();
    expect(events).toEqual(['first:start']);

    release();
    await Promise.all([first, second]);
    expect(events).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('continues with a queued operation after the previous operation fails', async () => {
    const failing = withMeetingLock('meeting-2', async () => {
      throw new Error('operation failed');
    });
    const next = withMeetingLock('meeting-2', async () => undefined);

    await expect(failing).rejects.toThrow('operation failed');
    await expect(next).resolves.toBeUndefined();
  });
});
