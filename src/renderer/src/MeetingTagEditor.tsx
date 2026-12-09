import { useId, useRef, useState } from 'react';
import {
  MAX_TAGS_PER_MEETING,
  MAX_TAG_LENGTH,
  normalizeTags,
  tagKey,
  type MeetingTag,
  type MeetingTagValidation,
} from '../../shared/tags';
import { addTagToDraft, mergePendingTag } from './tag-editor-state';
import { errorText } from './recording-utils';
import { useI18n } from './i18n';

type MeetingTagChipsProps = {
  tags: readonly string[];
  limit?: number;
  emptyLabel?: string;
};

function tagsEqual(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((tag, index) => tagKey(tag) === tagKey(right[index]))
  );
}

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

type MeetingTagEditorProps = {
  initialTags: readonly string[];
  suggestions: readonly MeetingTag[];
  onSave: (tags: string[]) => Promise<void>;
  onClose: () => void;
};

/**
 * 会議のタグを自由入力と既存タグの候補から編集し、操作のたびに保存する。
 */
export function MeetingTagEditor({
  initialTags,
  suggestions,
  onSave,
  onClose,
}: MeetingTagEditorProps) {
  const { t } = useI18n();
  const listId = useId();
  const [draft, setDraft] = useState<string[]>(() => normalizeTags(initialTags));
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const draftKeys = new Set(draft.map(tagKey));
  const availableSuggestions = suggestions.filter(
    (tag) => !draftKeys.has(tag.key),
  );

  const showValidationError = (result: MeetingTagValidation) => {
    if (result.ok) {
      return;
    }
    setError(
      result.reason === 'too-long'
        ? t('タグは {count} 文字以内で入力してください。', {
            count: MAX_TAG_LENGTH,
          })
        : t('タグは 1 つの会議に {count} 個まで付けられます。', {
            count: MAX_TAGS_PER_MEETING,
          }),
    );
  };

  const persist = async (nextTags: string[]): Promise<boolean> => {
    if (savingRef.current) {
      return false;
    }
    savingRef.current = true;
    setDraft(nextTags);
    setDirty(true);
    setSaving(true);
    setError(null);
    try {
      await onSave(nextTags);
      setDirty(false);
      return true;
    } catch (reason: unknown) {
      setError(
        t('タグを保存できませんでした: {error}', { error: errorText(reason) }),
      );
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const addTag = async (value: string) => {
    if (savingRef.current) {
      return;
    }
    const result = addTagToDraft(draft, value);
    if (!result.ok) {
      showValidationError(result);
      return;
    }
    setInput('');
    if (tagsEqual(draft, result.tags)) {
      setError(null);
      return;
    }
    await persist(result.tags);
  };

  const removeTag = async (tag: string) => {
    if (savingRef.current) {
      return;
    }
    const key = tagKey(tag);
    const next = draft.filter((value) => tagKey(value) !== key);
    if (next.length === draft.length) {
      return;
    }
    await persist(next);
  };

  const close = async () => {
    if (savingRef.current) {
      return;
    }
    const result = mergePendingTag(draft, input);
    if (!result.ok) {
      showValidationError(result);
      return;
    }
    if (!tagsEqual(draft, result.tags) || dirty) {
      const saved = await persist(result.tags);
      if (!saved) {
        return;
      }
    }
    setInput('');
    onClose();
  };

  return (
    <div className="tag-editor">
      <div className="tag-editor-chips">
        {draft.length === 0 ? (
          <span className="tag-empty">{t('会議にタグはありません。')}</span>
        ) : (
          draft.map((tag) => (
            <span className="tag-chip" key={tagKey(tag)}>
              {tag}
              <button
                type="button"
                className="tag-remove"
                aria-label={t('タグ「{tag}」を削除', { tag })}
                title={t('タグ「{tag}」を削除', { tag })}
                disabled={saving}
                onClick={() => void removeTag(tag)}
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>
      <div className="tag-editor-input">
        <input
          className="setting-input"
          value={input}
          list={listId}
          placeholder={t('タグを入力')}
          aria-label={t('タグ名')}
          disabled={saving}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void addTag(input);
            }
            if (event.key === 'Escape') {
              void close();
            }
          }}
        />
        <datalist id={listId}>
          {availableSuggestions.map((tag) => (
            <option value={tag.label} key={tag.key} />
          ))}
        </datalist>
        <button
          type="button"
          className="button button-secondary"
          disabled={saving || input.trim().length === 0}
          onClick={() => void addTag(input)}
        >
          {t('追加')}
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={saving}
          onClick={() => void close()}
        >
          {t('閉じる')}
        </button>
        {saving ? (
          <span className="tag-editor-status muted" role="status">
            {t('保存中...')}
          </span>
        ) : null}
      </div>
      {availableSuggestions.length > 0 ? (
        <span className="tag-editor-hint muted">
          {t('既存のタグ')}:{' '}
          {availableSuggestions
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
