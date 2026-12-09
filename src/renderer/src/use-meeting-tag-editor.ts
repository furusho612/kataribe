import { useEffect, useId, useRef, useState } from 'react';
import {
  MAX_TAGS_PER_MEETING,
  MAX_TAG_LENGTH,
  normalizeTags,
  tagKey,
  type MeetingTag,
  type MeetingTagValidation,
} from '../../shared/tags';
import { addTagToDraft, mergePendingTag, tagsEqual } from './tag-editor-state';
import { errorText } from './recording-utils';
import { useI18n } from './i18n';

type TagSaveState = {
  saving: boolean;
  dirty: boolean;
  dirtyRef: { current: boolean };
  error: string | null;
  savingRef: { current: boolean };
  persist: (tags: string[]) => Promise<boolean>;
  showValidationError: (result: MeetingTagValidation) => void;
  clearError: () => void;
};

function useTagSave(
  onSave: (tags: string[]) => Promise<void>,
  onBackgroundSaveError?: (reason: unknown) => void,
): TagSaveState {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  // 保存に失敗しても draft は変更後の値になるため、dirty が閉じるときの再試行の要否を決める。
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persist = async (nextTags: string[]): Promise<boolean> => {
    if (savingRef.current) {
      return false;
    }
    savingRef.current = true;
    dirtyRef.current = true;
    setDirty(true);
    setSaving(true);
    setError(null);
    try {
      await onSave(nextTags);
      dirtyRef.current = false;
      setDirty(false);
      return true;
    } catch (reason: unknown) {
      if (mountedRef.current) {
        setError(
          t('タグを保存できませんでした: {error}', {
            error: errorText(reason),
          }),
        );
      } else {
        onBackgroundSaveError?.(reason);
      }
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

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

  return {
    saving,
    dirty,
    dirtyRef,
    error,
    savingRef,
    persist,
    showValidationError,
    clearError: () => setError(null),
  };
}

type TagDraftState = {
  draft: string[];
  setDraft: (tags: string[]) => void;
  input: string;
  setInput: (value: string) => void;
  suggestions: MeetingTag[];
  listId: string;
};

function useTagDraftState(
  initialTags: readonly string[],
  suggestions: readonly MeetingTag[],
): TagDraftState {
  const listId = useId();
  const [draft, setDraft] = useState<string[]>(() =>
    normalizeTags(initialTags),
  );
  const [input, setInput] = useState('');
  const draftKeys = new Set(draft.map(tagKey));
  return {
    draft,
    setDraft,
    input,
    setInput,
    suggestions: suggestions.filter((tag) => !draftKeys.has(tag.key)),
    listId,
  };
}

type TagEditorActions = {
  add: () => void;
  remove: (tag: string) => void;
  close: () => void;
  discard: () => void;
};

type UnmountSaveOptions = {
  draft: readonly string[];
  input: string;
  dirtyRef: { current: boolean };
  savingRef: { current: boolean };
  onSave: (tags: string[]) => Promise<void>;
  onBackgroundSaveError?: (reason: unknown) => void;
};

function useUnmountSave({
  draft,
  input,
  dirtyRef,
  savingRef,
  onSave,
  onBackgroundSaveError,
}: UnmountSaveOptions): () => void {
  const skipRef = useRef(false);
  const latestRef = useRef({
    draft,
    input,
    dirtyRef,
    onSave,
    onBackgroundSaveError,
  });
  latestRef.current = {
    draft,
    input,
    dirtyRef,
    onSave,
    onBackgroundSaveError,
  };
  useEffect(() => {
    return () => {
      if (savingRef.current || skipRef.current) {
        return;
      }
      const state = latestRef.current;
      const result = mergePendingTag(state.draft, state.input);
      if (!result.ok) {
        return;
      }
      if (!state.dirtyRef.current && tagsEqual(state.draft, result.tags)) {
        return;
      }
      // 明示的な閉じる以外の操作で編集画面が外れたときも、入力中のタグを失わない。
      void state.onSave(result.tags).catch((reason: unknown) => {
        state.onBackgroundSaveError?.(reason);
      });
    };
  }, []);
  return () => {
    skipRef.current = true;
  };
}

type TagEditorActionOptions = TagDraftState &
  Omit<TagSaveState, 'saving' | 'error'> & {
    onSave: (tags: string[]) => Promise<void>;
    onClose: () => void;
    onBackgroundSaveError?: (reason: unknown) => void;
  };

function useTagEditorActions({
  draft,
  setDraft,
  input,
  setInput,
  dirty,
  dirtyRef,
  savingRef,
  persist,
  showValidationError,
  clearError,
  onSave,
  onClose,
  onBackgroundSaveError,
}: TagEditorActionOptions): TagEditorActions {
  const mountedRef = useRef(true);
  const skipUnmountSave = useUnmountSave({
    draft,
    input,
    dirtyRef,
    savingRef,
    onSave,
    onBackgroundSaveError,
  });
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
      if (!dirty) {
        clearError();
      }
      return;
    }
    setDraft(result.tags);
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
    setDraft(next);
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
    setInput('');
    if (!tagsEqual(draft, result.tags) || dirty) {
      setDraft(result.tags);
      const saved = await persist(result.tags);
      if (!saved) {
        return;
      }
    }
    skipUnmountSave();
    if (mountedRef.current) {
      onClose();
    }
  };

  const discard = () => {
    if (savingRef.current) {
      return;
    }
    skipUnmountSave();
    setInput('');
    clearError();
    if (mountedRef.current) {
      onClose();
    }
  };

  return {
    add: () => void addTag(input),
    remove: (tag) => void removeTag(tag),
    close: () => void close(),
    discard,
  };
}

export type MeetingTagEditorState = {
  draft: string[];
  input: string;
  saving: boolean;
  error: string | null;
  suggestions: MeetingTag[];
  listId: string;
  setInput: (value: string) => void;
  add: () => void;
  remove: (tag: string) => void;
  close: () => void;
  discard: () => void;
};

/**
 * タグ編集の下書き、自動保存、閉じるときの保存を管理する。
 */
export function useMeetingTagEditor(
  initialTags: readonly string[],
  suggestions: readonly MeetingTag[],
  onSave: (tags: string[]) => Promise<void>,
  onClose: () => void,
  onBackgroundSaveError?: (reason: unknown) => void,
): MeetingTagEditorState {
  const save = useTagSave(onSave, onBackgroundSaveError);
  const editor = useTagDraftState(initialTags, suggestions);
  const actions = useTagEditorActions({
    ...editor,
    dirty: save.dirty,
    dirtyRef: save.dirtyRef,
    savingRef: save.savingRef,
    persist: save.persist,
    showValidationError: save.showValidationError,
    clearError: save.clearError,
    onSave,
    onClose,
    onBackgroundSaveError,
  });
  return {
    draft: editor.draft,
    input: editor.input,
    saving: save.saving,
    error: save.error,
    suggestions: editor.suggestions,
    listId: editor.listId,
    setInput: editor.setInput,
    ...actions,
  };
}
