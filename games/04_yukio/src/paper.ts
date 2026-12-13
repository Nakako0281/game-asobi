// 1日の終わりの始末書の文を、部品の組み合わせで作る。間に合った日は「始末書なし」（M0.1：奥さん 2026-12-11）
// 遅れた分だけ文が重くなり、確認の判子が増える。減った売上も書く
// 原因の欄には、その朝に実際に掘りあてた物が入る。だから だれが遊んでも同じ1枚にならない（企画「なぜ人に見せたくなるのか」）
// 真顔の事務文書で、内容だけがおかしい
import { BAL, stampsOf } from './balance';
import { CHAINS, type ObjKind, RIVAL, TOWNS } from './data/world';
import { type MorningResult, type Winter, clockText, weekName } from './logic';

/** 掘りあてた外れの物が、原因の欄でどう書かれるか（「〜こと」につながる形） */
const CAUSE: Record<ObjKind, (name: string) => string> = {
  store: () => '',
  house: (n) => `${n}さんのお宅を 当店と思って掘っていた`,
  horita: () => '雪の下でも 堀田さんが穴を掘っていた',
  post: () => '郵便局を掘りあてて 道を聞いていた',
  tofu: () => '豆腐工場を掘りあてた（豆腐は凍っていた）',
  rival: () => `よその店（${RIVAL.name}）を掘りあててしまった`,
  truck: () => '自分の軽トラを掘りあてた',
  vending: () => '自販機を掘りあてて あったか〜いを買った',
  plow: () => '除雪車を 運転手ごと掘りあてた',
  deer: () => 'エゾシカが寝ていた',
  fox: () => 'キタキツネと目が合った',
  bear: () => '冬眠中のクマを 起こしかけた',
  haniwa: () => 'はにわが埋まっていた',
};

/** 反省（始末書の重さごと） */
const SORRY: Record<string, string> = {
  s1: '以後、気をつけます。',
  s2: '深く反省しております。',
  s3: '猛省しております。',
  s4: '進退について、ご判断を仰ぎます。',
  s5: '弁解の余地もございません。',
  kyugyo: 'お客様と本部に、心よりおわび申し上げます。',
};

/** 対策（始末書から。年々おかしくなるのは M1 から） */
const MEASURES = [
  'スコップを2本持って出勤します',
  '店の屋根に旗を立てて帰ります',
  '店の場所を毎晩メモします',
  '店に鈴をつけます',
  '前の晩から店の前で寝ます',
  '堀田さんに穴の掘り方を習います',
  'パートの{p}さんに起こしてもらいます',
  '雪がやむよう祈ります',
  'GPSを買います（自腹で）',
  '店の上に雪だるまを置いて目印にします',
  '町の人の話をよく聞きます',
  'ゾンデ棒を毎晩みがきます',
];

export interface PaperText {
  /** none：始末書なし（間に合った日） / shimatsu：始末書 */
  kind: 'none' | 'shimatsu';
  title: string;
  /** 日付・店の行 */
  head: string[];
  /** 本文（1行ずつ。長い行は画面で折り返す） */
  body: string[];
  /** 確認の判子の数（STAMPERS の何人目まで） */
  stamps: number;
}

/** 円の書き方（480,000円） */
export const yen = (n: number) => `${Math.round(n).toLocaleString('ja-JP')}円`;

/** 遅れの書き方（45分、2時間5分） */
export function lateText(min: number): string {
  if (min < 60) return `${min}分`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}時間${m}分` : `${h}時間`;
}

export function writePaper(r: MorningResult, part: string): PaperText {
  const shop = `${CHAINS[r.chain].name} ${TOWNS[r.town]}店`;
  const head = [`${r.year + 1}年目 ${weekName(r.week)}`, shop];
  const body: string[] = [];
  const causes: string[] = [];
  for (const w of r.wrong) {
    const c = CAUSE[w.kind](w.name);
    if (c && !causes.includes(c)) causes.push(c);
  }
  const stamps = stampsOf(r.paper);
  if (r.paper === 'none') {
    // 早く見つけても、店は定刻の 6:00 に開ける（奥さん 2026-12-13：営業した時間は時間どおりに書く）
    body.push('本日、定刻の6:00に開店し、翌1:00まで営業しました。');
    if (r.openAt < BAL.clock.open - 0.5) body.push(`店は${clockText(r.openAt)}に見つけました。`);
    if (causes.length) body.push(`なお、${causes[0]}。`);
    return { kind: 'none', title: '本日 始末書なし！', head, body, stamps };
  }
  body.push(
    r.closed
      ? '本日、当店は雪に埋もれ、翌1:00までに開店できず、臨時休業となりました。'
      : `本日、当店は雪に埋もれ、開店が${lateText(r.late)}遅れました。`,
  );
  body.push(`このため、売上が${yen(r.lost)}減りました。`);
  if (causes.length >= 2) body.push(`原因は、${causes[0]}ことと、${causes[1]}ことです。`);
  else if (causes.length === 1) body.push(`原因は、${causes[0]}ことです。`);
  else if (r.snow === 'heavy') body.push('原因は、大雪で店の場所が分からなかったことです。');
  else if (r.probes >= 3) body.push(`原因は、ゾンデ棒を${r.probes}回刺しても店が見つからなかったことです。`);
  else body.push('原因は、店の場所の見当がつかなかったことです。');
  body.push(SORRY[r.paper]);
  if (r.paper !== 's1') body.push(`今後は、${MEASURES[r.pick % MEASURES.length].replace('{p}', part)}。`);
  return { kind: 'shimatsu', title: r.closed ? '始末書（臨時休業）' : '始末書', head, body, stamps };
}

/** 定年のときの職歴の1行（共有文にも使う） */
export function careerLine(o: { stores: number; kubi: number; papers: Record<string, number> }): string {
  const years = BAL.career.endAge - BAL.career.startAge;
  const heavy = o.papers.s1 + o.papers.s2 + o.papers.s3 + o.papers.s4 + o.papers.s5 + o.papers.kyugyo;
  const kubi = o.kubi ? `${o.kubi}回クビになり、${o.stores}つのコンビニを渡り歩いた` : '一度もクビにならず、同じ店を守りぬいた';
  return `冬野雪夫、${years}年で ${kubi}。書いた始末書は ${heavy}枚。`;
}

// ---- 年度末の店長業務評価書（春の画面のあと。M0.2：奥さん 2026-12-13「一見かたい、ちゃんとした書類に。日本の会社を感じるような」）

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

/** 総合評価：定刻に開けた回数で決める。臨時休業があれば C まで、クビになった冬は D */
export function gradeOf(w: Winter): Grade {
  const n = BAL.career.weeks;
  const ok = w.papers.none;
  let g: Grade = ok >= n ? 'S' : ok >= n - 2 ? 'A' : ok >= n - 5 ? 'B' : ok >= n - 8 ? 'C' : 'D';
  if (w.papers.kyugyo > 0 && (g === 'S' || g === 'A' || g === 'B')) g = 'C';
  if ((w.kubi ?? 0) > 0) g = 'D';
  return g;
}

const REMARK: Record<Grade, string[]> = {
  S: [
    '一度の遅延もなく、雪国の店長の鑑である。本部でも話題となっており、社内報への掲載を検討している。',
    '全日、定刻どおりの開店であった。その働きぶりは、他店の模範とするに足る。',
  ],
  A: [
    '概ね良好である。来期は始末書ゼロを目標とされたい。',
    '安定した店舗運営であった。わずかな遅延についても、原因の分析を怠らぬよう求める。',
  ],
  B: [
    '可もなく不可もなし。雪は毎年降るものである。備えられたい。',
    '遅延が散見された。店舗の所在を把握する努力を、一層求める。',
  ],
  C: [
    '遅延が目立つ。本部としても看過できない。猛省を求める。',
    'お客様は雪の中でお待ちである。その意味を、よく考えられたい。',
  ],
  D: [
    '極めて遺憾である。来期に改善が見られない場合、しかるべき措置を検討する。',
    '本部として、到底容認できる内容ではない。店長としての自覚を強く求める。',
  ],
};

/** 最後に添える一言（「なお、」。かたい文の中の、ずれた一言） */
const NOTE = [
  'なお、パートの{p}さんからの評判は、大変よい。',
  'なお、軽トラックの駐車位置は、毎晩記録しておくこと。',
  'なお、堀田様より寄せられた「庭の穴」に関する件は、当社とは無関係と判断した。',
  'なお、店舗の屋根に旗を立てる件は、本部で引き続き検討する。',
  'なお、店舗前で発見された はにわ については、教育委員会に届け出済みである。',
  'なお、肉まんの売上は前年を上回った。引き続き注力されたい。',
  'なお、除雪の際は、近隣の豆腐工場の屋根を傷つけぬよう注意されたい。',
];

export interface ReviewText {
  title: string;
  grade: Grade;
  /** 本部長の所見（1文ずつ） */
  remark: string[];
  /** 日付（年度末） */
  date: string;
  company: string;
}

export function writeReview(w: Winter, part: string, pick: number): ReviewText {
  const grade = gradeOf(w);
  const year = (w.year ?? 0) + 1;
  const rs = REMARK[grade];
  const remark = [rs[pick % rs.length]];
  if ((w.kubi ?? 0) > 0) remark.unshift('前任店舗での事情は聞いている。当社においては、心機一転、励まれたい。');
  remark.push(NOTE[(pick >> 3) % NOTE.length].replace('{p}', part));
  return {
    title: `第${year}期　店長業務評価書`,
    grade,
    remark,
    date: `${year}年目　3月31日`,
    company: `株式会社${CHAINS[w.chain ?? 0].name}`,
  };
}
