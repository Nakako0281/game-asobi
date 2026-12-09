// バランスの確認レポート: npm run bot
// 腕前ごとに、ふるさとの古墳（ゴール）に帰れた割合と時刻、終わり方、距離、1回の長さ。乱数を変えた N 回ずつ
import { PLACES, placeAt, placeIdx } from '../src/data/world';
import { type Skill, median, runBot } from './bot';

const N = Number(process.env.N ?? 60);
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const kofun = PLACES[PLACES.length - 1].at;
const rate = (k: number, w: number) => `${String(Math.round((k / N) * 100)).padStart(w)}%`;

console.log(`腕前ごとの結果（${N}回）。古墳（${kofun}m）に帰れた割合と時刻（秒）、帰れなかった回もふくめた距離のまん中`);
console.log('腕前    | 長さ(秒) まん中/最長 | 距離まん中            | 帰れた | 帰れた秒 まん中/最速 | 夜明け | 見つかる | ぴたっ');
const rows: Skill[] = ['expert', 'sharp', 'normal', 'greedy', 'rough', 'timid', 'hold', 'none'];
for (const sk of rows) {
  const runs = runBot({ skill: sk, seed: 1, runs: N, maxSecs: sk === 'none' ? 30 : 1200 }).runs;
  const m = pct(
    runs.map((x) => x.dist),
    0.5,
  );
  const homes = runs.filter((x) => x.end === 'home').map((x) => x.secs);
  const hs = homes.length ? `${pct(homes, 0.5).toFixed(1).padStart(5)} / ${Math.min(...homes).toFixed(1).padStart(4)}` : '    - /    -';
  const n = (e: string) => runs.filter((x) => x.end === e).length;
  console.log(
    `${sk.padEnd(7)} | ${median(runs, (x) => x.secs).toFixed(0).padStart(8)} / ${Math.max(...runs.map((x) => x.secs)).toFixed(0).padStart(4)}   | ${(m.toFixed(0) + 'm ' + placeAt(placeIdx(m)).name).padEnd(18)} | ${rate(homes.length, 5)} | ${hs.padEnd(20)} | ${rate(n('dawn'), 5)} | ${rate(n('caught'), 7)} | ${median(runs, (x) => x.pitas)}`,
  );
}
console.log('\n場所：' + PLACES.map((p) => `${p.name}(${p.at}m)`).join(' → ') + '（ゴール）');
