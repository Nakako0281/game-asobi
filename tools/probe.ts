// 1組のつまみで Bot を回して、目標の数字を見る（tools/tune.ts の補助）: npx tsx tools/probe.ts params.json [key=value ...]
import { readFileSync } from 'node:fs';
import { apply, measure } from './tune_core';

const p = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const kv of process.argv.slice(3)) {
  const [k, v] = kv.split('=');
  p[k] = Number(v);
}
apply(p);
const m = measure(p);
console.log(Object.entries(m).map(([k, v]) => `${k}=${Number(v).toPrecision(3)}`).join(' '));
