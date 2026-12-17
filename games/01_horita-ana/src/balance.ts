// バランスの数値と数式は、すべてこのファイルに置く。
// ゲーム本体（logic.ts）と自動プレイBot（tools/bot.ts）の両方がここを使う。
// 数値を変えたら `npm test`（面白さの回帰テスト）と `npm run bot` で確認すること。
// 根拠と目標値: docs/01_research.md

export const BAL = {
  // M3：1日 = 1回の挑戦。毎朝、穴は町内会に埋め戻されていて、地表（0m）から掘る
  start: { depth: 0, money: 0 },

  // 体力（水筒）：掘っているあいだ毎秒1減る。0になったら その日はおしまい（ゲームオーバー。お金と強化は残る）
  // 体力 = base + perLv × Lv。強化の値段 = cost0 × costR^Lv。tierEvery Lv ごとに入れ物が大きくなる（見た目だけ）
  // M4：maxLv で打ち止め。1日は 約100秒（第1章クリアのころの長さ）で止まる。M3 は体力が伸びつづけ、クリア後は1日が400秒になっていた
  //   28 は「M3 の人が第1章クリアまでに買う 26〜27 より上」：最初の30分は M3 のまま（下げると第1章の岩盤の手ごたえが変わる）
  bottle: { base: 19, perLv: 3, cost0: 90, costR: 1.66, tierEvery: 5, maxLv: 28 },

  // 地層（ステージ）の硬さ H と土代 M のカーブを決めるつまみ。
  //   地層の中では、上端→下端で H が F 倍、M が G 倍になる
  //   強化（10Lvごとの大きな倍率）が F を十分に上回るようにして、岩盤の前では入ったときの8倍以上の速さで掘れるようにする（tests/fun.test.ts）
  //   次の地層に入ると H が J 倍、M が K 倍に一気に上がる（ノコギリ型：境目でまた硬くなる）
  //   M0 の反省：F を大きくして力の伸びに硬さを合わせると、何度強化しても「1振り数cm」のままで、強くなった実感がなかった
  //   値は tools/tune.ts の探索結果を丸めたもの（2026-12-05 M3：1日の挑戦と庭の設備こみで探し直し）
  //   M4：縄文・恐竜・地底湖のぶん（4〜6番目）を tools/tune_m4.ts で探して足した。最初の3つ（M3 で好評だった約30分）は変えていない
  //   G は F^0.386（M3 の探索で決まった gamma）
  curve: {
    h0: 135,
    m0: 100,
    // 4〜6番目（縄文・恐竜・地底湖）は tools/tune_m4.ts が探した値（M4.1：進化で掘る力が3日に1回 2倍になるぶん、硬い）。G は F^0.386（M3 と同じ「硬さと土代の関係」）
    // 7〜10番目（地底人の町・マントル温泉・地球の核・地球の裏側）は tools/tune_m5.ts が探した値（M5）。岩盤の耐久は1枚ずつ合わせてから探した
    // 11〜12番目（空・宇宙）は tools/tune_m6.ts が探した値（M6）。10番目の J・K（空に入るときの段差）も M6 で探し直した
    //   M5 までは 空が底なしで、gEnd・qEnd（6,371km で硬さ100倍・土代250倍）で伸ばしていた
    F: [28, 3.7, 6.5, 16.3, 60, 12.1, 23.4, 6.37, 20.3, 10.6, 2.558, 2.874],
    G: [3.619, 1.657, 2.06, 2.937, 4.857, 2.618, 3.377, 2.044, 3.197, 2.487, 1.4366, 1.5034],
    J: [3.75, 2.86, 12.1, 3.6, 8.5, 8.5, 6.52, 7.12, 23.2, 13.75, 10.74],
    K: [1.04, 49, 35, 23, 73, 73, 31.1, 102, 218, 11.63, 108],
  },

  // 地層の深さ。bottom に着くと岩盤ボス。bossMeters は「下端の硬さで何m ぶん」の耐久か
  // 硬さのカーブは地層の長さで割ってあるので、深さの数字は見た目だけを決める（1タップで数cm 進むくらい）
  // h0, h1, m0, m1 は curve から buildStrata() で計算する
  strata: [
    { top: 0, bottom: 30, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 0.45 },
    { top: 30, bottom: 100, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 1.6 },
    { top: 100, bottom: 250, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 110 },
    // M4：縄文に岩盤を置き、恐竜・地底湖・地底人の町を足す（企画 docs/02 の地層案）。深さは見た目（画面は地層ごとの縮尺で描く）
    { top: 250, bottom: 400, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 20 },
    { top: 400, bottom: 1000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 25 },
    { top: 1000, bottom: 3000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 185 },
    // M5：地底人の町にも岩盤（町内会の会議）を置き、マントル温泉・地球の核・地球の裏側を足す。裏側の岩盤を割ると 貫通（エンディング）
    //   深さは本物の地球に合わせる（核の中心 6371km、裏側 12742km）。縮尺は地層ごとなので、遊び心地は 深さの数字に左右されない
    { top: 3000, bottom: 10000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 1200 },
    { top: 10000, bottom: 100000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 11900 },
    { top: 100000, bottom: 6371000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 1.22e6 },
    { top: 6371000, bottom: 12742000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 1.2e6 },
    // M6：空（ブラジル側）に底を置く。ブラジル上空100km（大気と宇宙の さかい目）に岩盤（かみなり様）
    //   M5 では 空が底なしで、終わりの合図がなかった（プレイテスト 2026-12-17「終わりがわかりづらくて 空を掘りつづけちゃう」）
    { top: 12742000, bottom: 12842000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 3.219e6 },
    // 宇宙：月まで（地球と月の あいだ 約37.6万km。本物に合わせる）。さいごの岩盤は 月の地面。割ると エンディングで、掘るのは おしまい
    { top: 12842000, bottom: 389034000, h0: 0, h1: 0, m0: 0, m1: 0, bossMeters: 8.368e7 },
  ] as Stratum[],

  // 掘り方。堀田さんは放っておいても掘る（autoSwing 回/秒）。画面を押している間は「ふんばり」で boostSwing 回/秒
  // M0 の反省：タップでしか進まないと指が疲れて、1分で飽きた（努力のコストは報酬の価値を下げる）
  dig: { autoSwing: 2, boostSwing: 4.5, tapGrace: 0.35 },

  // 道具（1振りの力）。cost = cost0 × costR^(Lv-1)、最初の1回はタダ（進捗付与効果）
  // 力 = power0 × Lv × tierMult^(Lv÷10 の切り捨て)。10Lv ごとに道具が変わって力が tierMult 倍（マイルストーン倍率）
  // nameAt：名前のある道具が始まる段（toolTier）。M4 までは段ごとに名前が変わり、名前がつきると「金のスコップ 改N」だった
  //   M5 の道具（おたま・地球用ドリル・なにか）は、その地層に着くころの段に置く（足した名前が、セーブを読んだ瞬間に全部 出てしまわないように）
  //   M6：雲かき（51）は 空に出るころ、宇宙用スコップ（55）は 宇宙の なかほど（Bot：空に出るころ 50〜51段、宇宙に入るころ 52〜53段）
  tool: { cost0: 28, costR: 1.127, power0: 1, tierEvery: 10, tierMult: 2.35, nameAt: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 34, 41, 48, 51, 55] },

  // ポチ（いっしょに掘る）。押さなくても効く強化軸。最高記録が unlockDepth を越えると縁側で買えるようになる
  pochi: { unlockDepth: 20, cost0: 37000, costR: 1.49, dps0: 1.28, tierEvery: 10, tierMult: 2.35, nameAt: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 13, 15] },

  // 庭の設備（M3）：決まった深さに「大物」が埋まっていて、掘り当てると庭に設備を建てられる。毎晩お金が入る（先行投資）
  //   穴の強化（道具・体力・ポチ）＝ 今すぐ深く / 庭の設備 ＝ あとから稼ぐ。この2つで迷う
  //   値段と稼ぎは「大物がある深さの土代 M の何m ぶんか」で決める（地層のカーブを変えても釣り合いが崩れないように）
  //   毎晩の稼ぎ = M × yieldMeters × Lv × tierMult^(Lv÷tierEvery)、建てる・強くする値段 = M × costMeters × costR^Lv
  //   costR が稼ぎの伸びより大きいので、元が取れるまでの日数はだんだん長くなる（いつか穴に投資したほうが得になる）
  garden: {
    facilities: [
      { id: 'well', depth: 18 }, // 庭の土：水脈 → 井戸（冷やしスイカ売り場）
      { id: 'onsen', depth: 65 }, // 昭和の層：温泉 → 堀田の湯
      { id: 'oil', depth: 170 }, // 江戸の層：石油 → 堀田石油
      { id: 'museum', depth: 300 }, // 縄文の層：遺跡 → 堀田家資料館
      // M5.1：深い地層にも1つずつ（プレイテスト 2026-12-08「施設も地層が進むにつれて種類が増えていい。1000km 地点とかで何か掘り当てて」）
      //   どれも地層に入ってすぐ（割った次の日あたり）に見つかる深さ。何も起きなかった「割った直後」に、大きな出来事を置く
      //   deep：稼ぎと値段を「その地層の画面1m（地層の長さ ÷ 150）」で数える。深い地層ほど1m が長いので、m で数えると効かなかった（M4・M5 の稼ぎのうち庭は0.8%）
      { id: 'dino', depth: 420, deep: true }, // 恐竜の層：恐竜の足あと → 堀田ザウルスパーク
      { id: 'water', depth: 1050, deep: true }, // 地底湖：地底湖の水 → 堀田の天然水
      { id: 'inn', depth: 3200, deep: true }, // 地底人の町：空き家 → 民宿ほった
      { id: 'manju', depth: 12000, deep: true }, // マントル温泉：源泉 → 温泉まんじゅう工場
      { id: 'geo', depth: 1000000, deep: true }, // 地球の核：地下1000km（オーナーの例）の熱いところ → 堀田電力。割って2日目くらい
      { id: 'brazil', depth: 6500000, deep: true }, // 地球の裏側：コーヒー豆 → 堀田商事 ブラジル支店
      // M6：空と宇宙にも1つずつ（割った直後に出来事を置く：M5.1 と同じ考え）
      { id: 'balloon', depth: 12745000, deep: true }, // 空：上空3km の 上昇気流 → 堀田遊覧気球
      { id: 'eisei', depth: 48528000, deep: true }, // 宇宙：静止軌道（地上 35,786km。本物） → 堀田衛星放送
    ] as { id: FacilityId; depth: number; deep?: boolean }[],
    /**
     * deep な設備の「画面1m」にかける倍率。1 = 最初の4つと同じ「その深さの1m（画面の1m）ぶんの土代」
     * Bot（ふつうの人・3つの種）：縄文から先の稼ぎのうち庭は 約14%（0.05 だと 0.4%、3 だと 29%）
     * 倍率を変えても貫通までの時間はほとんど変わらない（お金が増えても、深さは対数でしか伸びない）。庭に投資しない人とも ±10% で、どちらも損をしない
     *   上げすぎると庭が穴より大事になり、下げると札の「+○円」が見えないほど小さい。最初の4つと同じ意味（その深さの1m）の 1 にした
     */
    deepScale: 1,
    yieldMeters: 2.5,
    costMeters: 1.4,
    costR: 1.23,
    tierEvery: 5,
    tierMult: 2,
    // M4：Lv25 で打ち止め。稼ぎは「大物がある深さ」の土代で決まるので、深い地層では Lv を上げても ほぼ何も増えない
    //   いちばん安い物から買う人が、効かない設備にお金を注ぎつづける罠になっていた（Bot：6枚目まで 1.7倍 おそい）。深い地層の設備は M5
    maxLv: 25,
  },

  // M4.1：堀田さんの進化（プレイテスト 2026-12-07「深くなると、上げられるのがスコップとポチだけで つまらない」）
  //   第1章のあと（縄文の層から）、地層ごとに perStratum 個の「光るかけら」が決まった深さに埋まっている（地層の長さを等分した真ん中）
  //   かけらを need 個 ＋ お金（いまの最高記録の深さの土代 priceMeters m ぶん。「国家予算」の使い道）で、堀田さんが進化する：掘る力（堀田さんもポチも）× mult
  //   レベルは下げない（手放させない：M2 の自由研究の反省、損失回避）。地層1つで2回くらい、3〜4日に1回（docs/01 §3）
  //   M5：at … 地層の中の かけらの位置（地層の長さに対する割合。1 は岩盤の中＝割ったときに出る）
  //     M4.1 は等間隔（1/12, 3/12, …）だった。進化で力が2倍になると、次の日に残りの3個を一気に拾ってしまい、進化が2日続けて来て そのあと5〜6日なかった
  //     前半に3個、岩盤の中に3個にすると、進化は「地層のなかほど」と「岩盤を割った晩」に分かれる。岩盤を割るごほうびにもなる
  //   M5.1：前半の3個を 0.12/0.27/0.42 → 0.06/0.13/0.25 に。地層の中の進み方は指数なので（入口は遅く、岩盤の前で一気に進む）、
  //     0.42 は「岩盤を割る2日前」だった。深い設備と出土品の底で地層の前半が速くなると、進化が2日続いて そのあと5〜6日なかった（Bot）
  //     地層の前半（割った次の日〜3日目）に寄せると、進化は3日に1回にそろう（M4・M5 とも）
  //   M6：さいごの地層（宇宙）には、岩盤の中のかけらは ない（割ったら おしまいなので）。前半の3個だけ
  evo: { fromStratum: 3, perStratum: 6, need: 3, mult: 2, priceMeters: 25, at: [0.06, 0.13, 0.25, 1, 1, 1] },

  // 岩盤ボス。制限時間はない（その日の体力がそのまま制限時間）。割るまでのあいだ体力は減る
  // introTime のあいだ（「なにか かたいものに当たった！」）は体力が減らない
  // はじめて割ったときだけ、ほうび（下端の土代の rewardMeters m ぶん）
  boss: { introTime: 1.2, rewardMeters: 8 },

  // 出土品（ランダム報酬）。「掘った距離」で出る → 速く掘れるほどザクザク出る
  // M0 の反省：時間で出していたので、強くなっても出る数が増えなかった
  // spacing: 次の出土品までの距離（地層の長さに対する割合）
  // M4：passed … 岩盤を割って通りすぎた地層では、出土品の間隔が passed 倍（町内会が埋め戻すのは同じ土で、中の物はもう佐藤さんに売った）
  //   M3 では毎朝 上の地層を高速で掘りぬけるたびに出土品が大量に出て、1分に111個（1つ1つがうれしくない：docs/lessons.md）
  //   価値は間隔に比例するので、稼ぎの合計は変わらない。新しい物は、いま掘っている地層（いちばん下）に集まる
  // ahead … 先に見えている出土品の数（M3 は3個。プレイテスト「10個くらい見えると、下にもっといい物があると思える」）
  // value: 価値 = その深さの土代 × 平均間隔 × 倍率（中身はばらつかせる：報酬予測誤差）
  //   平均すると、出土品の稼ぎは土代と同じくらい。運で進み方が大きく変わらないように、伝説でも土代12回ぶんまで
  //   M1：最初の出土品は 8cm（すぐ1個目が出る）。間隔は地層の長さの 0.4〜1%（地層1なら 12〜30cm）
  items: {
    first: 0.08,
    spacing: [0.009, 0.022],
    passed: 6,
    // M5.1：まだ割っていない いちばん下の地層（縄文から）では、出土品が少なくとも floorSecs 秒に1個 出る（掘った距離では まだ出ないとき）
    //   プレイテスト 2026-12-08「割った直後は ぜんぜん掘れないのに 掘りつづけるのが大変」：割った次の日は いちばん下に90秒以上いて、
    //   画面の上で4〜6m しか進まず、出土品は1分に3個だった（ほかの時間は40個前後）。遅いところでは何も起きない時間が長すぎた
    //   距離で出す しくみ（M0 の反省：速く掘れるほどザクザク）はそのまま。遅いときだけ、底を支える
    //   この出土品の価値は「前の出土品から掘った距離」の土代なので、1m あたりの稼ぎは ほとんど変わらない
    //   第1章（M3 で好評だった約30分）は1日が短く、この問題がないので変えない
    floor: { from: 3, secs: 4 },
    ahead: 10,
    jitter: 0.25,
    rarities: [
      { weight: 70, value: 0.6 }, // ふつう
      { weight: 22, value: 1.5 }, // めずらしい
      { weight: 7, value: 4 }, // レア
      { weight: 1, value: 12 }, // 伝説
    ],
  },

  // 光る何か：掘っているあいだ、ときどき壁に出る。押すと中身が出る（何が出るかわからない＝不確実性）
  // 中身：おにぎり（体力が回復＝今日もう少し掘れる） / へそくり（お金） / 宝の地図（次の出土品がめずらしい以上）
  // 見逃しても何も失わない。押す一手間で「今日の挑戦」が少し伸びる（ちょっとした腕前の要素）
  shiny: {
    first: [6, 12],
    intervalMin: 18,
    intervalMax: 30,
    life: 6,
    onigiri: 0.2, // 体力の最大値に対する回復の割合
    moneyMeters: 4, // へそくり＝いまの深さの土代の何mぶんか
    mapItems: 3,
    weights: [45, 35, 20], // おにぎり / へそくり / 宝の地図
  },

  // 稼ぎの速さの移動平均（秒）。表示用
  incomeTau: 8,

  // 図鑑：1つの地層の出土品が全部そろうと、土代がずっと ×setBonus（そろった地層の数だけ重なる）
  zukan: { setBonus: 1.25 },

  // M6.1：月の設備（月に着いて「このまま 続ける」を選んだあとの、お金の使い道）
  //   プレイテスト 2026-12-17「お金が これ以上 増えないし、バグって見える」：月のあとは 道具を強くしても 月に着く時間が少し縮むだけ（44秒 → 17秒）で、
  //   お金の使い道がなかった。底なしの空で稼いだ人は 手もちが1日の稼ぎの100万倍になり、表示も動かなかった
  //   6つ × 4段 = 24回。値段は 安い順に「段 × 6 ＋ 何番目か」で1段ずつ costR 倍（どれも1段目を建ててから2段目。景色が早く にぎやかになる）
  //   毎晩の稼ぎは 値段 ÷ payback（0.5 = 1晩で 値段の2倍 入る）。建てるほど稼ぎが増えて 次が建つ（成長の くり返し）
  //   Bot：月に着いた人が 月の設備を先に建てると 約25日、手もちが 1.56正円（オーナー）だと 約11日で そろう。
  //   いちばん高い段は 約1載円（10の44乗）。お金の上限（10の308乗）には とどかない
  moon: { maxLv: 4, cost0: 2e34, costR: 2.64, payback: 0.5 },
};

export type UpgradeKind = 'tool' | 'bottle' | 'pochi';
export const UPGRADE_KINDS: UpgradeKind[] = ['tool', 'bottle', 'pochi'];
export type FacilityId = 'well' | 'onsen' | 'oil' | 'museum' | 'dino' | 'water' | 'inn' | 'manju' | 'geo' | 'brazil' | 'balloon' | 'eisei';
/** 浅い順（掘り当てる順） */
export const FACILITY_IDS: FacilityId[] = ['well', 'onsen', 'oil', 'museum', 'dino', 'water', 'inn', 'manju', 'geo', 'brazil', 'balloon', 'eisei'];
/** どの設備も Lv0 の庭 */
export function emptyGarden(): Record<FacilityId, number> {
  return Object.fromEntries(FACILITY_IDS.map((id) => [id, 0])) as Record<FacilityId, number>;
}

/** 地層の数 */
export const STRATA_COUNT = BAL.strata.length;
/** 区切りの岩盤：これを はじめて割ると、ひと区切りの画面（共有できる）。M3 のクリア（3枚目）と、M4 の6枚目、M5 の10枚目（地球の裏側に貫通） */
export const CHAPTER_BOSSES = [2, 5, 9];
/** 岩盤の数（M6：どの地層にも岩盤がある。さいごの岩盤＝月の地面） */
export const BOSS_COUNT = BAL.strata.length;
/** さいごの岩盤（月の地面）の地層。割ると エンディングで、掘るのは おしまい（M6） */
export const LAST_BOSS = BAL.strata.length - 1;

export interface Stratum {
  top: number;
  bottom: number;
  h0: number;
  h1: number;
  m0: number;
  m1: number;
  bossMeters: number;
}

/** 地層 k の、1m あたりの硬さと土代の伸び率（対数） */
function growth(k: number): { lnG: number; lnQ: number } {
  const st = BAL.strata[k];
  const span = st.bottom - st.top;
  return { lnG: Math.log(st.h1 / st.h0) / span, lnQ: Math.log(st.m1 / st.m0) / span };
}

/** 深さ d（地層 k）の硬さ：1m 掘るのに必要な力 */
export function hardness(d: number, k: number): number {
  const st = BAL.strata[k];
  return st.h0 * Math.exp(growth(k).lnG * (d - st.top));
}

/** 深さ d（地層 k）の土代：1m あたりの円（手みやげの倍率をかける前） */
export function moneyPerMeter(d: number, k: number): number {
  const st = BAL.strata[k];
  return st.m0 * Math.exp(growth(k).lnQ * (d - st.top));
}

/**
 * 深さ d から力 power で掘ったときに進む深さ。
 * 硬さが指数的に増えるので、∫H = power を解いた厳密な式を使う（dt に依存しない）。
 */
export function metersFor(d: number, k: number, power: number): number {
  const { lnG } = growth(k);
  if (lnG === 0) return power / hardness(d, k);
  return Math.log(1 + (power * lnG) / hardness(d, k)) / lnG;
}

/** d から d+Δ まで掘ったときの土代（手みやげ倍率の前） */
export function moneyBetween(d: number, k: number, delta: number): number {
  const { lnQ } = growth(k);
  if (lnQ === 0) return moneyPerMeter(d, k) * delta;
  return (moneyPerMeter(d, k) * Math.expm1(lnQ * delta)) / lnQ;
}

/**
 * 地層の数値を、少ないつまみから組み立てる。
 * F: 1つの地層の中で硬さが何倍になるか / G: 土代が何倍になるか / J: 次の地層に入ったときの硬さの段差
 */
export function buildStrata(p: { h0: number; m0: number; F: number[]; G: number[]; J: number[]; K: number[] } = BAL.curve) {
  let h = p.h0;
  let m = p.m0;
  for (let k = 0; k < BAL.strata.length; k++) {
    const st = BAL.strata[k];
    st.h0 = h;
    st.m0 = m;
    st.h1 = h * p.F[k];
    st.m1 = m * p.G[k];
    h = st.h1 * (p.J[k] ?? 1);
    m = st.m1 * (p.K[k] ?? 1);
  }
}

buildStrata();

export function toolTier(lv: number): number {
  return Math.floor(lv / BAL.tool.tierEvery);
}

/** 段 tier の名前：nameAt の何番目の名前か（i）と、そこから いくつ上か（extra。0 なら 名前が変わった段） */
export function namedTier(tier: number, nameAt: number[]): { i: number; extra: number } {
  let i = 0;
  while (i + 1 < nameAt.length && nameAt[i + 1] <= tier) i++;
  return { i, extra: tier - nameAt[i] };
}

export function pochiTier(lv: number): number {
  return Math.floor(lv / BAL.pochi.tierEvery);
}

/** タップ1回の力 */
export function toolPower(lv: number): number {
  return BAL.tool.power0 * lv * Math.pow(BAL.tool.tierMult, toolTier(lv));
}

/** ポチの毎秒の力 */
export function pochiDps(lv: number): number {
  return BAL.pochi.dps0 * lv * Math.pow(BAL.pochi.tierMult, pochiTier(lv));
}

/** 水筒の体力（秒） */
export function bottleSecs(lv: number): number {
  return BAL.bottle.base + BAL.bottle.perLv * Math.min(lv, BAL.bottle.maxLv);
}

export function bottleTier(lv: number): number {
  return Math.floor(lv / BAL.bottle.tierEvery);
}

/** 深さ d が入っている地層 */
export function stratumAt(d: number): number {
  return BAL.strata.findIndex((st) => d < st.bottom);
}

/** 設備の稼ぎと値段の もと：大物がある深さの土代 × 1m（deep な設備は、その地層の画面1m × deepScale） */
function facilityBase(id: FacilityId): number {
  const f = BAL.garden.facilities.find((x) => x.id === id)!;
  const k = stratumAt(f.depth);
  const meters = f.deep ? (stratumSpan(k) / 150) * BAL.garden.deepScale : 1;
  return moneyPerMeter(f.depth, k) * meters;
}

export function facilityDepth(id: FacilityId): number {
  return BAL.garden.facilities.find((x) => x.id === id)!.depth;
}

export function facilityTier(lv: number): number {
  return Math.floor(lv / BAL.garden.tierEvery);
}

/** 設備 id が Lv のときの、毎晩の稼ぎ */
export function facilityIncome(id: FacilityId, lv: number): number {
  const g = BAL.garden;
  return lv <= 0 ? 0 : facilityBase(id) * g.yieldMeters * lv * Math.pow(g.tierMult, facilityTier(lv));
}

// ---- M6.1：月の設備

export type MoonId = 'inugoya' | 'mochi' | 'yu' | 'miharashi' | 'denwa' | 'bessou';
/** 月の設備（この順に 少しずつ高い） */
export const MOON_IDS: MoonId[] = ['inugoya', 'mochi', 'yu', 'miharashi', 'denwa', 'bessou'];

export function emptyMoon(): Record<MoonId, number> {
  return { inugoya: 0, mochi: 0, yu: 0, miharashi: 0, denwa: 0, bessou: 0 };
}

/** 月の設備 id を Lv → Lv+1 にする値段 */
export function moonCost(id: MoonId, lv: number): number {
  const m = BAL.moon;
  if (lv >= m.maxLv) return Infinity;
  return m.cost0 * Math.pow(m.costR, lv * MOON_IDS.length + MOON_IDS.indexOf(id));
}

/** 月の設備 id（Lv）から 毎晩 入るお金（建てた段の値段の合計 ÷ payback） */
export function moonIncome(id: MoonId, lv: number): number {
  let v = 0;
  for (let l = 0; l < Math.min(lv, BAL.moon.maxLv); l++) v += moonCost(id, l) / BAL.moon.payback;
  return v;
}

/** 設備 id を Lv → Lv+1 にする値段 */
export function facilityCost(id: FacilityId, lv: number): number {
  const g = BAL.garden;
  if (lv >= g.maxLv) return Infinity;
  return facilityBase(id) * g.costMeters * Math.pow(g.costR, lv);
}

/** 次のレベルにする費用。lv は今のレベル */
export function upgradeCost(kind: UpgradeKind, lv: number): number {
  switch (kind) {
    case 'tool':
      return BAL.tool.cost0 * Math.pow(BAL.tool.costR, lv - 1);
    case 'bottle':
      return lv >= BAL.bottle.maxLv ? Infinity : BAL.bottle.cost0 * Math.pow(BAL.bottle.costR, lv);
    case 'pochi':
      return BAL.pochi.cost0 * Math.pow(BAL.pochi.costR, lv);
  }
}

/** 地層 k の岩盤ボスの耐久 */
export function bossHp(k: number): number {
  const s = BAL.strata[k];
  return hardness(s.bottom, k) * s.bossMeters;
}

/** 地層 k の長さ */
export function stratumSpan(k: number): number {
  const st = BAL.strata[k];
  return st.bottom - st.top;
}

/** 地層 k の出土品の平均間隔（m）。passed = 岩盤を割って通りすぎた地層 */
export function itemSpacingMean(k: number, passed = false): number {
  return ((stratumSpan(k) * (BAL.items.spacing[0] + BAL.items.spacing[1])) / 2) * (passed ? BAL.items.passed : 1);
}

// ---- 堀田さんの進化（M4.1）

/** 進化の倍率（掘る力にかける） */
export function evoMult(evo: number): number {
  return Math.pow(BAL.evo.mult, evo);
}

/** i 番目（0から）の光るかけらが埋まっている深さ。地層 fromStratum から、地層ごとに perStratum 個。もう ないときは Infinity */
export function kakeraDepth(i: number): number {
  const e = BAL.evo;
  let k = e.fromStratum;
  while (k < BAL.strata.length - 1 && i >= e.perStratum) {
    i -= e.perStratum;
    k++;
  }
  const st = BAL.strata[k];
  const f = e.at[i];
  // さいごの地層（月）は 岩盤の中に かけらがない（割ったら おしまい）
  if (f == null || (f >= 1 && k >= LAST_BOSS)) return Infinity;
  // 1 は「岩盤の中」：岩盤を割って、ほんの少し下に出たときに拾う
  return f >= 1 ? st.bottom + stratumSpan(k + 1) * 1e-9 * (i + 1) : st.top + stratumSpan(k) * f;
}

/** i 番目の光るかけらが属する地層（岩盤の中のかけらは、その岩盤の地層） */
export function kakeraStratum(i: number): number {
  const e = BAL.evo;
  let k = e.fromStratum;
  while (k < BAL.strata.length - 1 && i >= e.perStratum) {
    i -= e.perStratum;
    k++;
  }
  return k;
}

/** 進化の値段（最高記録の深さの土代 priceMeters m ぶん） */
export function evoPrice(best: number): number {
  const at = stratumAt(best);
  const k = at < 0 ? BAL.strata.length - 1 : at;
  return moneyPerMeter(best, k) * BAL.evo.priceMeters;
}
