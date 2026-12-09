# タグの追加と削除を自動保存にする

- Requirements: REQ-TAG-001
- Priority: Medium
- Created: 2026-12-09
- Completed: 2026-12-09
- Model: DeepSeek V4.1 Flash
- Branch: feature/feature-tag-auto-save

## 目的

会議のタグを追加または削除した時点で保存し、保存ボタンを押す操作をなくす。

## 優先度根拠

タグは小さな編集を繰り返す情報であり、保存ボタンの押し忘れで編集が失われると、会議の分類をやり直す手間が生じる。操作を減らす効果が大きい。

## 現状

- 会議一覧と会議詳細のタグ編集には保存ボタンがある。
- タグを追加または削除しても、保存ボタンを押すまで `meta.json` に反映しない。
- 入力欄にタグを残したまま閉じると、そのタグは保存しない。

## 設計方針

- タグの追加は、Enter キーまたは「追加」ボタンで確定した時点で保存する。
- タグの削除は、削除ボタンを押した時点で保存する。
- 保存ボタンを削除し、編集を終えるための「閉じる」ボタンを置く。
- 「閉じる」を押したとき、入力欄に未確定のタグが残っていれば保存してから閉じる。
- 保存中は入力、追加、削除、閉じるを無効にし、二重保存と順序の入れ替わりを防ぐ。
- 保存に失敗したときは編集を開いたままエラーを表示する。「閉じる」を押すと保存を再試行し、成功したときだけ閉じる。
- キーボードの Enter は追加、Escape は閉じる操作として扱う。

## 完了条件

- [x] REQ-TAG-001 の受入基準「タグの追加と削除は操作した時点で保存され、保存ボタンを必要としない」を満たす。保存ボタンがなく、追加と削除の操作後に保存 API が呼ばれることを UI テストで固定する。
- [x] 入力欄にタグを残したまま「閉じる」を押すと、そのタグを保存してから閉じることを UI テストで固定する。
- [x] 保存に失敗したときは編集を閉じず、エラーを表示することをテストで固定する。
- [x] 保存中は追加、削除、閉じるを無効にし、保存が完了すると再び操作できることを UI テストで固定する。
- [x] 会議一覧と会議詳細の両方で自動保存が動作し、保存後の一覧と詳細に反映されることを UI テストで固定する。
- [x] `npm run typecheck`、`npm test`、`npm run build` が通る。
- [x] PRD、README、CHANGES.md を更新する。

## 解決方法

- `src/renderer/src/MeetingTagEditor.tsx` の保存ボタンを削除し、追加、削除、閉じるの各操作で `onSave` を呼ぶ。
- 保存中の状態と保存失敗の状態を保持し、失敗時は閉じない。
- `src/renderer/src/MeetingTable.tsx` と `src/renderer/src/MeetingDetail.tsx` の `onSave` から編集を閉じる処理を外し、`onClose` で閉じる。
- `src/renderer/src/MeetingDetail.tsx` のタグ表示にテスト用の識別子を追加する。
- `src/renderer/src/MeetingTagEditor.test.tsx`、`MeetingTable.interaction.test.tsx`、`MeetingDetail.interaction.test.tsx`、`App.interaction.test.tsx` を更新する。
- PRD、README、CHANGES.md を更新する。

実装後の記録: `npm run typecheck`、`npm test` (751 件)、`npm run build` が通る。保存ボタンを削除し、追加、削除、閉じるの各操作で保存するようにした。保存に失敗したときは編集を開いたままエラーを表示し、閉じるときに再試行する。保存中は入力と操作を無効にする。会議一覧、会議詳細、App の UI テストで、追加、削除、閉じるときの保存、保存失敗、保存中の無効化を固定した。
