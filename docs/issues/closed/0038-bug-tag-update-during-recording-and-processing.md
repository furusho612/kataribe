# 録音中と処理中に会議のタグを変更できるようにする

- Requirements: REQ-TAG-001
- Priority: High
- Created: 2026-12-23
- Completed: 2026-12-23
- Model: DeepSeek V4.1 Flash
- Branch: feature/bug-tag-update-during-recording-and-processing

## 目的

録音中と処理中でも会議のタグを追加、削除でき、保存したタグが録音や処理のメタデータ更新で失われないようにする。

## 優先度根拠

会議のタグは、録音を始めた直後から付けたい分類である。
録音と処理は会議の作成直後に必ず走るため、この間のタグ編集を拒否すると、会議を分類できるのは処理が終わった後になる。
保存したタグが次の更新で消えると分類をやり直す必要があり、利用者への影響が大きい。

## 現状

- `meetings:set-tags` は、録音の開始、録音中、録音の停止でエラーを返し、処理中もエラーを返す。
  アプリは利用者に「録音中はタグを変更できません。」または「処理中はタグを変更できません。」と表示する。
- 会議一覧は録音中と処理中にタグ編集の入口を無効にし、会議詳細は処理中にタグ編集の入口を無効にする。
- `RecordingManager` は録音開始時に作った `MeetingMeta`、または復旧時に読んだ `MeetingMeta` をメモリに保持し、チャンクの追加ごとにファイル全体を書き戻す。
  このため、録音中に別の経路で保存したタグ、Pin、要約言語は、次のチャンク保存で失われる。
- `ProcessingCoordinator` のメタデータ更新は `meta.json` のパスごとに直列化している。
  ただし、要約の完了後に自動でタイトルを生成すると会議フォルダを改名する。
  タグの保存が会議フォルダのパスを解決した後に改名が起きると、保存先が存在しなくなり失敗する。
- 複数の会議索引の更新や再構築が同時に走ると、SQLite のトランザクションの開始が衝突する。

## 設計方針

- `RecordingManager` は録音が所有する項目だけを `updateMeetingMeta` で書き、他の項目はディスク上の値を残す。
  録音セッションが有効な間、録音が所有する項目は `status`、`ended_at`、`duration`、`chunks`、`expected_samples`、`actual_samples`、`gap_samples`、`events`、`capture_stats`、`audio_path`、`recording_error` とする。
- `meetings:set-tags` から録音と処理の拒否を外す。チャット実行中の拒否は残す。
- 会議一覧と会議詳細のタグ編集を録音中と処理中に有効にする。会議詳細のタグ編集はチャット実行中だけ無効にする。
- 会議のメタデータ更新とフォルダ改名を会議 ID ごとに直列化する。
  対象は `setTags`、`setPinned`、`setSummaryLanguage`、`updateTitle` とする。
- 会議索引の `refresh` と `rebuild` を 1 本のキューで直列化する。
  会議単位の `refresh` は会議 ID のキューにも並べ、改名中の会議フォルダの読み取りを避ける。
- タグ編集の可否は main の IPC で最終判定する。画面の無効化は補助とする。

## 完了条件

- [x] REQ-TAG-001 の受入基準「会議詳細と会議一覧の両方から、会議のタグを追加、削除できる」を満たす。録音中と処理中に会議一覧と会議詳細から保存でき、保存したタグが `meta.json` に残ることをテストで固定する。会議詳細は録音状態を受け取らないため、録音中も待機なしの詳細編集と同じ経路で担保する。
- [x] REQ-TAG-001 の受入基準「タグは `meta.json` に保存し、アプリを再起動しても残る」を満たす。録音中に保存したタグが、後続のチャンク保存と録音停止を経ても `meta.json` に残ることをテストで固定する。
- [x] REQ-TAG-001 の受入基準「タグの変更は、会議のタイトル、文字起こし、要約、ToDo を変更しない」を満たす。録音中のタグ保存と録音の書き込みが互いの項目を上書きしないことをテストで固定する。
- [x] 受入基準に対応しない内部の品質条件として、会議 ID ごとの直列化により、タイトル変更のフォルダ改名とタグ保存がどちらの順で重なっても両方を保存できることをテストで固定する。
- [x] 受入基準に対応しない内部の品質条件として、索引の同時更新と再構築でトランザクションが衝突しないことをテストで固定する。
- [x] 受入基準に対応しない内部の品質条件として、改名と索引更新が重なっても索引から会議が消えず、古いタイトルが残らないことをテストで固定する。
- [x] 録音中と処理中にタグ編集の入口が無効にならないことを UI テストで固定する。main の IPC がチャット実行中だけタグ変更を拒否することは `meetingTagUpdateBlock` の純関数テストで固定し、ハンドラへの配線はレビューで確認する。
- [x] `npm run typecheck`、`npm test`、`npm run build` が通る。
- [x] README、CHANGES.md、ADR を更新する。REQ-TAG-001 の受入基準は録音と処理の状態を限定していないため、PRD は変更しない。

## 解決方法

- `src/main/meeting-meta.ts` に `RecordingMetaFields`、`applyRecordingMetaFields`、`withMeetingLock` を追加する。`updateMeetingMeta` と `withMeetingLock` は共通のキュー実装を別のキー空間で使う。
- `src/main/serial-queue.ts` を追加し、`meeting-meta.ts` と `search-index.ts` の直列化を共通化する。
- `src/main/recording.ts` の録音中のメタデータ保存を `updateMeetingMeta` と `applyRecordingMetaFields` に通す。`meta.json` を読めないときは録音の状態から作り直す。
- `src/main/meetings.ts` の `setTags`、`setPinned`、`setSummaryLanguage`、`updateTitle` を `withMeetingLock` で包む。
- `src/main/search-index.ts` の `refresh` と `rebuild` をキューで直列化する。会議単位の `refresh` は `withMeetingLock` の中でも実行する。
- `src/main/index.ts` の `meetings:set-tags` から録音と処理の拒否を外し、チャット実行中の拒否だけを残す。
- `src/main/meeting-tags.ts` の拒否判定をチャット実行中だけに縮め、入力検証と拒否判定をテストする。
- `src/shared/i18n.ts` から使わなくなった「処理中はタグを変更できません。」「録音中はタグを変更できません。」を削除する。
- `src/renderer/src/App.tsx`、`MeetingTable.tsx`、`MeetingDetail.tsx` からタグ編集の無効化条件のうち録音と処理を外す。
- `tests/meeting-meta.test.ts`、`tests/serial-queue.test.ts`、`src/main/recording.test.ts`、`tests/search-index.test.ts`、`tests/meetings.test.ts`、`tests/meeting-tags.test.ts`、`src/renderer/src/App.interaction.test.tsx`、`MeetingDetail.interaction.test.tsx`、`MeetingTable.interaction.test.tsx`、`MeetingTable.test.tsx` を更新する。
- `docs/adr/0029-concurrent-meeting-meta-updates.md` を追加する。
- README と CHANGES.md を更新する。

実装後の記録: `npm run typecheck`、`npm test` (779 件)、`npm run build` が通る。録音の書き込みを録音所有の項目だけのマージに変え、会議 ID ごとの直列化と索引更新の直列化を追加した。計画との差分は、直列化を `src/main/serial-queue.ts` に共通化したこと、会議単位の索引更新を会議 ID のキューにも並べたこと、拒否判定をチャット実行中だけに縮めた `meetingTagUpdateBlock` をテスト可能な純関数として残したことである。`src/main/meetings.ts` は 1276 行で code-style の閾値を超えるため、分割を issue 0039 として起票した。
