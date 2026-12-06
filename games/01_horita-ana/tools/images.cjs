// 宣伝用の画像を書き出す：npm run images（games/01_horita-ana で）
//   promo.html（src/promo.ts）をブラウザで開いて描き、PNG を ../../site/assets/horita/ に保存する
//   card.png（Xのカード 1200×630）、icon-512.png・icon-180.png（ホーム画面）、icon-32.png（タブ）
// ブラウザ（Playwright の Chromium）が要るので、公開のたびではなく、絵を変えたときに手で回して保存する
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const TMP = path.join(ROOT, 'node_modules', '.promo');
const OUT = path.resolve(ROOT, '../../site/assets/horita');

(async () => {
  execSync(`npx vite build --outDir ${TMP} --emptyOutDir`, {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, PROMO: '1' },
  });
  const b = await chromium.launch();
  const pg = await b.newPage();
  await pg.goto('file://' + path.join(TMP, 'promo.html'));
  await pg.waitForFunction(() => window.__promo);
  await pg.evaluate(() => window.__promo.ready);
  fs.mkdirSync(OUT, { recursive: true });
  const save = (name, url) => {
    fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
    console.log('書き出した：site/assets/horita/' + name);
  };
  save('card.png', await pg.evaluate(() => window.__promo.card()));
  for (const s of [512, 180, 32]) save(`icon-${s}.png`, await pg.evaluate((n) => window.__promo.icon(n), s));
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
