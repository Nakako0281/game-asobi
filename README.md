# game-asobi

AIだけで作る、シュールな世界観のゲームを何本か作っていく場所。

| # | ゲーム | 状態 | 場所 |
|---|---|---|---|
| 1 | 『堀田さんちの穴』— 定年おじさんが、理由も言わずに庭に穴を掘り続ける | 2026-12-05 M3で終了 | [archive/01_horita-ana](archive/01_horita-ana) |
| 2 | 『豆腐、最強をめざす』— 叩かれるほど固くなる豆腐が、硬度表のてっぺんをめざす | M1（強化なし・腕前だけ） | [games/02_tofu](games/02_tofu) |

```bash
npm install                       # 一番上で1回だけ（各ゲームはこの node_modules を使う）
cd games/02_tofu && npm test && npm run build   # dist/index.html（1ファイルで遊べる）
```

- 学んだこと: [docs/lessons.md](docs/lessons.md)
- 研究と根拠: [docs/research_base.md](docs/research_base.md)
- 決定事項: [docs/decisions.md](docs/decisions.md)
