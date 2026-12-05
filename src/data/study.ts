// M2：差し入れ・計画ノート・自由研究のテキスト（トーン：真顔のシュール）
import { BAL, type GiftId, type NoteId } from '../balance';

export interface GiftInfo {
  name: string;
  /** 効き目（数字は balance.ts から作る） */
  effect: () => string;
  flavor: string;
  /** 選んだときのトシ子さんのひとこと */
  line: string;
}

const x = (v: number) => `×${Number.isInteger(v) ? v : v.toFixed(2).replace(/0$/, '')}`;

export const GIFT_INFO: Record<GiftId, GiftInfo> = {
  mugicha: {
    name: '冷えた麦茶',
    effect: () => `ふんばり（長押し）の力 ${x(BAL.gifts.mugicha.boost)}`,
    flavor: '氷が 3つ入っている。4つめは 自分で入れる。',
    line: '麦茶、穴の中に おろしといたわよ',
  },
  ouen: {
    name: 'ユウタの応援',
    effect: () => `押していないときの力 ${x(BAL.gifts.ouen.auto)}`,
    flavor: '「がんばれー」。少し 棒読み。',
    line: 'ユウタが 応援するって。宿題は いいのかしら',
  },
  oyatsu: {
    name: 'ポチのおやつ',
    effect: () => `ポチの力 ${x(BAL.gifts.oyatsu.pochi)}`,
    flavor: 'ササミ。ポチは 目の色が かわった。',
    line: 'ポチ、おやつよ。……掘りながら 食べてる',
  },
  mushimegane: {
    name: '虫めがね',
    effect: () => `出土品の値段 ${x(BAL.gifts.mushimegane.itemValue)}、めずらしい物が出やすい`,
    flavor: 'ユウタの夏休みの友。のぞくと 土が 大きい。',
    line: 'よく見たら、いい物 かもしれないわよ',
  },
  monosashi: {
    name: '佐藤さんのものさし',
    effect: () => `土代 ${x(BAL.gifts.monosashi.soil)}`,
    flavor: '30cm。佐藤さんは これで 土を 測っていた。',
    line: '佐藤さんが「これで 測って」って',
  },
  gunte: {
    name: '新しい軍手',
    effect: () => `道具の強化が ${Math.round((1 - BAL.gifts.gunte.toolCost) * 100)}% 安い`,
    flavor: 'いぼいぼ付き。すべらない。',
    line: '軍手、新しいの 出しといたわよ',
  },
  uchiwa: {
    name: 'うちわ',
    effect: () => `岩盤の制限時間 +${BAL.gifts.uchiwa.bossTime}秒`,
    flavor: '町内会の 夏祭りのやつ。あおぐと 時間が のびる気がする。',
    line: 'あおいであげましょうか。……自分で あおいで',
  },
  katori: {
    name: '蚊取り線香',
    effect: () => `光る何かが ${x(1 / BAL.gifts.katori.shiny)}出る、おにぎりが長持ち`,
    flavor: 'けむりの先に、なにか 光っている。',
    line: '蚊取り線香、つけといたわよ。なんだか 光るのよね',
  },
};

export interface NoteInfo {
  name: string;
  /** どんな人に向いているか */
  who: string;
  /** 段 lv のときの効き目 */
  effect: (lv: number) => string;
}

const pow = (b: number, n: number) => x(Math.round(Math.pow(b, n) * 100) / 100);

export const NOTE_INFO: Record<NoteId, NoteInfo> = {
  arm: {
    name: '腕っぷし',
    who: '長押しする人に',
    effect: (lv) => `ふんばりの力 ${pow(BAL.note.arm.boost, lv)}`,
  },
  lazy: {
    name: 'ほったらかし',
    who: '放っておく人に',
    effect: (lv) => `ほっとく力 ${pow(BAL.note.lazy.auto, lv)}・ポチ ${pow(BAL.note.lazy.pochi, lv)}`,
  },
  eye: {
    name: '鑑定眼',
    who: 'お宝が好きな人に',
    effect: (lv) => `出土品 ${pow(BAL.note.eye.itemValue, lv)}・めずらしい ${pow(BAL.note.eye.rare, lv)}`,
  },
  plan: {
    name: '段取り',
    who: 'はじめを 速くしたい人に',
    effect: (lv) => `最初から道具Lv+${BAL.note.plan.startTool * lv}・土代 ${pow(BAL.note.plan.soil, lv)}`,
  },
};

export const STUDY = {
  title: 'ユウタの自由研究「うちの穴」',
  locked: '岩盤を1つ越えたら 出せる',
  confirm: '出すと、穴は 町内会が 埋め戻します。図鑑・はなまる・ノートは 残ります。道具・ポチ・お金・差し入れは なくなります。',
  /** 先生のコメント（{depth} に深さ） */
  teacher: [
    'よく掘れています。次は「なぜ掘るのか」も 書きましょう',
    '{depth}。先生の家より 深いです',
    '観察がていねいです。ミミズの絵が 上手です',
    'おじいさんに よろしく お伝えください',
    '地図記号に「穴」は ありません。でも はなまるです',
    '校長先生も 読みました。なにも 言いませんでした',
  ],
  /** 次の夏休みがはじまったとき */
  newSummer: ['穴は 町内会が 埋めてくれたわよ', 'お父さん、また 掘るの？ ……そう'],
  heroNewSummer: '……まだ、なんか ある気がする',
  /** 図鑑の地層がそろったとき */
  setDone: 'ユウタの標本箱、ひとつ いっぱいに なったわよ',
  newFind: '新発見！ 自由研究 +1点',
};

/** 差し入れを選ぶときのトシ子さん */
export const GIFT_PROMPT = 'お父さん、差し入れ。どれにする？';
