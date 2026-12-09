import type { MeetingSummary } from '../../src/shared/types';

/**
 * テストで使う会議サマリーを、必要な項目だけ上書きして組み立てる。
 */
export function meetingSummary(
  overrides: Pick<MeetingSummary, 'id'> & Partial<MeetingSummary>,
): MeetingSummary {
  return {
    title: overrides.id,
    meetingDir: `/tmp/${overrides.id}`,
    startedAt: '2026-10-29T05:00:00.000Z',
    duration: 60,
    status: 'summarized',
    inputSource: 'both',
    sampleRate: 48_000,
    audioUrl: null,
    chunkCount: 0,
    hasTranscript: true,
    hasSummary: true,
    transcriptPartial: false,
    translationLanguages: [],
    summaryLanguage: 'ja',
    pinned: false,
    tags: [],
    enhancedModels: [],
    hasRawTranscript: false,
    transcriptModels: [],
    enhancementState: null,
    ...overrides,
  };
}
