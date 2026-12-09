# 公開（リリース）の定型作業

ゲームを GitHub Pages に出すときは、毎回この順にやる。**サムネ（Xのカード画像）とアイコンは、公開のたびに必ず作る**（2026-12-09 オーナー。堀田さん・豆腐・はにわと同じ形）。

- いつやるか：オーナーが「公開して」と言ったとき。公開済みのゲームでも、見た目や遊びが大きく変わったら、カード画像とアイコンを作り直す。
- 公開先：https://nakako0281.github.io/game-asobi/ （一覧）と、ゲームごとの https://nakako0281.github.io/game-asobi/<path>/
- `<path>` はサイトでのフォルダ名（horita・tofu・haniwa）。

## 1. 中身を確かめる
- `npm test`（面白さの回帰テスト）と `npm run bot`（タイミング目標）が通っている。
- ブラウザのスマホ幅（375×812）で、タイトル → 遊ぶ → 結果 → もう一回 まで通る。コンソールにエラーがない。

## 2. サムネ（カード画像）とアイコンを作る
ゲームの描画コードで描いて PNG に書き出す（画像ファイルを手で作らない。アセットを使わないルールのまま）。ひな形は、いちばん新しい games/03_haniwa をコピーする。

| ファイル | 中身 |
|---|---|
| src/promo.ts | `card()`（1200×630）と `icon(size)`（512 で描いて 180・32 に縮める）。`window.__promo = { ready, card, icon }` |
| promo.html | src/promo.ts を読むだけのページ（ゲームには入らない） |
| tools/images.cjs | promo.html をブラウザで開いて、PNG を site/assets/`<path>`/ に保存する |
| vite.config.ts | `PROMO=1` のとき promo.html をビルドする |
| package.json | `"images": "node tools/images.cjs"` |

- **カード画像**：タイトル（Klee One、こい縁取り）＋ゲームの芯が一目で分かる場面＋一言。ゲームの絵を 2〜3倍にして描く（小さいとXのタイムラインで見えない）。
  - 例：堀田さん＝穴を掘る堀田さん、豆腐＝ハンマーが落ちてくる直前の豆腐、はにわ＝ライトを当てられて変な格好で固まったはにわ。
- **アイコン**：キャラの顔や形だけ。背景はこい色で、32px に縮めても形が分かるか見る。
- 書き出し方：
  ```bash
  npm i --no-save playwright        # 一番上で。package.json には入れない（使うときだけ）
  cd games/<フォルダ> && npm run images   # site/assets/<path>/ に card.png・icon-512/180/32.png
  ```
  Playwright の Chromium が入っていなければ、PC に入っている Chrome を使う（tools/images.cjs の `channel: 'chrome'`）。
- 目で確かめる：`npm run dev` で `promo.html#show` を開くと、描いた画像が並ぶ。書き出した card.png も開いて見る。

## 3. ゲームの index.html
- `description`、`og:title`・`og:description`・`og:url`・`og:image`（＋`og:image:width` 1200・`og:image:height` 630）、`twitter:card`（summary_large_image）
- `<link rel="icon" href="./icon-32.png">` と `<link rel="apple-touch-icon" href="./icon-180.png">`
- 共有ボタンの文に、公開先の URL が入るか（アーティファクトや localhost では入れない作りになっている）。

## 4. サイトに足す
- site/build.mjs の `GAMES` に `{ dir, path }` を足す（site/assets/`<path>`/ の画像は自動で横に置かれる）。
- site/index.html の一覧：新しいゲームを一番上に。「あたらしい」の札は新しいゲームだけにして、前のゲームの札は別の言葉にする。一覧の `og:image`・`og:description` も新しいゲームに合わせる。
- .github/workflows/pages.yml にそのゲームのテストを足す（一番上の package.json に `<名前>:test`）。テストが1本でも落ちたら公開しなおさない。

## 5. ドキュメント
- README.md の表の「状態」、CLAUDE.md の構成の行（「まだ公開しない」を消す）
- docs/decisions.md と、ゲームの docs/decisions.md に1行ずつ
- ゲームの docs/playtest_log.md に「公開した」ことと、そのときのオーナーの一言

## 6. 手元でサイトを作って見る
```bash
npm run site   # site-dist/
```
site-dist を静的に開いて（例：`npx vite preview --outDir site-dist`）、一覧・ゲーム・`<path>/card.png` が出るかを見る。

## 7. コミットして push
- 公開用のブランチ `claude/tender-mccarthy-mfcsx1` に push すると、pages.yml がテストを通してから公開しなおす。
- この PC に git の作者が設定されていないときは、これまでと同じ作者で：`git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit ...`

## 8. 公開先を確かめる
- `https://nakako0281.github.io/game-asobi/<path>/` と `.../<path>/card.png` が 200 を返す。中身が最新か（新しく足した言葉が入っているか）。
- 反映には1〜数分かかる。
