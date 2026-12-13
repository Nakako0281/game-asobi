// 公開用のサイトを site-dist/ に作る（GitHub Pages に出す）
//   site-dist/index.html … ゲームの一覧（site/index.html）
//   site-dist/yukio/     … コンビニは雪に埋もれました。
//   site-dist/haniwa/    … はにわ、古墳へ帰る
//   site-dist/tofu/      … 豆腐、最強をめざす
//   site-dist/horita/    … 堀田さんちの穴
//   site/assets/<path>/ にある宣伝用の画像（カード画像・アイコン）は、そのゲームのフォルダに置く
// 使い方：リポジトリの一番上で npm run site
import { execSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';

const OUT = 'site-dist';
const GAMES = [
  { dir: 'games/04_yukio', path: 'yukio' },
  { dir: 'games/03_haniwa', path: 'haniwa' },
  { dir: 'games/02_tofu', path: 'tofu' },
  { dir: 'games/01_horita-ana', path: 'horita' },
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const g of GAMES) {
  console.log(`--- ${g.dir} → ${OUT}/${g.path}/`);
  execSync(`npx tsc --noEmit -p ${g.dir}`, { stdio: 'inherit' });
  execSync(`npx vite build ${g.dir} --outDir ${process.cwd()}/${OUT}/${g.path} --emptyOutDir`, { stdio: 'inherit' });
  if (existsSync(`site/assets/${g.path}`)) cpSync(`site/assets/${g.path}`, `${OUT}/${g.path}`, { recursive: true });
}
copyFileSync('site/index.html', `${OUT}/index.html`);
console.log(`\nできた：${OUT}/`);
