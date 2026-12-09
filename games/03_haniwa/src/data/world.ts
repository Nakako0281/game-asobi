// 世界のデータ：場所と見張り（数値のつり合いは balance.ts）
import type { Pattern } from '../balance';

export type PlaceId = 'tenji' | 'roka' | 'chusha' | 'shoten' | 'koen' | 'tanbo' | 'kofun';
export type WatcherId =
  | 'keibi'
  | 'seiso'
  | 'gakugei'
  | 'omawari'
  | 'karasu'
  | 'obaachan'
  | 'sato'
  | 'pochi'
  | 'horita'
  | 'tanuki'
  | 'toshiko';

export interface Place {
  id: PlaceId;
  name: string;
  /** 場所が始まる距離（m） */
  at: number;
  /** この場所に出てくる見張りの候補（毎回この中から1人）。場所どうしで重ねない（M0.3：場所が変わったら会う人も変わる） */
  watchers: WatcherId[];
  /** 結果の1行「はにわは ○○で 見つかった」の ○○ */
  where: string;
}

export const PLACES: Place[] = [
  { id: 'tenji', name: '展示室', at: 0, watchers: ['keibi'], where: '展示室' },
  { id: 'roka', name: '廊下', at: 25, watchers: ['seiso', 'gakugei'], where: '廊下' },
  { id: 'chusha', name: '駐車場', at: 55, watchers: ['omawari', 'karasu'], where: '博物館の駐車場' },
  { id: 'shoten', name: '商店街', at: 100, watchers: ['obaachan', 'sato'], where: '商店街' },
  { id: 'koen', name: '公園', at: 145, watchers: ['pochi', 'horita'], where: '公園' },
  { id: 'tanbo', name: '田んぼ道', at: 190, watchers: ['tanuki', 'toshiko'], where: '田んぼ道' },
  // ゴール。着いたらその回はおしまい（M0.3）なので、見張りはいない
  { id: 'kofun', name: 'ふるさとの古墳', at: 230, watchers: [], where: 'ふるさとの古墳' },
];

export interface Watcher {
  id: WatcherId;
  name: string;
  /** ふり向き方の型と、その重み（見張りのくせ） */
  patterns: Partial<Record<Pattern, number>>;
  /** 見つけたときの言葉（1回目・2回目） */
  doubt: string;
}

export const WATCHERS: Record<WatcherId, Watcher> = {
  keibi: { id: 'keibi', name: '警備員', patterns: { normal: 3, stare: 1, feint: 1 }, doubt: '…気のせいか' },
  seiso: { id: 'seiso', name: '清掃のおじさん', patterns: { normal: 2, glance: 2, slow: 1 }, doubt: '…つかれてるな' },
  omawari: { id: 'omawari', name: 'おまわりさん', patterns: { quick: 2, normal: 1, double: 1 }, doubt: '…異常なし' },
  obaachan: { id: 'obaachan', name: '散歩のおばあちゃん', patterns: { slow: 2, stare: 2, feint: 1 }, doubt: '…あらまあ' },
  pochi: { id: 'pochi', name: 'ポチ', patterns: { glance: 2, quick: 2, double: 1 }, doubt: '…クゥン？' }, // 堀田さんちのポチ（1本目から。夜の散歩中）
  karasu: { id: 'karasu', name: 'カラス', patterns: { feint: 2, quick: 1, glance: 1, normal: 1 }, doubt: '…カァ？' },
  tanuki: { id: 'tanuki', name: 'たぬき', patterns: { double: 2, feint: 1, normal: 1 }, doubt: '…ポン？' },
  gakugei: { id: 'gakugei', name: '学芸員', patterns: { normal: 2, double: 1, stare: 1 }, doubt: '…まさかね' },
  // ここから3人は 堀田さんちの人たち（1本目『堀田さんちの穴』。M0.3）
  sato: { id: 'sato', name: '佐藤さん', patterns: { feint: 2, normal: 2, double: 1 }, doubt: '…いい はにわだねえ' }, // お隣さん。なんでも買う
  horita: { id: 'horita', name: '堀田さん', patterns: { stare: 3, slow: 1, normal: 1 }, doubt: '……あとで 掘ろう' }, // ポチの夜の散歩。いつも真顔
  toshiko: { id: 'toshiko', name: 'トシ子さん', patterns: { quick: 2, double: 1, normal: 2 }, doubt: 'お父さん、それ はにわ' }, // お父さんを探しに来た
};

/** 距離 d のときの場所の番号 */
export function placeIdx(d: number): number {
  let i = 0;
  for (let k = 0; k < PLACES.length; k++) if (d >= PLACES[k].at) i = k;
  return i;
}

/** 場所の番号から、場所の情報。古墳の先は「どこまでも古墳」（始まりは無限の先。絵を描くときの区切りに使う） */
export function placeAt(i: number): Place {
  if (i < PLACES.length) return PLACES[i];
  return { ...PLACES[PLACES.length - 1], at: Infinity };
}

/** 次の場所が始まる距離 */
export function nextPlaceAt(i: number): number {
  return placeAt(i + 1).at;
}
