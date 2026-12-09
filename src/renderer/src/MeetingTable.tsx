import { useState } from 'react';
import type { MeetingTag } from '../../shared/tags';
import type { MeetingSummary } from '../../shared/types';
import { useI18n } from './i18n';
import { MeetingTagChips, MeetingTagEditor } from './MeetingTagEditor';
import {
  errorText,
  formatDuration,
  formatMeetingDate,
  meetingStatusClass,
  meetingStatusLabel,
} from './recording-utils';

type MeetingTableProps = {
  meetings: MeetingSummary[];
  hasMeetings: boolean;
  loading: boolean;
  selectedId: string | null;
  isRecording: boolean;
  recordingBusy: boolean;
  onSelect: (meeting: MeetingSummary) => void;
  onRefresh: () => void;
  onToggleRecording: () => void;
  onImportAudio: () => void;
  onSetPinned: (meeting: MeetingSummary, pinned: boolean) => void;
  onSetTags: (meeting: MeetingSummary, tags: string[]) => Promise<void>;
  tagSuggestions: readonly MeetingTag[];
  tagEditingDisabled: boolean;
  onTagSaveError?: (message: string) => void;
  initialTagEditorId?: string | null;
  onDeleteMeeting: (meeting: MeetingSummary) => void;
};

export function MeetingTable({
  meetings,
  hasMeetings,
  loading,
  selectedId,
  isRecording,
  recordingBusy,
  onSelect,
  onRefresh,
  onToggleRecording,
  onImportAudio,
  onSetPinned,
  onSetTags,
  tagSuggestions,
  tagEditingDisabled,
  onTagSaveError,
  initialTagEditorId = null,
  onDeleteMeeting,
}: MeetingTableProps) {
  const { locale, t } = useI18n();
  const [tagEditorId, setTagEditorId] = useState<string | null>(
    initialTagEditorId,
  );
  return (
    <section className="meetings-panel" aria-labelledby="meetings-title">
      <div className="table-toolbar">
        <div>
          <p className="section-label">{t('会議')}</p>
          <h1 id="meetings-title" className="table-title">
            {t('会議一覧')}
          </h1>
        </div>
        <div className="table-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={onImportAudio}
          >
            {t('音声を取り込む')}
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={onRefresh}
          >
            {t('再読み込み')}
          </button>
          <button
            type="button"
            className={`button ${isRecording ? 'button-danger' : 'button-primary'}`}
            onClick={onToggleRecording}
            disabled={recordingBusy}
          >
            {isRecording ? t('録音を停止') : t('録音を開始')}
          </button>
        </div>
      </div>

      <div className="meeting-table" role="table" aria-label={t('会議一覧')}>
        <div className="table-head" role="row">
          <span>{t('日付')}</span>
          <span>{t('タイトル')}</span>
          <span className="align-right">{t('長さ')}</span>
          <span>{t('状態')}</span>
          <span className="align-right">{t('操作')}</span>
        </div>

        {loading ? (
          <div className="meeting-empty">{t('会議を読み込んでいます。')}</div>
        ) : meetings.length === 0 ? (
          hasMeetings ? (
            <div className="meeting-empty">
              <h2>{t('条件に一致する会議はありません')}</h2>
              <p>{t('タグや年月の絞り込みを解除してください。')}</p>
            </div>
          ) : (
            <div className="meeting-empty">
              <h2>{t('録音した会議はここに表示されます')}</h2>
              <p>{t('右側の「録音を開始」から最初の会議を録音できます。')}</p>
            </div>
          )
        ) : (
          meetings.map((meeting) => {
            const editorId = `meeting-tags-${meeting.id}`;
            const editorOpen = tagEditorId === meeting.id;
            return (
              <div
                className="meeting-row-group"
                role="rowgroup"
                key={meeting.id}
              >
                <div
                  role="row"
                  className={`meeting-row ${selectedId === meeting.id ? 'is-selected' : ''}`}
                >
                  <button
                    type="button"
                    className="meeting-row-main"
                    onClick={() => onSelect(meeting)}
                    data-testid={`meeting-${meeting.id}`}
                  >
                    <span className="meeting-date">
                      {formatMeetingDate(meeting.startedAt, locale)}
                    </span>
                    <span className="meeting-name-cell">
                      <span className="meeting-name">
                        {meeting.pinned ? (
                          <span className="pin-mark">★</span>
                        ) : null}
                        {meeting.title}
                      </span>
                      <MeetingTagChips tags={meeting.tags} limit={3} />
                    </span>
                    <span className="meeting-duration">
                      {formatDuration(meeting.duration)}
                    </span>
                    <span
                      className={`status-chip ${meetingStatusClass(meeting.status)}`}
                    >
                      {meetingStatusLabel(meeting.status, locale)}
                    </span>
                  </button>
                  <span className="meeting-row-actions">
                    <button
                      type="button"
                      className={`icon-button tag-button ${editorOpen ? 'is-active' : ''}`}
                      aria-label={t('タグを編集')}
                      title={t('タグを編集')}
                      aria-expanded={editorOpen}
                      aria-controls={editorOpen ? editorId : undefined}
                      disabled={tagEditingDisabled}
                      onClick={() =>
                        setTagEditorId((current) =>
                          current === meeting.id ? null : meeting.id,
                        )
                      }
                    >
                      #
                    </button>
                    <button
                      type="button"
                      className={`icon-button pin-button ${meeting.pinned ? 'is-pinned' : ''}`}
                      aria-label={meeting.pinned ? t('Pin を解除') : t('Pin 止め')}
                      title={meeting.pinned ? t('Pin を解除') : t('Pin 止め')}
                      onClick={() => onSetPinned(meeting, !meeting.pinned)}
                    >
                      {meeting.pinned ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      className="icon-button delete-button"
                      aria-label={t('会議を削除')}
                      title={t('会議を削除')}
                      onClick={() => onDeleteMeeting(meeting)}
                    >
                      ×
                    </button>
                  </span>
                </div>
                {editorOpen ? (
                  <div
                    className="meeting-tag-editor-row"
                    id={editorId}
                    role="row"
                  >
                    <div role="cell">
                      <MeetingTagEditor
                        initialTags={meeting.tags}
                        suggestions={tagSuggestions}
                        onSave={async (tags) => {
                          await onSetTags(meeting, tags);
                        }}
                        onClose={() => setTagEditorId(null)}
                        onBackgroundSaveError={(reason) => {
                          onTagSaveError?.(
                            t('タグを保存できませんでした: {error}', {
                              error: errorText(reason),
                            }),
                          );
                        }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
