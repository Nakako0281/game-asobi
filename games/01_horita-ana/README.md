# game-asobi

AIだけで作った、シュールな世界観のインクリメンタルゲーム（1本目。2026-12-05 に M3 で一度終了。遊んだ人に好評だったので、2026-12-06 に archive から戻して公開）。
学んだことは、リポジトリの一番上の [docs/lessons.md](../../docs/lessons.md)。

**『堀田さんちの穴』** — 定年おじさんが、理由も言わずに庭に穴を掘り続ける。

```bash
cd games/01_horita-ana   # node_modules はリポジトリの一番上のものを使う
npm run dev     # 開発サーバー
npm test        # 面白さの回帰テスト
npm run build   # dist/index.html（1ファイルで遊べる）
npm run images  # カード画像とアイコンを ../../site/assets/horita/ に書き出す（絵を変えたときだけ）
```

- 企画とビジョン: [docs/00_vision.md](docs/00_vision.md)
- 研究的根拠: [docs/01_research.md](docs/01_research.md)
- 開発体制: [docs/04_dev_process.md](docs/04_dev_process.md)
