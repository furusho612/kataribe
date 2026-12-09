// @vitest-environment jsdom
/**
 * 会議一覧でタグを追加、削除し、保存した内容を検証する。
 * 対応する要求: REQ-TAG-001
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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

function renderTable(
  save?: (target: MeetingSummary, tags: string[]) => Promise<void>,
) {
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
        onSetTags={
          save ??
          (async (target, tags) => {
            calls.push({ meeting: target, tags });
          })
        }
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
  it('saves a tag as soon as it is added', async () => {
    const calls = renderTable();

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].meeting.id).toBe(meeting.id);
    expect(calls[0].tags).toEqual(['Weekly', 'release']);
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull();
  });

  it('saves pending input when the editor is closed', async () => {
    const calls = renderTable();

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].tags).toEqual(['Weekly', 'release']);
    await waitFor(() => expect(screen.queryByLabelText('タグ名')).toBeNull());
  });

  it('saves the remaining tags as soon as a tag is removed', async () => {
    const calls = renderTable();

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.click(screen.getByLabelText('タグ「Weekly」を削除'));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].tags).toEqual([]);
  });

  it('keeps the editor open and retries saving when the save fails', async () => {
    let attempts = 0;
    renderTable(async () => {
      attempts += 1;
      throw new Error('disk full');
    });

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(attempts).toBe(1));
    expect(screen.getByRole('alert').textContent).toContain(
      'タグを保存できませんでした',
    );
    expect(screen.getByLabelText('タグ名')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    await waitFor(() => expect(attempts).toBe(2));
    expect(screen.getByLabelText('タグ名')).toBeTruthy();
  });

  it('disables editing while the save is in progress', async () => {
    let resolveSave: (() => void) | null = null;
    const pending = new Promise<void>((resolve) => {
      resolveSave = resolve;
    });
    renderTable(async () => {
      await pending;
    });

    fireEvent.click(screen.getByLabelText('タグを編集'));
    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));

    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy());
    expect(screen.getByLabelText('タグ名')).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: '閉じる' })).toHaveProperty(
      'disabled',
      true,
    );

    await act(async () => {
      resolveSave?.();
      await pending;
    });

    await waitFor(() =>
      expect(screen.getByLabelText('タグ名')).toHaveProperty('disabled', false),
    );
  });
});
