// 世界のデータ：雪の下に埋まっている物、町の人、コンビニのチェーン、名字、セリフ
// 実在のチェーン名・ロゴ・入店音は使わない（架空のチェーン）

/**
 * ゾンデ棒で刺したときの手触り
 *   none：何もない（ずぼっ） / flat：平らな屋根（店かも） / gable：三角屋根（民家） / saw：のこぎり屋根（工場）
 *   metal：鉄（車・自販機） / soft：もふっ（動物） / clay：こつっ（焼き物）
 */
export type Feel = 'none' | 'flat' | 'gable' | 'saw' | 'metal' | 'soft' | 'clay';

export type ObjKind =
  | 'store' // 自分の店（2×2）
  | 'rival' // よそのコンビニ（2×2）
  | 'house' // 民家
  | 'horita' // 堀田さんの家（堀田さんとポチ）
  | 'post' // 郵便局
  | 'tofu' // 豆腐工場（2×1）
  | 'truck' // 自分の軽トラ（店の駐車場にとめたはず）
  | 'vending' // 自販機
  | 'plow' // 除雪車（運転手ごと）
  | 'deer' // エゾシカ
  | 'fox' // キタキツネ
  | 'bear' // 冬眠中のクマ
  | 'haniwa'; // 古墳へ帰る途中で埋まったはにわ

export interface Kind {
  name: string;
  feel: Feel;
  w: number;
  h: number;
  /**
   * 掘りあてたときの手がかり
   *   dir：店のある方角を教えてくれる。half は扇形の半分の角度（度）。小さいほど正確
   *   near：店のとなり（駐車場）にある
   *   none：何も教えてくれない
   */
  clue: { t: 'dir'; half: number } | { t: 'near' } | { t: 'none' };
}

export const KINDS: Record<ObjKind, Kind> = {
  store: { name: '自分の店', feel: 'flat', w: 2, h: 2, clue: { t: 'none' } },
  rival: { name: 'よその店', feel: 'flat', w: 2, h: 2, clue: { t: 'dir', half: 45 } },
  house: { name: '民家', feel: 'gable', w: 1, h: 1, clue: { t: 'dir', half: 30 } },
  horita: { name: '堀田さんの家', feel: 'gable', w: 1, h: 1, clue: { t: 'dir', half: 20 } },
  post: { name: '郵便局', feel: 'flat', w: 1, h: 1, clue: { t: 'dir', half: 12 } },
  tofu: { name: '豆腐工場', feel: 'saw', w: 2, h: 1, clue: { t: 'dir', half: 25 } },
  truck: { name: '自分の軽トラ', feel: 'metal', w: 1, h: 1, clue: { t: 'near' } },
  vending: { name: '自販機', feel: 'metal', w: 1, h: 1, clue: { t: 'none' } },
  plow: { name: '除雪車', feel: 'metal', w: 1, h: 1, clue: { t: 'dir', half: 35 } },
  deer: { name: 'エゾシカ', feel: 'soft', w: 1, h: 1, clue: { t: 'none' } },
  fox: { name: 'キタキツネ', feel: 'soft', w: 1, h: 1, clue: { t: 'none' } },
  bear: { name: 'クマ', feel: 'soft', w: 1, h: 1, clue: { t: 'none' } },
  haniwa: { name: 'はにわ', feel: 'clay', w: 1, h: 1, clue: { t: 'dir', half: 40 } },
};

/** 刺したときの手触りの名前（画面のアイコンの下に出す） */
export const FEEL_NAME: Record<Feel, string> = {
  none: 'なにもない',
  flat: 'ひらたい',
  gable: 'さんかく',
  saw: 'ぎざぎざ',
  metal: 'かたい',
  soft: 'もふっ',
  clay: 'こつっ',
};

/** 8方角（画面の上が北）。角度は x 右・y 下の向きで atan2(dy, dx) の度 */
export function dirName(deg: number): string {
  const names = ['東', '南東', '南', '南西', '西', '北西', '北', '北東'];
  const i = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return names[i];
}

/**
 * 掘りあてたときの一言。{d} は方角、{n} は名字
 * 文字は1行に収める（操作するゲームでは文章は短く：docs/lessons.md）
 */
export const LINES: Record<ObjKind, string[]> = {
  store: ['あった！'],
  rival: ['うちは しばれ堂だよ。そっちは {d} でないかい', 'よその店に用はないべさ。{d} のほう'],
  house: ['コンビニ？ {d} のほうだべ', 'あら店長。お店なら {d} だわ', '{d} でないかい。たぶん'],
  horita: ['堀田さん「コンビニ？ うちの {d} だよ」'],
  post: ['コンビニなら {d} です。まっすぐ', '郵便局です。コンビニは {d} です'],
  tofu: ['工場長「豆腐は凍った。店は {d} だ」'],
  truck: ['自分の軽トラ。店の駐車場にとめたはず'],
  vending: ['あったか〜い。…それだけ'],
  plow: ['運転手「さっき {d} で雪よけたわ」'],
  deer: ['エゾシカが寝ていた。起きて帰った'],
  fox: ['キタキツネ。目が合った'],
  bear: ['クマが冬眠している。そっと埋めもどした'],
  haniwa: ['はにわは 無言で {d} を指さした'],
};

/** 自分の店のチェーン（クビになると次のチェーンへ再就職する） */
export const CHAINS: { name: string; col: string; dark: string }[] = [
  { name: 'ほっけマート', col: '#e8743b', dark: '#a8471c' },
  { name: 'なまらストア', col: '#3f9a5a', dark: '#24653a' },
  { name: 'しろくま商店', col: '#4a7fc1', dark: '#2c5487' },
  { name: '24時間たぶん営業 ゆきんこ', col: '#c9495a', dark: '#8a2a37' },
  { name: 'つららや', col: '#8a5cc0', dark: '#5c3a85' },
];
/** よその店（ライバル）。自分のチェーンの色と見分けられる色 */
export const RIVAL = { name: 'しばれ堂', col: '#5a6470', dark: '#353c44' };

/** 店のある町（架空） */
export const TOWNS = ['根雪町', '吹雪台', 'しばれ沢', '白樺町', '雪見坂', '氷柱町', '粉雪野', 'つらら台', '雪原三条', '凍原'];

/** 名字（パートさん・町の人）。北海道に多い名字から（奥さん：50くらい用意） */
export const SURNAMES = [
  '高橋', '佐々木', '鈴木', '伊藤', '渡辺', '斎藤', '工藤', '田中', '小林', '中村',
  '山本', '吉田', '加藤', '菅原', '阿部', '千葉', '村上', '木村', '林', '山田',
  '清水', '石川', '中川', '松本', '井上', '菊地', '岩田', '大野', '小野', '後藤',
  '長谷川', '藤田', '三浦', '太田', '成田', '坂本', '今井', '西村', '桜井', '武田',
  '野村', '小松', '金子', '森', '原田', '早坂', '熊谷', '北村', '近藤', '福田',
];

/** 前の晩、パートさんが教えてくれる天気（雪の量ごと） */
/**
 * パートさんの雑談（天気と関係ない話）。雪の量の目安はアイコンでいつも出るので、一言は雑談のこともある
 * 雪が少ない日ほど雑談が多い（CHAT_ODDS。奥さん 2026-12-13：どうでもいい話をするときがあってもいい）
 */
export const CHATTER: string[] = [
  'うちの猫、また太ったんだわ',
  'きのう 町内会の新年会で、カラオケ 3曲 歌っちゃった',
  '店長、肉まんの皿、あれ洗っといたからね',
  '孫がね、ゲームばっかりしてるんだわ',
  'となりの 佐々木さん、とうとう除雪機 買ったんだって',
  'スーパーで白菜 安かったよ。1玉 98円',
  'さっき来たお客さん、半袖だったわ。若いっていいねえ',
  'おでんの大根、今日のは よーく しみてるよ',
  'ストーブの灯油、今月 高くない？',
  '店長、ほっぺ 赤いよ。ちゃんと寝てる？',
  '駅前の喫茶店、春に しまうんだって。さびしいねえ',
  'うちの人、また 車ぶつけたんだわ。雪山に',
  'テレビで 沖縄 やってたよ。28度だって',
  'あたしね、ジンギスカンは 絶対タレ派',
  'レジの横の みかん、ひとつ もらったよ',
  '息子が 東京で 彼女できたって。どんな子だべ',
];
export const CHAT_ODDS: Record<'light' | 'normal' | 'heavy', number> = { light: 0.5, normal: 0.25, heavy: 0.1 };

export const FORECAST: Record<'light' | 'normal' | 'heavy', string[]> = {
  light: ['店長、あしたは ちょっとだけ降るみたいだよ', 'あしたは 静かな夜だってさ', 'あしたは ちらちら程度だって'],
  normal: ['あした、けっこう降るってさ', '店長、あしたは ふつうに積もるって', 'テレビで あした けっこう降るって言ってたよ'],
  heavy: ['店長、あした なまら降るってよ。気ぃつけて', 'あした大雪だって。スコップ 2本 いるかもね', '今夜は ドカ雪だって。がんばって'],
};

/** 履歴書の「自己PR」（M2。種類ごと） */
export const STAFF_PR: Record<string, string> = {
  shinsotsu: '体力には自信があります！ 雪かきは はじめてです！',
  veteran: 'この道30年。雪のことなら まかせて。',
  student: 'シフトは自由がききます（2月の試験期間をのぞく）。',
  plow: '前は除雪車に乗ってました。機械があれば速いです。',
  jiichan: 'このへんのことなら、たいてい知っとるよ。',
  nazo: '……よろしくお願いします。（前職：空欄）',
};
