import { useId, useState } from 'react';
import {
  MAX_TAGS_PER_MEETING,
  MAX_TAG_LENGTH,
  normalizeTag,
  normalizeTags,
  tagKey,
  validateMeetingTags,
  type MeetingTag,
} from '../../shared/tags';
import { errorText } from './recording-utils';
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

type MeetingTagEditorProps = {
  initialTags: readonly string[];
  suggestions: readonly MeetingTag[];
  onSave: (tags: string[]) => Promise<void>;
  onCancel: () => void;
};

/**
 * 会議のタグを自由入力と既存タグの候補から編集する。
 */
export function MeetingTagEditor({
  initialTags,
  suggestions,
  onSave,
  onCancel,
}: MeetingTagEditorProps) {
  const { t } = useI18n();
  const listId = useId();
  const [draft, setDraft] = useState<string[]>(() => normalizeTags(initialTags));
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draftKeys = new Set(draft.map(tagKey));
  const availableSuggestions = suggestions.filter(
    (tag) => !draftKeys.has(tag.key),
  );

  const validateDraft = (values: readonly string[]): string[] | null => {
    const result = validateMeetingTags(values);
    if (result.ok) {
      return result.tags;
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
    return null;
  };

  const addTag = (value: string) => {
    const tag = normalizeTag(value);
    if (tag.length === 0) {
      setInput('');
      return;
    }
    const next = validateDraft([...draft, tag]);
    if (next === null) {
      return;
    }
    setDraft(next);
    setInput('');
    setError(null);
  };

  const removeTag = (tag: string) => {
    const key = tagKey(tag);
    setDraft((current) => current.filter((value) => tagKey(value) !== key));
    setError(null);
  };

  const save = async () => {
    const pending = normalizeTag(input);
    const values =
      pending.length > 0 && !draftKeys.has(tagKey(pending))
        ? [...draft, pending]
        : draft;
    const tags = validateDraft(values);
    if (tags === null) {
      return;
    }
    setDraft(tags);
    setInput('');
    setSaving(true);
    try {
      await onSave(tags);
      setError(null);
    } catch (reason: unknown) {
      setError(
        t('タグを保存できませんでした: {error}', { error: errorText(reason) }),
      );
    } finally {
      setSaving(false);
    }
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
                onClick={() => removeTag(tag)}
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
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addTag(input);
            }
            if (event.key === 'Escape') {
              onCancel();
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
          disabled={input.trim().length === 0}
          onClick={() => addTag(input)}
        >
          {t('追加')}
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? t('保存中...') : t('保存')}
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={saving}
          onClick={onCancel}
        >
          {t('キャンセル')}
        </button>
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
