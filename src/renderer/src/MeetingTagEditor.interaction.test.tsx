// @vitest-environment jsdom
/**
 * StrictMode での閉じる操作と、保存中のアンマウントで失敗した保存の通知を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { StrictMode } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { I18nProvider } from './i18n';
import { MeetingTagEditor } from './MeetingTagEditor';

afterEach(() => {
  cleanup();
});

describe('req_tag_001_meeting_tag_editor_lifecycle', () => {
  it('closes after saving in StrictMode', async () => {
    let closed = 0;
    render(
      <StrictMode>
        <I18nProvider initialLocale="ja">
          <MeetingTagEditor
            initialTags={['Weekly']}
            suggestions={[]}
            onSave={async () => undefined}
            onClose={() => {
              closed += 1;
            }}
          />
        </I18nProvider>
      </StrictMode>,
    );

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));

    await waitFor(() => expect(closed).toBe(1));
  });

  it('notifies a background save failure when unmounted during a save', async () => {
    const errors: unknown[] = [];
    let rejectSave: (reason: unknown) => void = () => undefined;
    const pending = new Promise<void>((_resolve, reject) => {
      rejectSave = reject;
    });
    const view = render(
      <I18nProvider initialLocale="ja">
        <MeetingTagEditor
          initialTags={['Weekly']}
          suggestions={[]}
          onSave={async () => pending}
          onClose={() => undefined}
          onBackgroundSaveError={(reason) => errors.push(reason)}
        />
      </I18nProvider>,
    );

    fireEvent.change(screen.getByLabelText('タグ名'), {
      target: { value: 'release' },
    });
    fireEvent.click(screen.getByRole('button', { name: '追加' }));
    await waitFor(() => expect(screen.getByRole('status')).toBeTruthy());

    view.unmount();
    rejectSave(new Error('disk full'));

    await waitFor(() => expect(errors).toHaveLength(1));
  });
});
