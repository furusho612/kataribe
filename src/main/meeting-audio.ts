/**
 * 会議音声の URL 解決と、会議フォルダの保存音声の探索。
 *
 * `kataribe-audio` の URL を音声取得の要求へ分解する処理と、
 * 保存音声のパス決定、WAV からの波形生成を置く。
 */
import { open, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { MeetingWaveform, ReuseModel } from '../shared/types';
import { fileExists, isInside } from './meeting-files';
import { readMeetingMeta, type MeetingMeta } from './meeting-meta';
import { isReuseModel } from './reuse-models';
import { readWavInfo } from './wav';
import type { MeetingStore } from './meetings';

export type MeetingAudioRequest = {
  meetingId: string;
  variant: 'raw' | 'enhanced';
  model: ReuseModel | null;
};

const PREFIX = 'kataribe-audio://meeting/';
const VERSION_QUERY = /^v=[A-Za-z0-9._%~-]{1,128}$/u;

/**
 * 会議音声の URL から、`meeting/` より後ろのパスを取り出す。
 *
 * バージョンは再生するファイルを特定せず、キャッシュを分けるためだけに使う。
 * 任意のクエリを受け付けると、パスやモデルの指定を URL から広げられない
 * という前提が崩れるため、`v` だけを受け付ける。
 */
function audioPathFromUrl(rawUrl: string): string | null {
  if (rawUrl.includes('#')) {
    return null;
  }
  const queryIndex = rawUrl.indexOf('?');
  const path = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
  const query = queryIndex === -1 ? null : rawUrl.slice(queryIndex + 1);
  if (query !== null && !VERSION_QUERY.test(query)) {
    return null;
  }
  if (!path.startsWith(PREFIX)) {
    return null;
  }
  return path.slice(PREFIX.length);
}

/**
 * `kataribe-audio` の URL を、会議 ID、音声の種類、モデル ID へ分解する。
 */
export function parseMeetingAudioUrl(rawUrl: string): MeetingAudioRequest | null {
  const path = audioPathFromUrl(rawUrl);
  if (path === null) {
    return null;
  }
  const parts = path.split('/');
  let meetingId: string;
  try {
    meetingId = decodeURIComponent(parts[0] ?? '');
  } catch {
    return null;
  }
  if (meetingId.length === 0 || meetingId.includes('/')) {
    return null;
  }
  if (parts.length === 1) {
    return { meetingId, variant: 'raw', model: null };
  }
  if (parts.length !== 3 || parts[1] !== 'enhanced') {
    return null;
  }
  const model = parts[2];
  if (!isReuseModel(model)) {
    return null;
  }
  return { meetingId, variant: 'enhanced', model };
}

/**
 * 会議の保存音声の絶対パスを返す。会議または音声が見つからないときは null。
 */
export async function meetingAudioPath(
  store: MeetingStore,
  meetingId: string,
): Promise<string | null> {
  const meeting = await store.find(meetingId);
  if (!meeting) {
    return null;
  }
  const meta = await readMeetingMeta(join(meeting.meetingDir, 'meta.json'));
  const audio = await locateAudio(store, meta, meeting.meetingDir);
  return audio?.path ?? null;
}

/**
 * 強調済み音声の絶対パスを返す。保存先の外やファイルが無いときは null。
 */
export async function meetingEnhancedAudioPath(
  store: MeetingStore,
  meetingId: string,
  model: ReuseModel,
): Promise<string | null> {
  const meeting = await store.find(meetingId);
  if (!meeting) {
    return null;
  }
  const path = join(
    meeting.meetingDir,
    `audio.enhanced.${model}.mp3`,
  );
  if (!isInside(store.getSaveRoot(), path) || !(await fileExists(path))) {
    return null;
  }
  return path;
}

/**
 * 会議の波形を返す。`meta.json` の保存済み波形を優先し、無ければ WAV から計算する。
 */
export async function meetingWaveform(
  store: MeetingStore,
  meetingId: string,
  bars = 96,
): Promise<MeetingWaveform> {
  const meeting = await store.find(meetingId);
  if (!meeting) {
    return { peaks: [], duration: 0 };
  }
  let meta: MeetingMeta;
  try {
    meta = await readMeetingMeta(join(meeting.meetingDir, 'meta.json'));
  } catch {
    return { peaks: [], duration: 0 };
  }
  if (Array.isArray(meta.waveform) && meta.waveform.length >= 8) {
    const peaks = meta.waveform.filter(
      (value) => typeof value === 'number' && Number.isFinite(value),
    );
    if (peaks.length >= 8) {
      return {
        peaks: resamplePeaks(peaks, bars),
        duration: meta.duration,
      };
    }
  }
  const audio = await locateAudio(store, meta, meeting.meetingDir);
  if (!audio || !audio.path.toLowerCase().endsWith('.wav')) {
    return { peaks: [], duration: meta.duration };
  }
  return waveformFromWav(audio.path, meta.duration, bars);
}

function isAudioCandidate(meta: MeetingMeta, name: string): boolean {
  return (
    name === 'audio.mp3' ||
    name === 'audio.wav' ||
    (typeof meta.audio_path === 'string' &&
      /^audio[\w.-]*\.(mp3|wav)$/i.test(meta.audio_path) &&
      name === meta.audio_path)
  );
}

/**
 * 会議フォルダから保存音声を探し、パスとキャッシュ用の版を返す。
 *
 * 候補は `meta.json` の `audio_path`、`audio.mp3`、`audio.wav` の順に見る。
 * 保存先の外を指す候補は使わない。
 */
export async function locateAudio(
  store: MeetingStore,
  meta: MeetingMeta,
  meetingDir: string,
): Promise<{ path: string; name: string; version: string } | null> {
  const candidates = [
    typeof meta.audio_path === 'string' ? meta.audio_path : null,
    'audio.mp3',
    'audio.wav',
  ];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    if (!isAudioCandidate(meta, candidate)) {
      continue;
    }
    const path = join(meetingDir, candidate);
    if (!isInside(store.getSaveRoot(), path)) {
      continue;
    }
    try {
      const info = await stat(path);
      if (!info.isFile()) {
        continue;
      }
      return {
        path,
        name: candidate,
        version: `${info.mtimeMs}-${info.size}`,
      };
    } catch {
      // 次の候補を試す。
    }
  }
  return null;
}

async function waveformFromWav(
  audioPath: string,
  fallbackDuration: number,
  bars: number,
): Promise<MeetingWaveform> {
  let info;
  try {
    info = await readWavInfo(audioPath);
  } catch {
    return { peaks: [], duration: fallbackDuration };
  }
  if (
    info.channels !== 1 ||
    info.bitsPerSample !== 16 ||
    info.sampleRate <= 0 ||
    info.dataSize <= 0
  ) {
    return { peaks: [], duration: fallbackDuration };
  }

  const handle = await open(audioPath, 'r');
  try {
    const frames = Math.floor(info.dataSize / 2);
    const barCount = Math.min(160, Math.max(24, Math.round(bars)));
    const framesPerBar = Math.max(1, Math.floor(frames / barCount));
    const readFrames = Math.min(8192, framesPerBar);
    const peaks: number[] = [];
    const buffer = Buffer.alloc(readFrames * 2);

    for (let index = 0; index < barCount; index += 1) {
      const startFrame = index * framesPerBar;
      const result = await handle.read(
        buffer,
        0,
        readFrames * 2,
        info.dataOffset + startFrame * 2,
      );
      let peak = 0;
      for (let offset = 0; offset + 1 < result.bytesRead; offset += 2) {
        peak = Math.max(peak, Math.abs(buffer.readInt16LE(offset)) / 32768);
      }
      peaks.push(peak);
    }

    const maxPeak = Math.max(...peaks);
    return {
      peaks:
        maxPeak > 0.0001
          ? peaks.map((peak) => Math.min(1, peak / maxPeak))
          : peaks,
      duration: frames / info.sampleRate,
    };
  } finally {
    await handle.close();
  }
}

function resamplePeaks(peaks: number[], bars: number): number[] {
  const count = Math.min(160, Math.max(24, Math.round(bars)));
  if (peaks.length === count) {
    return peaks;
  }
  const result: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const start = Math.floor((index / count) * peaks.length);
    const end = Math.max(start + 1, Math.floor(((index + 1) / count) * peaks.length));
    const slice = peaks.slice(start, end);
    result.push(slice.length > 0 ? Math.max(...slice) : 0);
  }
  return result;
}
