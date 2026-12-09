// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// M0：芯だけの版。押している間だけ歩き、はなすと止まる。見張りがふり向いている間に動いていたら見つかる
// 強化はない。毎回同じはにわ・同じ条件で始まり、点数は歩いた距離（＝腕前だけ）

/**
 * ふり向き方の型
 *   normal：ふつう / quick：前ぶれが短い / slow：前ぶれが長い
 *   feint：前ぶれだけで、ふり向かない / stare：長く見る / glance：ちらっと見てすぐ戻る
 *   double：2度見（戻ったあとも「？」が残って、すぐもう一度ふり向く）
 */
export type Pattern = 'normal' | 'quick' | 'slow' | 'feint' | 'stare' | 'glance' | 'double';

export const BAL = {
  // はにわの歩き方（m と 秒）
  //   押している間：速さが top に近づいていく（v += (top - v) × dt / tau）。押しつづけるほど速い
  //   はなしたあと：brake で減っていく。速いほど止まるまで長い（いちばん速いと 9 / 24 = 0.38秒）
  //   start：押した瞬間に出る速さ（1歩目）
  walk: { top: 9, tau: 1.0, brake: 24, start: 0.8 },

  // ふり向いて見ている間に、この速さより速く動いていたら見つかる（止まりきる直前のゆれは許す）
  seenSpeed: 0.3,
  // 一晩の長さ（秒）。夜明けになると、はにわは その場で はにわに戻って、その回はおしまい（M0.2）
  //   速く歩くほど遠くへ行ける。慎重すぎると夜明けまでに進めない（速さのリスクに、リターンをつける）
  night: 75,
  // 見つかってもよい回数。この回数目で「はにわが 歩いてる！」となって、その回はおしまい
  strikes: 3,
  // ふり向く直前（ふり向き終わる前の この秒数以内）に止まれたら「ぴたっ」
  pitaWindow: 0.3,

  // 見張りの動き（秒）
  watch: {
    // 前ぶれ（ふきだしが満ちる時間）。型ごとの倍率をかける
    cue: 0.77, // M0.4：0.7 → 0.77（オーナー「メーターが速すぎる」。10%ゆっくり）
    // ふり向く動き（この間はまだ見えていない）
    turn: 0.2,
    // 見ている時間
    look: [0.9, 1.5] as [number, number],
    // 背中を向けて歩いている時間（この範囲でランダム）
    away: [1.4, 3.4] as [number, number],
    // 見つけたあと、じっと見ている時間（このあいだ、はにわは固まっている）
    caughtLook: 1.4,
    // 新しい見張りが出てきてから、最初にふり向けるまで
    enter: 1.6,
    // 2度見：戻ってから、もう一度ふり向くまで「？」が残る時間と、2回目の前ぶれ
    susTime: 0.6,
    doubleCue: 0.385, // M0.4：0.35 → 0.385
  },
  // 型ごとの倍率（cue：前ぶれ / look：見る時間）
  pattern: {
    // すばやい型（M0.5：0.55 → 0.75。どこでも min 秒より短くしない。前ぶれ＋ふり向く 0.2秒で、
    //   ふつうの人の反応 約0.3秒＋止まりきるまで 約0.27秒（6.5m/秒）に届く。見てから止まれる速さにする）
    quick: { cue: 0.75, min: 0.35 },
    slow: { cue: 1.5 },
    stare: { look: 2.4 },
    glance: { look: 0.35 },
  },

  // 進むほど むずかしくなる。場所の番号 p（0から）で
  //   前ぶれ × max(cueMin, 1 - cueStep × p)、背中を向けている時間 × max(awayMin, 1 - awayStep × p)
  //   M0.3 から古墳がゴール（エンドレスはなくした）。cueMin・awayMin は田んぼ道（p = 5）までは効かない
  hard: { cueStep: 0.09, cueMin: 0.3, awayStep: 0.07, awayMin: 0.4 },
};

/** 場所 p での、前ぶれと背中を向けている時間の倍率 */
export function hardAt(p: number): { cue: number; away: number } {
  const h = BAL.hard;
  return { cue: Math.max(h.cueMin, 1 - h.cueStep * p), away: Math.max(h.awayMin, 1 - h.awayStep * p) };
}

/** 速さ v から止まりきるまでの秒数 */
export function stopTime(v: number): number {
  return v / BAL.walk.brake;
}
