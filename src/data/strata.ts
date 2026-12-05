// 地層の見た目・名前・出土品・ボス（テキストとアート用のデータ）
// 数値（深さ・硬さ・報酬）は balance.ts にある

export interface Item {
  id: string;
  name: string;
  /** 0: ふつう / 1: めずらしい / 2: レア / 3: 伝説 */
  rarity: 0 | 1 | 2 | 3;
  /** 孫のユウタの観察日記（図鑑の説明文） */
  note: string;
}

export interface BossInfo {
  name: string;
  /** 体力バーのラベル */
  hpLabel: string;
  intro: string; // トシ子さんのひとこと（登場時）
  win: string; // トシ子さんのひとこと（勝ったとき）
}

export interface StratumInfo {
  name: string;
  sub: string; // 地層に入ったときのサブタイトル
  enter: string; // トシ子さんのひとこと
  color: string;
  dark: string;
  line: string;
  decor: 'garden' | 'showa' | 'edo' | 'jomon';
  boss: BossInfo | null;
  items: Item[];
}

export const STRATA: StratumInfo[] = [
  {
    name: '庭の土',
    sub: '0m〜30m',
    enter: '',
    color: '#9a6a45',
    dark: '#7a5034',
    line: '#6a442c',
    decor: 'garden',
    boss: {
      name: '漬物石',
      hpLabel: 'かたさ',
      intro: 'あら、うちの漬物石。なんで埋まってるの',
      win: '漬物、どうしようかしら',
    },
    items: [
      { id: 'mimizu', name: 'ミミズ', rarity: 0, note: 'げんき。すぐ かえっていった。' },
      { id: 'koishi', name: '小石', rarity: 0, note: 'ふつうの石。おじいちゃんは しばらく 見ていた。' },
      { id: 'biidama', name: 'ビー玉', rarity: 0, note: '青いビー玉。のぞくと 世界がまるい。' },
      { id: 'uekibachi', name: '割れた植木鉢', rarity: 0, note: 'おばあちゃんが「あら、これ探してたの」と言った。われてるけど。' },
      { id: 'spoon', name: 'アイスの木のスプーン', rarity: 1, note: '「あたり」と書いてある。何年前のかは わからない。' },
      { id: 'ball', name: '野球のボール', rarity: 1, note: '佐藤さんの家のまどを 割ったやつ。佐藤さんは なにも言わなかった。' },
      { id: 'kyoryu', name: '恐竜のおもちゃ', rarity: 1, note: '足のうらに「のぼる」と書いてある。' },
      { id: 'yubiwa', name: '結婚指輪', rarity: 2, note: 'おばあちゃんが すこし わらった。' },
      { id: 'torii', name: '小さな鳥居', rarity: 3, note: '庭にうまっていた。いつからあるのか、だれも知らない。おじいちゃんは 手をあわせた。' },
    ],
  },
  {
    name: '昭和の層',
    sub: '30m〜100m',
    enter: 'なつかしい においがするわね',
    color: '#b5784a',
    dark: '#93603a',
    line: '#7c4f2f',
    decor: 'showa',
    boss: {
      name: 'むかしの冷蔵庫',
      hpLabel: 'がんじょうさ',
      intro: 'それ、むかしの うちの冷蔵庫じゃない？',
      win: '中身は 見ないでおきましょう',
    },
    items: [
      { id: 'oukan', name: 'サイダーのフタ', rarity: 0, note: 'ギザギザ。ふむと いたい。' },
      { id: 'gyunyu', name: '牛乳ビン', rarity: 0, note: 'からっぽ。においは かがないほうがいい。' },
      { id: 'menko', name: 'めんこ', rarity: 0, note: 'つよそうな顔の人が かいてある。' },
      { id: 'cassette', name: 'カセットテープ', rarity: 0, note: 'ラベルに「ベスト3」と書いてある。1と2はない。' },
      { id: 'kyushoku', name: '給食袋', rarity: 1, note: '名前が書いてある。「ほった のぼる」。' },
      { id: 'tv', name: 'ブラウン管テレビ', rarity: 1, note: 'たたくと うつる、とおじいちゃんが言った。うつらなかった。' },
      { id: 'game', name: 'ゲームのカセット', rarity: 2, note: 'おじいちゃんが フーッてした。' },
      { id: 'denwa', name: '黒電話', rarity: 2, note: 'ほり出したら 鳴った。だれも 出なかった。' },
      { id: 'nikki', name: 'のぼる少年の日記', rarity: 3, note: '「いつか 庭をほる」と書いてある。1966年の夏。' },
    ],
  },
  {
    name: '江戸の層',
    sub: '100m〜250m',
    enter: 'お父さん、それ 江戸よ',
    color: '#8f6a55',
    dark: '#735443',
    line: '#5e4335',
    decor: 'edo',
    boss: {
      name: '水道局の人',
      hpLabel: 'せっとく',
      intro: 'お父さん、それ 水道局の人',
      win: '話の わかる人で よかったわね',
    },
    items: [
      { id: 'kanei', name: '寛永通宝', rarity: 0, note: 'まんなかに 穴があいてる おかね。' },
      { id: 'kawara', name: '瓦のかけら', rarity: 0, note: 'むかしの屋根。' },
      { id: 'kiseru', name: 'きせる', rarity: 0, note: 'むかしの タバコ。すうところがある。' },
      { id: 'shuriken', name: '手裏剣', rarity: 0, note: 'ささるので 気をつけて。' },
      { id: 'koban', name: '小判', rarity: 1, note: 'ほんもの。佐藤さんが すぐ買った。' },
      { id: 'chonmage', name: 'ちょんまげ', rarity: 1, note: 'だれのかは わからない。おじいちゃんは かぶろうとした。おばあちゃんが とめた。' },
      { id: 'makimono', name: '巻物', rarity: 2, note: 'ひらくと「このへん ほるべからず」と書いてある。' },
      { id: 'tatefuda', name: '「埋蔵金ここじゃない」の立て札', rarity: 2, note: 'だれかが 先に来ていた。' },
      { id: 'shozo', name: '江戸の堀田さんの絵', rarity: 3, note: 'おじいちゃんに そっくりな人が、スコップを持っている。' },
    ],
  },
  {
    name: '縄文の層（試掘中）',
    sub: '250m〜　ここから先は 準備中',
    enter: 'もう よくわからないわね',
    color: '#a2643e',
    dark: '#844f30',
    line: '#6b3f26',
    decor: 'jomon',
    boss: null,
    items: [
      { id: 'doki', name: '土器のかけら', rarity: 0, note: 'なわの もようがある。' },
      { id: 'donguri', name: 'すごく古いどんぐり', rarity: 0, note: 'まだ食べられる気がする。' },
      { id: 'kaigara', name: '貝がら', rarity: 0, note: 'むかし、ここは 海だったらしい。' },
      { id: 'kokuyoseki', name: '黒曜石', rarity: 1, note: 'ピカピカ。ナイフになるらしい。' },
      { id: 'haniwa', name: 'ハニワ', rarity: 2, note: '「こんにちは」と言った。ハニワは 縄文じゃないので、まいごだと思う。' },
      { id: 'dogu', name: '土偶', rarity: 3, note: '目が大きい。じっと 見てくる。' },
    ],
  },
];

export const RARITY_NAMES = ['ふつう', 'めずらしい', 'レア', 'でんせつ'] as const;
export const RARITY_COLORS = ['#a89a86', '#5aa36b', '#4f86c6', '#d9a23a'] as const;

/** 道具の名前（段階ごと） */
export const TOOL_NAMES = ['素手', '移植ごて', 'スコップ', 'ツルハシ', '電動ドリル', '削岩機', '重機（手持ち）', 'よくわからない機械'];
/** ポチの呼び名（段階ごと） */
export const POCHI_NAMES = ['ポチ', 'ポチ（本気）', 'ポチ（安全第一）', 'ポチ（伝説）', 'ポチ（神話）', 'ポチ（概念）'];
/** 佐藤さんへの手みやげ（レベルごと） */
export const GIFTS = ['ようかん', '麦茶パック', 'すいか', 'メロン', 'いいメロン', 'すごくいいメロン', 'メロンの苗', 'メロン畑'];
