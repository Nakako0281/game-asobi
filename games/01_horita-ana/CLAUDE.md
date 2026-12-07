# CLAUDE.md（『堀田さんちの穴』のルール。2026-12-05 に M3 で一度終了、2026-12-06 に archive から復活、2026-12-07 から M4、M5 で地球の裏側まで）

趣味の個人開発。広告でよく見る「稼ぐ → 強化 → ステージを進める」系のインクリメンタルゲームを、全部AIで作る。

## 必ず読むもの
- docs/00_vision.md : デザインの柱（「ちょっと押すとちょっと良いこと」「真顔のシュール」「次が見たい」）
- docs/01_research.md : 数値の根拠とタイミング目標。バランスを変えたら必ずこれと照らし合わせる
- docs/decisions.md : 決定事項。新しく決めたことは1行追記する

## 構成
- src/balance.ts : 数値と数式（ここだけ）
- src/logic.ts : ルール本体（画面・音に依存しない。Botからも動く）
- src/game.ts : 画面・入力・演出 / src/render/ : コードで描く絵 / src/audio.ts : 合成音
- src/promo.ts, promo.html, tools/images.cjs : 宣伝用の画像（Xのカード画像・アイコン）。npm run images で ../../site/assets/horita/ に書き出す
- src/data/ : 地層・出土品・セリフ・1日の流れ・回覧板の記事（news.ts）（テキスト）
- tools/bot.ts : 自動プレイBot / tests/fun.test.ts : 面白さの回帰テスト（第1章） / tests/m4.test.ts : M4（4〜6枚目の岩盤、札の予想、回覧板、セーブの引きつぎ） / tests/evo.test.ts : M4.1（堀田さんの進化） / tests/m5.test.ts : M5（7〜10枚目の岩盤、貫通、そのあとの空）
- tools/tune.ts, tune_core.ts, probe.ts : バランスの探索（目標とテストの範囲は tune_core.ts。岩盤の耐久もここで探す）
- tools/tune_m4.ts : M4 の地層（縄文・恐竜・地底湖）だけの探索。第1章の地層は動かさない
- tools/tune_m5.ts : M5 の地層（地底人の町・マントル温泉・地球の核・地球の裏側）だけの探索。6枚目までは動かさない

## ルール
- アセット（画像・音声ファイル）は使わず、すべてコードで描画・合成する（docs/03_tech_and_art.md）
- バランスの数値と数式は1か所（balance.ts）にまとめ、ゲーム本体とシミュレーターで共有する
- バランスを変えたら、自動プレイBotでタイミング目標を確認する
- ギャンブル的な演出（ニアミス、損失の追い回し）は入れない
- オーナーからプレイの感想をもらったら docs/playtest_log.md に記録する
- ドキュメントもコメントも日本語で書く
