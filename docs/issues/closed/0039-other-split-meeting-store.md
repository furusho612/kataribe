# MeetingStore を会議一覧、メタデータ更新、話者、音声の単位に分割する

- Requirements: なし (構造のリファクタであり、PRD の要求ではない)
- Priority: Low
- Created: 2026-12-23
- Completed: 2026-12-24
- Model: DeepSeek V4.1 Flash
- Branch: feature/other-split-meeting-store

## 目的

`src/main/meetings.ts` の `MeetingStore` が会議一覧の走査、詳細の読み込み、タグ、Pin、要約言語、タイトルの更新、話者名の変更、音声パス、波形の生成を 1 ファイルに持ち、1276 行になっている。
責務の単位に分割し、機能追加のたびに巨大なファイルを読み直すコストと、無関係な差分が混ざるリスクを下げる。

## 優先度根拠

利用者に見える変更はない。
ただし、issue 0038 でメタデータ更新を追加したときにファイルが 1238 行から 1276 行へ増え、code-style の 1000 行閾値を超えている。
次の機能追加の前に分割しておく。

## 現状

`src/main/meetings.ts` は 1276 行で、`MeetingStore` が次の責務を持つ。

- 会議フォルダの走査と一覧、検索
- 詳細、文字起こし、要約、翻訳、音声強調の読み込み
- 取り込み音声の会議フォルダ作成
- Pin、タグ、要約言語、タイトルの更新
- 話者名の変更と話者分離キャッシュの更新
- 音声パス、強調音声パス、波形の生成

`code-style` のファイル長の閾値は 1000 行である。
既存コードが閾値を超えていることは、追加変更の正当化にならない。

## 設計方針

- `MeetingStore` を `src/main/index.ts` と `src/main/processing.ts` が使う公開の入口として残す。
- 振る舞いを変えない。既存のテストを同じ内容のまま通す。
- 次の module に分ける。
  - `src/main/meeting-properties.ts`: `setPinned`、`setTags`、`setSummaryLanguage`、`updateTitle` と、会議 ID の直列化、`updateMeetingMeta` の呼び出し
  - `src/main/meeting-speakers.ts`: `renameSpeakers` と、話者分離キャッシュ、翻訳、クリーニング済み文字起こしの更新
  - `src/main/meeting-audio.ts`: `audioPath`、`enhancedAudioPath`、`waveform`、音声の探索、WAV 波形の生成
  - `src/main/meetings.ts`: 一覧、検索、詳細、文字起こし、要約、翻訳、音声強調の読み込みと、会議フォルダの作成
- 分割後の `src/main/meetings.ts` を 1000 行以下にする。
- 会議 ID ごとの直列化と、録音が所有するメタデータ項目の扱いは変えない。
- 対象範囲は構造の移動に限る。タグ、Pin、タイトル、話者名、音声の振る舞いを変えない。
- 新しい依存を追加しない。

## 完了条件

- [x] `src/main/meetings.ts` が 1000 行以下になる。実測は 721 行である。
- [x] 会議一覧、検索、詳細、タグ、Pin、要約言語、タイトル、話者名、音声パス、波形の既存テストが同じ内容で通る。全量テスト 783 件が通る。
- [x] 会議 ID ごとの直列化と、録音が所有するメタデータ項目の扱いが変わっていないことをテストで固定する。
- [x] `npm run typecheck`、`npm test`、`npm run build` が通る。
- [x] 利用者に見える変更がないため、PRD、ADR、CHANGES.md を変更しない。
- [x] 移動した関数のうち、外部から直接使うものに doc コメントを付ける。

## 解決方法

- `src/main/meeting-properties.ts` を追加し、`MeetingStore` から Pin、タグ、要約言語、タイトルの更新を移す。`MeetingStore` の同名メソッドは移した関数へ委譲する。
- `src/main/meeting-speakers.ts` を追加し、`renameSpeakers` と関連する読み書きを移す。
- `src/main/meeting-audio.ts` を追加し、音声パス、強調音声パス、波形、WAV 読み取りを移す。
- `src/main/meetings.ts` に一覧、検索、詳細、読み込み、取り込みを残す。
- `tests/meetings.test.ts`、`tests/meeting-meta.test.ts`、`src/main/recording.test.ts`、`tests/search-index.test.ts` を再実行し、振る舞いが変わっていないことを確認する。
- `npm run typecheck`、`npm test`、`npm run build` を通す。

実装後の記録: `npm run typecheck`、`npm test` (783 件)、`npm run build` が通る。`src/main/meetings.ts` は 1276 行から 721 行になった。計画との差分は、共有ヘルパーと `TRANSLATION_FILES` を置く `src/main/meeting-files.ts` を追加したこと、`src/main/meeting-audio.ts` は既存ファイルへ音声パスと波形を追加したこと、`renameSpeakers` を複数の関数へ分けたことである。あわせて、一覧の組み立てを `readMeetingSummaryFromDir` に抽出し、`meeting-properties.ts` の会議取得を `requireMeeting` と `requireUpdatedMeeting` にまとめ、`audioCandidate` を `isAudioCandidate` に変え、`enhancedMeetingAudioPath` を `meetingEnhancedAudioPath` に改名した。移動した `setSummaryLanguage` と `setPinned` の設定、削除、不正値の拒否、タイトル改名との同時更新を `tests/meetings.test.ts` に追加した。
