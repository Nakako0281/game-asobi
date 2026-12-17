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
  decor: 'garden' | 'showa' | 'edo' | 'jomon' | 'dino' | 'lake' | 'town' | 'steam' | 'core' | 'ura' | 'sky' | 'space';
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
    name: '地底人の町',
    sub: '3km〜10km',
    enter: 'お父さん、町が あるわよ。……回覧板、まわってくるかしら',
    color: '#6b5e74',
    dark: '#554a5d',
    line: '#443b4b',
    decor: 'town',
    boss: {
      name: '町内会の会議（長い）',
      hpLabel: '議題',
      intro: 'お父さん、会議に 出てるわよ。……議題が 多いわね',
      win: '会議、終わったのね。決まったことは ないみたい',
    },
    items: [
      { id: 'chitei_kairan', name: '地底の回覧板', rarity: 0, note: '「地上で 穴をほっている人がいます。気をつけましょう」と書いてある。' },
      { id: 'receipt', name: '地底コンビニのレシート', rarity: 0, note: '「もやし 1袋」。' },
      { id: 'gomi_cal', name: 'ゴミ出しの カレンダー', rarity: 0, note: '燃えるゴミは 火曜日。こっちも 同じだ。' },
      { id: 'kippu', name: '地底の きっぷ', rarity: 1, note: '「地上ゆき」は ない。' },
      { id: 'kaiinsho', name: '町内会の 会員証', rarity: 1, note: 'おじいちゃんの名前が、もう 書いてあった。' },
      { id: 'manju', name: '地底まんじゅう', rarity: 2, note: 'しずかな味。佐藤さんが ひとつ食べて、もうひとつ 買った。' },
      { id: 'hyosatsu', name: '地底の 堀田さんの表札', rarity: 3, note: '「堀田」と書いてある。となりは「佐藤」。' },
      { id: 'gijiroku', name: '会議の議事録', rarity: 1, note: '3時間ぶん。「つづきは 来週」で終わっている。' },
    ],
  },
  // ---- M5：マントル温泉 → 地球の核 → 地球の裏側 → （貫通）→ 空（ブラジル側）
  {
    name: 'マントル温泉',
    sub: '10km〜100km',
    enter: 'お父さん、あったかいわね。……タオル、持っていく？',
    color: '#b8553a',
    dark: '#963f29',
    line: '#7a321f',
    decor: 'steam',
    boss: {
      name: 'のぼせ',
      hpLabel: 'ゆだり',
      intro: 'お父さん、顔が 赤いわよ。……のぼせたわね',
      win: '水、飲んだのね。えらいわ',
    },
    items: [
      { id: 'onsen_manju', name: '温泉まんじゅう', rarity: 0, note: 'あたたかい。マントルで ふかしてある。' },
      { id: 'taoru', name: '頭にのせるタオル', rarity: 0, note: 'たたんである。だれかが 置いていった。' },
      { id: 'oke', name: '黄色い湯おけ', rarity: 0, note: '底に 字が書いてある。読めない。' },
      { id: 'onsen_tamago', name: 'マントル卵', rarity: 1, note: '黄身まで かたい。佐藤さんは 塩をかけた。' },
      { id: 'fruit_gyunyu', name: 'フルーツ牛乳のびん', rarity: 1, note: 'ふたが まだ ついている。冷えていない。' },
      { id: 'noren', name: '「ゆ」の のれん', rarity: 1, note: 'くぐると、また 穴だった。' },
      { id: 'kaisuken', name: '回数券（のこり1枚）', rarity: 2, note: '有効期限は「地球が冷えるまで」。' },
      { id: 'magma_ishi', name: 'まだ あたたかい石', rarity: 3, note: 'カイロの かわりに なる。おばあちゃんが 持っていった。' },
    ],
  },
  {
    name: '地球の核',
    sub: '100km〜6,371km',
    enter: 'お父さん、まぶしいわね。……ここ、どなたかの お宅？',
    color: '#d9832a',
    dark: '#b8661a',
    line: '#8f4e14',
    decor: 'core',
    boss: {
      name: '地球の大家さん',
      hpLabel: 'お話',
      intro: 'お父さん、大家さんよ。ごあいさつ してね',
      win: '大家さん、「どうぞ」って。お茶まで いただいたわ',
    },
    items: [
      { id: 'yunomi', name: '大家さんの湯のみ', rarity: 1, note: 'まだ あたたかい。お茶は ぬるめ。' },
      { id: 'yachin', name: '家賃の通帳', rarity: 0, note: '最後の記帳は 46億年前。' },
      { id: 'kagi', name: '地球の合いかぎ', rarity: 2, note: 'どこの かぎかは わからない。たぶん 地球。' },
      { id: 'kairanban_core', name: 'いちばん古い回覧板', rarity: 0, note: '「火山の噴火に 気をつけましょう」。' },
      { id: 'zabuton', name: 'ふかふかの座布団', rarity: 0, note: '大家さんの。すわらなかった。' },
      { id: 'tetsu', name: '鉄のかたまり', rarity: 0, note: 'とても重い。佐藤さんは 重さで 値段をつけた。' },
      { id: 'jishaku', name: 'ものすごい磁石', rarity: 1, note: 'スコップが くっついて はなれない。' },
      { id: 'keiyakusho', name: '地球の賃貸契約書', rarity: 3, note: '借りている人の欄に「人類」と書いてある。' },
    ],
  },
  {
    name: '地球の裏側',
    sub: '6,371km〜12,742km　ここから 上り',
    enter: 'お父さん、ここから 上りよ。……どっちが 上かしら',
    color: '#9a7a4a',
    dark: '#7f6338',
    line: '#634c2a',
    decor: 'ura',
    boss: {
      name: 'さいごの地面（ブラジル側）',
      hpLabel: 'のこり',
      intro: 'お父さん、上から 音楽が 聞こえるわ',
      win: 'お父さん、明るいわよ',
    },
    items: [
      { id: 'sandal', name: 'ビーチサンダル', rarity: 0, note: '片方だけ。サイズは 堀田さんと 同じ。' },
      { id: 'brazil_tsuchi', name: 'ブラジルの土', rarity: 0, note: '庭の土と、あまり 変わらない。' },
      { id: 'coffee', name: 'コーヒー豆', rarity: 0, note: 'いい においがする。おばあちゃんが ひいた。' },
      { id: 'soccer_ball', name: 'サッカーボール', rarity: 1, note: 'だれかが 地面の下に けった。' },
      { id: 'sakasa_kairan', name: 'さかさまの回覧板', rarity: 1, note: '字も さかさま。内容は「ゴミ出しは 火曜日」。' },
      { id: 'hagaki', name: '地球の裏からの はがき', rarity: 2, note: '「そちらは 夜ですか」。こっちは 夕方だった。' },
      { id: 'hotta_br', name: 'ホッタさんの写真', rarity: 3, note: 'ブラジルにも 庭に穴をほる人が いるらしい。真顔。' },
    ],
  },
  // ---- M6：空（ブラジル上空100km まで）→ 宇宙（月まで）。さいごの岩盤は 月の地面
  {
    name: '空（ブラジル側）',
    sub: '12,742km〜12,842km　ここから 空を 掘る',
    enter: 'お父さん、空よ。……空も 掘れるのね',
    color: '#8ec5e8',
    dark: '#6fa9d0',
    line: '#5a90b8',
    decor: 'sky',
    boss: {
      name: 'かみなり様（おへそを 見ている）',
      hpLabel: 'ごきげん',
      intro: 'お父さん、かみなり様よ。おへそ、しまって',
      win: 'かみなり様、太鼓を 1つ くれたわ。いらないけど',
    },
    items: [
      { id: 'hane', name: '鳥の羽', rarity: 0, note: '白い。どの鳥のかは わからない。' },
      { id: 'fusen', name: 'だれかの風船', rarity: 0, note: 'まだ ういている。ひもを 柱に むすんだ。' },
      { id: 'hikokigumo', name: '飛行機雲のはし', rarity: 0, note: 'つまむと すこし のびた。' },
      { id: 'kumo', name: 'ちいさな雲', rarity: 1, note: 'さわると つめたい。図鑑に はさめなかった。' },
      { id: 'kinaishoku', name: '機内食のプリン', rarity: 1, note: 'スプーンつき。佐藤さんは 買わなかった。' },
      { id: 'tako', name: 'たこあげの たこ', rarity: 2, note: '糸の先は ブラジルの こどもに つながっていた。' },
      { id: 'kaminari_pants', name: 'とら柄のパンツ', rarity: 2, note: '雲に ほしてあった。おばあちゃんが たたんで 返しに行った。' },
      { id: 'tsuki_ishi', name: '月の石（たぶん）', rarity: 3, note: '佐藤さんは「たぶん」の分だけ 安く買った。' },
    ],
  },
  {
    name: '宇宙',
    sub: '12,842km〜　月まで 37万6千km',
    enter: 'お父さん、まっくらね。……ヘルメット、かぶっていきなさい',
    color: '#1f2a4a',
    dark: '#161e38',
    line: '#2c3a62',
    decor: 'space',
    boss: {
      name: '月の地面',
      hpLabel: 'のこり',
      intro: 'お父さん、月よ。……ほんとに 着いちゃうのね',
      win: 'お父さん、だれか いるわよ',
    },
    items: [
      { id: 'neji', name: '人工衛星のネジ', rarity: 0, note: 'ネジが 1本 たりない 衛星が、どこかに ある。' },
      { id: 'chiri', name: '宇宙のちり', rarity: 0, note: 'きらきらしている。ちりとりで あつめた。' },
      { id: 'nagareboshi', name: 'ちいさな流れ星', rarity: 0, note: '願いごとを 3回 言うまえに、ポケットに 入れた。' },
      { id: 'uchu_curry', name: '宇宙食のカレー', rarity: 0, note: 'チューブに 入っている。ごはんは ない。' },
      { id: 'sentakumono', name: 'くつした（ういている）', rarity: 1, note: '片方だけ。もう片方は 地底湖の 長ぐつと いっしょかもしれない。' },
      { id: 'uchu_kairan', name: '宇宙の回覧板', rarity: 1, note: '「月で もちつき大会が あります。どなたでも」と書いてある。' },
      { id: 'maigo_eisei', name: 'まいごの人工衛星', rarity: 2, note: 'ずっと 何か 言っている。何語かは わからない。うなずいておいた。' },
      { id: 'kine', name: 'きね', rarity: 2, note: '月のほうから 飛んできた。もちが ついている。' },
      { id: 'chikyu_shashin', name: '地球の写真', rarity: 3, note: '青い。日本のところに 小さな 点がある。うちの穴だ。' },
    ],
  },
];

export const RARITY_NAMES = ['ふつう', 'めずらしい', 'レア', 'でんせつ'] as const;
export const RARITY_COLORS = ['#a89a86', '#5aa36b', '#4f86c6', '#d9a23a'] as const;

/** 道具の名前（段階ごと） */
export const TOOL_NAMES = ['素手', '移植ごて', 'スコップ', 'ツルハシ', '電動ドリル', '削岩機', '重機（手持ち）', 'よくわからない機械', 'シールドマシン（手持ち）', 'ロケット（下向き）', '金のスコップ', 'マントル用おたま', 'ドリル（地球用）', 'なにか（とがっている）', '雲かき', 'スコップ（宇宙用）'];
/** ポチの呼び名（段階ごと） */
export const POCHI_NAMES = ['ポチ', 'ポチ（本気）', 'ポチ（安全第一）', 'ポチ（伝説）', 'ポチ（神話）', 'ポチ（概念）', 'ポチ（地底でも人気）', 'ポチ（町内会長）', 'ポチ（温泉通）', 'ポチ（大家さんの犬）', 'ポチ（ブラジルでも ポチ）', 'ポチ（雲の上）', 'ポチ（無重力）'];
