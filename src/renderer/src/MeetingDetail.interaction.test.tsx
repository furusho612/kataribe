// @vitest-environment jsdom
/**
 * 会議詳細でタグを追加、削除し、保存後に詳細へ反映されることを検証する。
 * 対応する要求: REQ-TAG-001
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meetingSummary } from '../../../tests/helpers/meeting-fixture';
import type {
  MeetingDetail as MeetingDetailData,
  MeetingSummary,
  ProcessingState,
} from '../../shared/types';
import { I18nProvider } from './i18n';
import { MeetingDetail } from './MeetingDetail';

const processing: ProcessingState = {
  stage: null,
  meetingId: null,
  progress: null,
  etaSeconds: null,
  message: null,
  cancellable: false,
  error: null,
};

type TagCall = {
  meetingId: string;
  tags: string[];
};

function detailFor(meeting: MeetingSummary): MeetingDetailData {
  return {
    meeting,
    recordingError: null,
    transcript: null,
    summary: null,
    translations: {},
    speakers: [],
    diarizationError: null,
    enhancement: null,
    transcriptComparisons: { raw: null, models: {} },
    enhancementWarning: null,
    titleGeneration: null,
  };
}

function renderDetail(
  tags: string[],
  processingState: ProcessingState = processing,
) {
  let detail = detailFor(
    meetingSummary({
      id: '00000000-0000-4000-8000-0000000000d3',
      title: '週次定例',
      tags,
      audioUrl: null,
    }),
  );
  const calls: TagCall[] = [];
  vi.stubGlobal('kataribe', {
    getMeetingDetail: async () => detail,
    getLlmProfiles: async () => ({ profiles: [], defaultProfileId: '' }),
    onMeetingUpdated: () => () => undefined,
    setMeetingTags: async (meetingId: string, nextTags: string[]) => {
      calls.push({ meetingId, tags: nextTags });
      const updated = { ...detail.meeting, tags: nextTags };
      detail = { ...detail, meeting: updated };
      return updated;
    },
  });
  render(
    <I18nProvider initialLocale="ja">
      <MeetingDetail
        meeting={detail.meeting}
        processing={processingState}
        defaultSummaryLanguage="ja"
        whisperModel="large-v3-turbo"
        transcriptionEngine="whisper-cpp"
        enhanceBeforeTranscription={false}
        chatWebSearchDefault={false}
        tagSuggestions={[]}
        initialSeekSeconds={null}
        onUpdateSettings={async () => undefined}
        onBack={() => undefined}
        onOpenFolder={() => undefined}
        onOpenSettings={() => undefined}
      />
    </I18nProvider>,
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('req_tag_001_meeting_detail_tag_operations', () => {
  it('saves a tag as soon as it is added and shows it after reloading', async () => {
    const calls = renderDetail(['Weekly']);

    fireEvent.click(screen.getByRole('button', { name: 'タグを編集' }));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      meetingId: '00000000-0000-4000-8000-0000000000d3',
      tags: ['Weekly', 'release'],
    });
    await waitFor(() =>
      expect(
        within(screen.getByTestId('detail-tags')).getByText('release'),
      ).toBeTruthy(),
    );
    expect(screen.getByText('タグを保存しました。')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull();
  });

  it('removes a tag as soon as it is removed and shows the remaining tag', async () => {
    const calls = renderDetail(['Weekly', 'release']);

    fireEvent.click(screen.getByRole('button', { name: 'タグを編集' }));
    fireEvent.click(screen.getByLabelText('タグ「Weekly」を削除'));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].tags).toEqual(['release']);
    await waitFor(() =>
      expect(
        within(screen.getByTestId('detail-tags')).queryByText('Weekly'),
      ).toBeNull(),
    );
    expect(
      within(screen.getByTestId('detail-tags')).getByText('release'),
    ).toBeTruthy();
  });

  it('saves tags while the meeting is processed', async () => {
    const calls = renderDetail(['Weekly'], {
      ...processing,
      stage: 'transcribing',
      meetingId: '00000000-0000-4000-8000-0000000000d3',
    });

    fireEvent.click(screen.getByRole('button', { name: 'タグを編集' }));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      meetingId: '00000000-0000-4000-8000-0000000000d3',
      tags: ['Weekly', 'release'],
    });
  });
});
