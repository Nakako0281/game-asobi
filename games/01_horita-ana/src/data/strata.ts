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
  decor: 'garden' | 'showa' | 'edo' | 'jomon' | 'dino' | 'lake' | 'town';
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
    name: '縄文の層',
    sub: '250m〜400m',
    enter: 'もう よくわからないわね',
    color: '#a2643e',
    dark: '#844f30',
    line: '#6b3f26',
    decor: 'jomon',
    boss: {
      name: '大きな土偶',
      hpLabel: 'にらみあい',
      intro: 'お父さん、目が 合ってるわよ',
      win: 'あら、横に どいてくれたわ',
    },
    items: [
      { id: 'doki', name: '土器のかけら', rarity: 0, note: 'なわの もようがある。' },
      { id: 'donguri', name: 'すごく古いどんぐり', rarity: 0, note: 'まだ食べられる気がする。' },
      { id: 'kaigara', name: '貝がら', rarity: 0, note: 'むかし、ここは 海だったらしい。' },
      { id: 'yajiri', name: '矢じり', rarity: 0, note: '先が とがっている。おじいちゃんは 指で さわって「いたい」と言った。' },
      { id: 'kokuyoseki', name: '黒曜石', rarity: 1, note: 'ピカピカ。ナイフになるらしい。' },
      { id: 'nawa', name: '縄文の なわ', rarity: 1, note: 'すごく古い。ほどこうとしたら、おばあちゃんに とめられた。' },
      { id: 'haniwa', name: 'ハニワ', rarity: 2, note: '「こんにちは」と言った。ハニワは 縄文じゃないので、まいごだと思う。' },
      { id: 'dogu', name: '土偶', rarity: 3, note: '目が大きい。じっと 見てくる。' },
    ],
  },
  {
    name: '恐竜の層',
    sub: '400m〜1000m',
    enter: '恐竜って、うちの庭に いたのね',
    color: '#8d7a5a',
    dark: '#6f5f45',
    line: '#5a4c37',
    decor: 'dino',
    boss: {
      name: '恐竜の骨（組み立て中）',
      hpLabel: 'くみたて',
      intro: 'お父さん、それ 骨が ちょっと 足りないわよ',
      win: '博物館の人に 電話しといたわ',
    },
    items: [
      { id: 'kyoryu_ha', name: '恐竜の歯', rarity: 0, note: 'とがっている。ポチが ほしそうに していた。' },
      { id: 'shida', name: 'シダの化石', rarity: 0, note: 'はっぱの形。むかしの はっぱは 大きい。' },
      { id: 'ammonite', name: 'アンモナイト', rarity: 0, note: 'うずまき。じっと 見ていたら、ちょっと うごいた気がする。' },
      { id: 'ashiato', name: '恐竜の足あと', rarity: 0, note: 'おじいちゃんが 足を のせてみた。ぜんぜん たりなかった。' },
      { id: 'tamago', name: '恐竜のたまご', rarity: 1, note: 'あたためると 何かが うまれそうなので、おばあちゃんが 冷蔵庫に しまった。' },
      { id: 'ikiteru', name: '生きているアンモナイト', rarity: 1, note: 'まだ 生きている。バケツに 入れた。' },
      { id: 'kohaku', name: '琥珀', rarity: 2, note: '中に 蚊が入っている。おじいちゃんは 手を ひっこめた。' },
      { id: 'tsume', name: '大きなツメ', rarity: 2, note: 'ぼくの せたけより 大きい。' },
      { id: 'scoop_kaseki', name: 'スコップを持った恐竜の化石', rarity: 3, note: 'おじいちゃんは しばらく だまって、手を あわせた。' },
    ],
  },
  {
    name: '地底湖',
    sub: '1000m〜3000m',
    enter: 'お父さん、そこ 湖よ。泳がないでね',
    color: '#4f6f78',
    dark: '#3d5961',
    line: '#2f4850',
    decor: 'lake',
    boss: {
      name: '地底ワニ（寝ているだけ）',
      hpLabel: 'ねむり',
      intro: 'お父さん、それ ワニよ。……寝てるわね',
      win: '起こさないで 通れたわね',
    },
    items: [
      { id: 'ukiwa', name: 'だれかの浮き輪', rarity: 0, note: 'まだ ふくらんでいる。名前は 書いてない。' },
      { id: 'tsurizao', name: 'つりざお', rarity: 0, note: '糸の先に ちいさな魚が ついていた。にがした。' },
      { id: 'hiraishi', name: '平たい石', rarity: 0, note: '水きりに ちょうどいい。おじいちゃんは 5回 はねさせた。' },
      { id: 'nagagutsu', name: '長ぐつ（片方）', rarity: 0, note: 'もう片方は、たぶん もっと下にある。' },
      { id: 'boat', name: 'ボート', rarity: 1, note: 'オールが 1本しかない。' },
      { id: 'menashi', name: '目のない魚', rarity: 1, note: 'くらいところに すんでいるので、目が いらないらしい。いいな。' },
      { id: 'ryugu', name: '竜宮城のパンフレット', rarity: 2, note: '「この先 3km」と書いてある。' },
      { id: 'kappa', name: 'かっぱの皿', rarity: 2, note: 'ぬれている。かわかすと よくない、と佐藤さんが言った。' },
      { id: 'bin_tegami', name: 'ビンの手紙', rarity: 3, note: '「こちら 地底人の町です。そちらは どなたですか」と書いてある。' },
    ],
  },
  {
    name: '地底人の町（試掘中）',
    sub: '3000m〜　ここから先は 準備中',
    enter: 'お父さん、町が あるわよ。……回覧板、まわってくるかしら',
    color: '#6b5e74',
    dark: '#554a5d',
    line: '#443b4b',
    decor: 'town',
    boss: null,
    items: [
      { id: 'chitei_kairan', name: '地底の回覧板', rarity: 0, note: '「地上で 穴をほっている人がいます。気をつけましょう」と書いてある。' },
      { id: 'receipt', name: '地底コンビニのレシート', rarity: 0, note: '「もやし 1袋」。' },
      { id: 'gomi_cal', name: 'ゴミ出しの カレンダー', rarity: 0, note: '燃えるゴミは 火曜日。こっちも 同じだ。' },
      { id: 'kippu', name: '地底の きっぷ', rarity: 1, note: '「地上ゆき」は ない。' },
      { id: 'kaiinsho', name: '町内会の 会員証', rarity: 1, note: 'おじいちゃんの名前が、もう 書いてあった。' },
      { id: 'manju', name: '地底まんじゅう', rarity: 2, note: 'しずかな味。佐藤さんが ひとつ食べて、もうひとつ 買った。' },
      { id: 'hyosatsu', name: '地底の 堀田さんの表札', rarity: 3, note: '「堀田」と書いてある。となりは「佐藤」。' },
    ],
  },
];

export const RARITY_NAMES = ['ふつう', 'めずらしい', 'レア', 'でんせつ'] as const;
export const RARITY_COLORS = ['#a89a86', '#5aa36b', '#4f86c6', '#d9a23a'] as const;

/** 道具の名前（段階ごと） */
export const TOOL_NAMES = ['素手', '移植ごて', 'スコップ', 'ツルハシ', '電動ドリル', '削岩機', '重機（手持ち）', 'よくわからない機械', 'シールドマシン（手持ち）', 'ロケット（下向き）', '金のスコップ'];
/** ポチの呼び名（段階ごと） */
export const POCHI_NAMES = ['ポチ', 'ポチ（本気）', 'ポチ（安全第一）', 'ポチ（伝説）', 'ポチ（神話）', 'ポチ（概念）', 'ポチ（地底でも人気）', 'ポチ（町内会長）'];
