// @vitest-environment jsdom
/**
 * 会議一覧でタグを追加、削除し、保存した内容を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { meetingSummary } from '../../../tests/helpers/meeting-fixture';
import type { MeetingSummary } from '../../shared/types';
import { I18nProvider } from './i18n';
import { MeetingTable } from './MeetingTable';

const meeting = meetingSummary({
  id: '00000000-0000-4000-8000-0000000000d2',
  title: '週次定例',
  tags: ['Weekly'],
});

type TagCall = {
  meeting: MeetingSummary;
  tags: string[];
};

function renderTable() {
  const calls: TagCall[] = [];
  render(
    <I18nProvider initialLocale="ja">
      <MeetingTable
        meetings={[meeting]}
        hasMeetings
        loading={false}
        selectedId={null}
        isRecording={false}
        recordingBusy={false}
        onSelect={() => undefined}
        onRefresh={() => undefined}
        onToggleRecording={() => undefined}
        onImportAudio={() => undefined}
        onSetPinned={() => undefined}
        onSetTags={async (target, tags) => {
          calls.push({ meeting: target, tags });
        }}
        tagSuggestions={[]}
        onDeleteMeeting={() => undefined}
      />
    </I18nProvider>,
  );
  return calls;
}

afterEach(() => {
  cleanup();
});

describe('req_tag_001_meeting_table_tag_operations', () => {
  it('saves the tag typed in the input field without pressing add first', async () => {
    const calls = renderTable();

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].meeting.id).toBe(meeting.id);
    expect(calls[0].tags).toEqual(['Weekly', 'release']);
  });

  it('saves a tag added with the add button', async () => {
    const calls = renderTable();

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getByText('release')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].tags).toEqual(['Weekly', 'release']);
  });

  it('saves the remaining tags after removing a tag', async () => {
    const calls = renderTable();

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.click(screen.getByLabelText('タグ「Weekly」を削除'));
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].tags).toEqual([]);
  });
});
