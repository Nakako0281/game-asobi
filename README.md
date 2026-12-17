# game-asobi

AIだけで作る、シュールな世界観のゲームを何本か作っていく場所。

| # | ゲーム | 状態 | 場所 |
|---|---|---|---|
| 1 | 『堀田さんちの穴』— 定年おじさんが、理由も言わずに庭に穴を掘り続ける | M6.2（2026-12-17 空と宇宙、月がゴール。エンディングのあと 続ける・2周目・月の設備） | [games/01_horita-ana](games/01_horita-ana) |
| 2 | 『豆腐、最強をめざす』— 叩かれるほど固くなる豆腐が、硬度表のてっぺんをめざす | M2（称号・場所） | [games/02_tofu](games/02_tofu) |
| 3 | 『はにわ、古墳へ帰る』— 見張りがふり向いていない隙に、はにわが歩いて古墳へ帰る | M0.5（夜明けまでに古墳へ。堀田さんちの人たちも出る。2026-12-09 公開） | [games/03_haniwa](games/03_haniwa) |
| 4 | 『コンビニは雪に埋もれました。』— 雪に埋もれた自分のコンビニを、開店までに探して掘りあてる | M2.3（2026-12-14 公開。お給料と道具、社員、栄転、1冬6朝、バイト、冬のBGM、昇給、パートさん、定年の花束） | [games/04_yukio](games/04_yukio) |

```bash
npm install                       # 一番上で1回だけ（各ゲームはこの node_modules を使う）
cd games/02_tofu && npm test && npm run build   # dist/index.html（1ファイルで遊べる）
```

- 学んだこと: [docs/lessons.md](docs/lessons.md)
- 研究と根拠: [docs/research_base.md](docs/research_base.md)
- 決定事項: [docs/decisions.md](docs/decisions.md)
- 公開の手順: [docs/release.md](docs/release.md)
- まだ作っていない案: [docs/ideas.md](docs/ideas.md)

## 公開（GitHub Pages）
push すると `.github/workflows/pages.yml` が、堀田さん・豆腐・はにわのテストを通してから `npm run site` で `site-dist/` を作り、GitHub Pages に出す。

```bash
npm run site   # site-dist/（一覧・haniwa/・tofu/・horita/）を手元で作る
```
