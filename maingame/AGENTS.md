# maingame の開発ルール

パスはこのファイルがある `maingame/` を基準にします。

## シーンと共通データ

- `src/Scene/` は画面・操作・遷移を担当します。音ゲーの選曲、譜面、判定、スコア、報酬抽選、演出、1プレイ分の一時状態もここに置きます。
- 魚カードは `src/cards/cards.ts` を管理元とし、`FishId`（`packId` と `fishId`）で参照します。既存の `Fish` と `SuperFish` を利用します。レベル0は未所持、初回取得はレベル1、重複取得は1レベル加算です。
- 飼育状態は共有の `AquariumManager` が管理します。シーンは `SaveDataManager` が公開する `aquariumView` で水槽を参照し、永続化を伴う操作には同モジュールの操作APIを使います。音ゲーのバフ集計・進化用プレイ回数・全滅処理は全水槽が対象です。進化用プレイ回数はクリア時に加算します。
- コイン残高は `src/coin/coin.ts` の `getCoins()` で参照します。未開封パックは `packId` と確定枠で管理し、合計は内訳から算出します。
- 永続化する報酬付与・消費には `src/SaveDataManager/saveDataManager.ts` の公開APIを使います。音ゲー報酬には `grantRewards()`、単独の魚付与には `grantFish()`、コイン消費には `spendCoins()` を使います。パック在庫は `getUnopenedPackCount()`、`getTotalUnopenedPacks()`、`addUnopenedPacks()`、`consumeUnopenedPacks()` を使います。`src/coin/coin.ts` の更新系API（`addCoins()` / `consumeCoins()` / `setCoins()`）や `src/cards/getCard.ts` の `acquireFish()` はメモリ更新のみで永続化されないため、シーンから直接呼ばないでください。
- 生息環境・バフ名の日本語ラベルは `src/fishData/fishLabels.ts`（`HABITAT_LABELS` / `BUFF_LABELS`）、カード描画・効果文生成は `src/cards/cardAssets.ts`（`renderFishCardHtml()` / `formatFishEffects()`）を共有利用し、シーン内に重複定義しないでください。
- シーン内に魚情報、所持状態、共有残高、共有在庫の別管理を追加しないでください。共通層の `Aquarium/`、`cards/`、`coin/`、`fishData/`、`SaveData/`、`SaveDataManager/` から `Scene/` への依存を追加しないでください。
- 音量とミュートは `src/settings/audioSettings.ts` を共有利用します。`settings/` から `Scene/` への依存も追加しないでください。
- 共有セーブの初期化には `resetSaveData()`、パック開封時の在庫消費と魚付与には `openPackRewards()` を使います。

## 担当範囲をまたぐ変更

- 実装前に既存の共通APIと呼び出し元を確認します。共通APIの変更が必要な場合は、対象ファイル・理由・影響するシーンを共有し、依頼の範囲内で最小限の変更にとどめます。
- 編集できない場合は、依頼で指定された担当範囲と実行環境の書き込み制限を区別し、対象パスと確認できた理由を報告します。シーン内に代替の共通データ管理を作らず、必要な変更を共通層の担当者へ引き継ぎます。
- 未確定のカードやゲーム仕様は独断で追加・変更しません。報酬確定の二重付与防止と、既存保存データの扱いを維持します。
- TypeScriptや画面処理の変更後は、このディレクトリで `npm run build` を実行し、影響するシーンと共有データの読み書きを確認します。
