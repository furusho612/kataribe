import { type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  normalizeTags,
  tagKey,
  type MeetingTag,
} from '../../shared/tags';
import { useMeetingTagEditor } from './use-meeting-tag-editor';
import { useI18n } from './i18n';

type MeetingTagChipsProps = {
  tags: readonly string[];
  limit?: number;
  emptyLabel?: string;
};

/**
 * 会議に付いたタグを読み取り専用のチップとして表示する。
 */
export function MeetingTagChips({
  tags,
  limit,
  emptyLabel,
}: MeetingTagChipsProps) {
  const normalized = normalizeTags(tags);
  const visible = limit === undefined ? normalized : normalized.slice(0, limit);
  const hidden = normalized.length - visible.length;
  if (normalized.length === 0) {
    return emptyLabel === undefined ? null : (
      <span className="tag-empty">{emptyLabel}</span>
    );
  }
  return (
    <span className="tag-chips">
      {visible.map((tag) => (
        <span className="tag-chip" key={tagKey(tag)}>
          {tag}
        </span>
      ))}
      {hidden > 0 ? (
        <span className="tag-chip tag-chip-more">+{hidden}</span>
      ) : null}
    </span>
  );
}

type TagDraftChipsProps = {
  draft: readonly string[];
  saving: boolean;
  onRemove: (tag: string) => void;
};

function TagDraftChips({ draft, saving, onRemove }: TagDraftChipsProps) {
  const { t } = useI18n();
  if (draft.length === 0) {
    return (
      <div className="tag-editor-chips">
        <span className="tag-empty">{t('会議にタグはありません。')}</span>
      </div>
    );
  }
  return (
    <div className="tag-editor-chips">
      {draft.map((tag) => (
        <span className="tag-chip" key={tagKey(tag)}>
          {tag}
          <button
            type="button"
            className="tag-remove"
            aria-label={t('タグ「{tag}」を削除', { tag })}
            title={t('タグ「{tag}」を削除', { tag })}
            disabled={saving}
            onClick={() => onRemove(tag)}
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

type TagInputControlsProps = {
  input: string;
  saving: boolean;
  suggestions: readonly MeetingTag[];
  listId: string;
  onInputChange: (value: string) => void;
  onAdd: () => void;
  onClose: () => void;
  onDiscard: () => void;
  hasError: boolean;
};

function TagInputControls({
  input,
  saving,
  suggestions,
  listId,
  onInputChange,
  onAdd,
  onClose,
  onDiscard,
  hasError,
}: TagInputControlsProps) {
  const { t } = useI18n();
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onAdd();
    }
    if (event.key === 'Escape') {
      onClose();
    }
  };
  return (
    <div className="tag-editor-input">
      <input
        className="setting-input"
        value={input}
        list={listId}
        placeholder={t('タグを入力')}
        aria-label={t('タグ名')}
        disabled={saving}
        onChange={(event) => onInputChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <datalist id={listId}>
        {suggestions.map((tag) => (
          <option value={tag.label} key={tag.key} />
        ))}
      </datalist>
      <button
        type="button"
        className="button button-secondary"
        disabled={saving || input.trim().length === 0}
        onClick={onAdd}
      >
        {t('追加')}
      </button>
      <button
        type="button"
        className="button button-secondary"
        disabled={saving}
        onClick={onClose}
      >
        {t('閉じる')}
      </button>
      {hasError ? (
        <button
          type="button"
          className="button button-secondary"
          disabled={saving}
          onClick={onDiscard}
        >
          {t('破棄して閉じる')}
        </button>
      ) : null}
      {saving ? (
        <span className="tag-editor-status muted" role="status">
          {t('保存中...')}
        </span>
      ) : null}
    </div>
  );
}

type TagEditorViewProps = {
  draft: readonly string[];
  input: string;
  saving: boolean;
  error: string | null;
  suggestions: readonly MeetingTag[];
  listId: string;
  onInputChange: (value: string) => void;
  onAdd: () => void;
  onRemove: (tag: string) => void;
  onClose: () => void;
  onDiscard: () => void;
};

function TagEditorView({
  draft,
  input,
  saving,
  error,
  suggestions,
  listId,
  onInputChange,
  onAdd,
  onRemove,
  onClose,
  onDiscard,
}: TagEditorViewProps) {
  const { t } = useI18n();
  return (
    <div className="tag-editor">
      <TagDraftChips draft={draft} saving={saving} onRemove={onRemove} />
      <TagInputControls
        input={input}
        saving={saving}
        suggestions={suggestions}
        listId={listId}
        onInputChange={onInputChange}
        onAdd={onAdd}
        onClose={onClose}
        onDiscard={onDiscard}
        hasError={error !== null}
      />
      {suggestions.length > 0 ? (
        <span className="tag-editor-hint muted">
          {t('既存のタグ')}:{' '}
          {suggestions
            .slice(0, 8)
            .map((tag) => `${tag.label} (${tag.count})`)
            .join(', ')}
        </span>
      ) : null}
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type MeetingTagEditorProps = {
  initialTags: readonly string[];
  suggestions: readonly MeetingTag[];
  onSave: (tags: string[]) => Promise<void>;
  onClose: () => void;
  onBackgroundSaveError?: (reason: unknown) => void;
};

/**
 * 会議のタグを自由入力と既存タグの候補から編集し、操作のたびに保存する。
 */
export function MeetingTagEditor({
  initialTags,
  suggestions,
  onSave,
  onClose,
  onBackgroundSaveError,
}: MeetingTagEditorProps) {
  const editor = useMeetingTagEditor(
    initialTags,
    suggestions,
    onSave,
    onClose,
    onBackgroundSaveError,
  );
  return (
    <TagEditorView
      draft={editor.draft}
      input={editor.input}
      saving={editor.saving}
      error={editor.error}
      suggestions={editor.suggestions}
      listId={editor.listId}
      onInputChange={editor.setInput}
      onAdd={editor.add}
      onRemove={editor.remove}
      onClose={editor.close}
      onDiscard={editor.discard}
    />
  );
}
