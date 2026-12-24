/**
 * 会議フォルダの読み書きに使う共有ヘルパー。
 *
 * 保存先の内側かを判定する述語、Markdown を 0600 で原子的に置き換える処理、
 * 翻訳済み文字起こしのファイル一覧を置く。
 * `meta.json` の読み書きは meeting-meta.ts が持つ。
 */
import { open, readFile, rename, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { parseFrontMatter, stringifyFrontMatter } from '../shared/markdown';
import type { SummaryLanguage } from '../shared/types';

/** 会議フォルダに置く翻訳済み文字起こしの一覧。 */
export const TRANSLATION_FILES: ReadonlyArray<{
  language: SummaryLanguage;
  file: string;
}> = [
  { language: 'ja', file: 'transcript.ja.md' },
  { language: 'en', file: 'transcript.en.md' },
];

/**
 * `target` が `root` の内側を指すかを返す。`root` 自身は内側とみなさない。
 */
export function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/**
 * 通常ファイルが存在するかを返す。ディレクトリは false になる。
 */
export async function fileExists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/**
 * ファイルの最終更新日時を ISO 8601 文字列で返す。読めないときは null。
 */
export async function fileUpdatedAt(path: string): Promise<string | null> {
  try {
    return (await stat(path)).mtime.toISOString();
  } catch {
    return null;
  }
}

/**
 * パスが存在するかを返す。ファイルとディレクトリを区別しない。
 */
export async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Markdown を 0600 の一時ファイルへ書いてから rename で置き換える。
 *
 * 書き込みの途中でファイルが壊れないようにする (ADR-0010)。
 */
export async function writePrivateMarkdown(path: string, markdown: string): Promise<void> {
  const tempPath = `${path}.tmp`;
  const handle = await open(tempPath, 'w', 0o600);
  try {
    await handle.writeFile(markdown);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(tempPath, path);
}

/**
 * Markdown の front matter の `title` を書き換える。
 *
 * front matter を持たないファイルと、読めないファイルは変更しない。
 */
export async function replaceFrontMatterTitle(
  path: string,
  title: string,
): Promise<void> {
  let markdown: string;
  try {
    markdown = await readFile(path, 'utf8');
  } catch {
    return;
  }
  const parsed = parseFrontMatter(markdown);
  if (!parsed.hasFrontMatter) {
    return;
  }
  await writePrivateMarkdown(
    path,
    stringifyFrontMatter({ ...parsed.frontMatter, title }, parsed.body),
  );
}
