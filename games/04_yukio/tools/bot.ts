// 自動プレイBot：前の晩 → 朝（探して掘って開店）→ 書類 を、定年（または決めた朝数）までくり返す
// 腕前（考える速さ、手がかりの使い方）を変えて、いろんなプレイヤーを再現する
// Bot が見てよいのは、画面に出ている物だけ（刺した手触り、掘りあてた物と手がかり、雪の上の物）
import { KINDS } from '../src/data/world';
import {
  type Morning,
  type MorningResult,
  type State,
  canAct,
  centerOf,
  cellXY,
  dig,
  diggable,
  drain,
  newState,
  nextWeek,
  probe,
  startMorning,
  step,
} from '../src/logic';

/**
 * 腕前
 *   think：1つ操作するまでに考える秒（平均）、sd：そのばらつき
 *   fans：証言の扇形を使う / near：軽トラ（店のとなり）を使う
 *   flags：雪の上の物を使う（'smart'：自分ののぼりと よそののぼりを見分ける、'naive'：全部自分の店だと思う、'off'：見ない）
 *   info：店の候補がこの数より多いとき、外れの家を掘って聞き込む（0 なら聞き込まない）
 *   top：候補のうち、いちばんよさそうな上位 top 個から選ぶ（多いほど雑）
 *   probes：刺すか（false なら刺さずに掘るだけ）
 */
export interface Skill {
  think: number;
  sd: number;
  fans: boolean;
  near: boolean;
  flags: 'smart' | 'naive' | 'off';
  info: number;
  top: number;
  probes: boolean;
}

export const SKILLS = {
  expert: { think: 0.55, sd: 0.15, fans: true, near: true, flags: 'smart', info: 6, top: 1, probes: true }, // とても上手な人
  sharp: { think: 0.8, sd: 0.25, fans: true, near: true, flags: 'smart', info: 8, top: 2, probes: true }, // 上手な人
  normal: { think: 1.1, sd: 0.35, fans: true, near: true, flags: 'smart', info: 10, top: 3, probes: true }, // ふつうの人
  rough: { think: 1.0, sd: 0.4, fans: false, near: false, flags: 'naive', info: 0, top: 8, probes: true }, // 雑な人（手がかりを読まずに刺していく）
  slow: { think: 2.2, sd: 0.6, fans: true, near: true, flags: 'smart', info: 8, top: 1, probes: true }, // じっくり考える人
} satisfies Record<string, Skill>;
// 偏った遊び方の人（ふつうの人から1つだけ変える）
Object.assign(SKILLS, {
  noinfo: { ...SKILLS.normal, info: 0 }, // 聞き込まない人（刺すだけ）
  digger: { ...SKILLS.normal, probes: false }, // 刺さずに掘る人
});
export type SkillId = keyof typeof SKILLS | 'noinfo' | 'digger';

/** 店の左上の候補（2×2 がはみ出さない所） */
function allSpots(m: Morning): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y <= m.gh - 2; y++) for (let x = 0; x <= m.gw - 2; x++) out.push({ x, y });
  return out;
}

const covers = (m: Morning, p: { x: number; y: number }, c: number) => {
  const { x, y } = cellXY(m, c);
  return x >= p.x && x < p.x + 2 && y >= p.y && y < p.y + 2;
};
/** c が 店（左上 p）のまわり1マスにある */
const beside = (m: Morning, p: { x: number; y: number }, c: number) => {
  const { x, y } = cellXY(m, c);
  return x >= p.x - 1 && x <= p.x + 2 && y >= p.y - 1 && y <= p.y + 2 && !covers(m, p, c);
};
const angDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** 画面に出ている手がかりから、店のありうる場所をしぼる */
export function candidates(m: Morning, sk: Skill): { x: number; y: number }[] {
  return allSpots(m).filter((p) => {
    for (let c = 0; c < m.cells.length; c++) {
      const cell = m.cells[c];
      const o = cell.obj >= 0 ? m.objs[cell.obj] : null;
      const foundOther = o && o.found && cell.obj !== m.store;
      if (covers(m, p, c)) {
        if (cell.feel && cell.feel !== 'flat') return false;
        if (foundOther) return false;
        if (cell.dug >= 1 && cell.obj < 0) return false;
      }
      if (cell.poke && sk.flags !== 'off') {
        if (cell.poke === 'rflag' && sk.flags === 'smart') continue;
        if (!beside(m, p, c)) return false;
      }
    }
    for (const o of m.objs) {
      if (!o.found || o.kind === 'store') continue;
      const cl = KINDS[o.kind].clue;
      if (cl.t === 'dir' && sk.fans) {
        const c = centerOf(o);
        const a = (Math.atan2(p.y + 1 - c.y, p.x + 1 - c.x) * 180) / Math.PI;
        if (angDiff(a, o.ang) > cl.half + 0.5) return false;
      }
      if (cl.t === 'near' && sk.near) {
        if (!beside(m, p, o.y * m.gw + o.x)) return false;
      }
    }
    return true;
  });
}

function gauss(r: () => number) {
  return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}

/** 次の操作を決める：{ probe: マス } か { dig: マス } */
export function decide(m: Morning, sk: Skill, r: () => number): { probe?: number; dig?: number } | null {
  if (m.found) return { dig: m.entrance };
  let cands = candidates(m, sk);
  // 手がかりを読みまちがえて候補がなくなったら、手がかりを使わずに考えなおす
  if (!cands.length) cands = candidates(m, { ...sk, fans: false, near: false, flags: 'off' });
  const cov = m.cells.map((_, c) => cands.filter((p) => covers(m, p, c)).length);
  const choose = (cs: number[]) => {
    cs.sort((a, b) => cov[b] - cov[a] || r() - 0.5);
    return cs[Math.floor(r() * Math.min(sk.top, cs.length))];
  };
  // 平らな屋根（店かも）で、店でありうる所を掘る
  const flats = m.cells.map((_, c) => c).filter((c) => m.cells[c].feel === 'flat' && cov[c] > 0 && diggable(m, c));
  if (flats.length) return { dig: choose(flats) };
  // 候補が多いうちは、外れの家（人がいそうな所）を掘って聞き込む
  if (sk.info > 0 && cands.length > sk.info) {
    const people = m.cells
      .map((_, c) => c)
      .filter((c) => {
        const f = m.cells[c].feel;
        return (f === 'gable' || f === 'saw' || f === 'clay' || f === 'metal') && diggable(m, c);
      });
    if (people.length) return { dig: people[Math.floor(r() * people.length)] };
  }
  const open = m.cells.map((_, c) => c).filter((c) => m.cells[c].feel === null && m.cells[c].dug < 1 && cov[c] > 0 && diggable(m, c));
  if (!open.length) {
    const any = m.cells.map((_, c) => c).filter((c) => cov[c] > 0 && diggable(m, c));
    return any.length ? { dig: choose(any) } : null;
  }
  return sk.probes ? { probe: choose(open) } : { dig: choose(open) };
}

export interface BotReport {
  results: MorningResult[];
  final: State;
}

/** mornings 朝ぶん（または定年まで）遊ぶ */
export function runBot(o: { skill: SkillId | Skill; seed?: number; mornings?: number; dt?: number }): BotReport {
  const sk: Skill = typeof o.skill === 'string' ? (SKILLS as Record<string, Skill>)[o.skill] : o.skill;
  const dt = o.dt ?? 1 / 30;
  const s = newState(o.seed ?? 1);
  const rep: BotReport = { results: [], final: s };
  let bseed = ((o.seed ?? 1) * 7919 + 13) % 2147483647;
  const r = () => (bseed = (bseed * 48271) % 2147483647) / 2147483647;
  const max = o.mornings ?? Infinity;
  while (s.phase !== 'retired' && rep.results.length < max) {
    startMorning(s);
    drain(s);
    let wait = Math.max(0.15, sk.think + gauss(r) * sk.sd);
    let digging = -1;
    while (s.phase === 'morning') {
      const m = s.m!;
      if (digging >= 0) {
        if (m.cells[digging].dug >= 1 || !diggable(m, digging)) {
          digging = -1;
          dig(s, -1, false);
          wait = Math.max(0.15, sk.think + gauss(r) * sk.sd);
        }
      } else if (canAct(s)) {
        wait -= dt;
        if (wait <= 0) {
          const a = decide(m, sk, r);
          if (a?.probe !== undefined) probe(s, a.probe);
          else if (a?.dig !== undefined) {
            digging = a.dig;
            dig(s, a.dig, true);
          }
          wait = Math.max(0.15, sk.think + gauss(r) * sk.sd);
        }
      }
      step(s, dt);
      drain(s);
    }
    rep.results.push(s.last!);
    nextWeek(s);
    drain(s);
  }
  return rep;
}

export function median<T>(xs: T[], f: (x: T) => number): number {
  const v = xs.map(f).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
}
