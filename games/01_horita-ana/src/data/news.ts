// 町内ニュース（画面の上を流れる回覧板）。M4 で、日付と自分の進み具合で記事を選ぶようにした
//
// M4 のプレイテスト Ⓑ「掲示板の情報が増えたら楽しい。ユウタくんのこととか、時事的なこととか、お盆とか夏休みあと何日とか」
//   - 同じ記事ばかりだと慣れる（Schultz 1997）。新しいこと自体が報酬になる（Bunzeck & Düzel 2006）
//   - 自分に関係する情報は目に留まりやすい（自己関連づけ効果：Rogers, Kuiper & Kirker 1977）→ 自分が掘った深さ・建てた設備・割った岩盤の記事
//   - 「時事」は、ゲームの中の世界の出来事だけにする（現実のニュースは書かない：すぐ古くなり、作り話の本当のニュースになる）。
//     日付は「遊んだ日数」で進むので、現実の日付で急かすことはない（あと何日、は ゲームの中の夏休みの話）
// トーン：真顔のシュール。規模だけが異常なのに、町はふつうに暮らしている
import { FACILITY_IDS, type FacilityId, type MoonId } from '../balance';
import { SUMMER_LAST_DAY, monthDay } from './day';

/** 記事を選ぶときに見る、その日の様子 */
export interface NewsCtx {
  day: number;
  m: number;
  d: number;
  /** 夏休み あと何日（8月31日 = 0。過ぎたら負） */
  left: number;
  /** はじめて割った岩盤の数 */
  broken: number;
  /** 最高記録（m） */
  best: number;
  pochiLv: number;
  found: FacilityId[];
  garden: Record<FacilityId, number>;
  /** 図鑑の種類 */
  zukan: number;
  zukanTotal: number;
  /** 堀田さんの進化の回数（M4.1） */
  evo?: number;
  /** M6.1：月の設備の段 */
  moon?: Partial<Record<MoonId, number>>;
}

export interface News {
  text: string;
  when: (c: NewsCtx) => boolean;
  /** 選ばれやすさ（ふつう1） */
  w?: number;
}

export function newsCtx(o: Omit<NewsCtx, 'm' | 'd' | 'left'>): NewsCtx {
  const { m, d } = monthDay(o.day);
  return { ...o, m, d, left: SUMMER_LAST_DAY - o.day };
}

const always = () => true;
const between = (m0: number, d0: number, m1: number, d1: number) => (c: NewsCtx) => c.m * 100 + c.d >= m0 * 100 + d0 && c.m * 100 + c.d <= m1 * 100 + d1;
const has = (id: FacilityId) => (c: NewsCtx) => c.found.includes(id);
const built = (id: FacilityId, lv = 1) => (c: NewsCtx) => c.garden[id] >= lv;
const onMoon = (id: MoonId, lv = 1) => (c: NewsCtx) => (c.moon?.[id] ?? 0) >= lv;

// {depth} いまの深さ / {best} 最高記録 / {stratum} いまの地層 / {pochi} ポチの速さ / {left} 夏休みあと何日 / {zukan} 図鑑の種類
export const NEWS: News[] = [
  // ---- いつでも（M3 からの記事）
  { text: '堀田さんちの穴、深さ{depth}に。町内会は静観の構え', when: always },
  { text: '佐藤さん、土の買い取り価格を据え置き', when: always },
  { text: '今週の回覧板：ゴミ出しは 朝8時までに', when: always },
  { text: '町内の地盤、「特に問題ない」と町内会長', when: always },
  { text: 'となり町でも 穴を掘る人が現れる。関連は不明', when: always },
  { text: '水道局「特に連絡は受けていない」', when: always },
  { text: '堀田さん（67）「なんか、ある気がする」', when: always },
  { text: '佐藤さんの庭、なぜか土が増える', when: always },
  { text: '天気：晴れ。穴の中：くもり', when: always },
  { text: '本日の地層：{stratum}', when: always },
  { text: '「穴の底から麦茶のにおい」と通行人', when: always },
  { text: '町内会、夜の埋め戻し作業 今夜も予定どおり', when: always },

  // ---- 夏休み（ゲームの中の日付）
  { text: '夏休み、あと{left}日', when: (c) => c.left > 0, w: 1.5 },
  { text: '夏休み、のこり{left}日。宿題は 各自で', when: (c) => c.left > 0 && c.left <= 14, w: 1.5 },
  { text: '夏休み、本日で おわり。堀田さんは 定年なので 関係なし', when: (c) => c.left === 0, w: 4 },
  { text: '2学期 はじまる。堀田さんは 定年なので 掘る', when: (c) => c.left < 0 && c.left >= -7, w: 3 },
  { text: '夏休みが おわって {n}日。穴は つづく', when: (c) => c.left < -7, w: 1 },
  { text: '本日、終業式。通知表は おうちの人に', when: (c) => c.day === 1, w: 5 },
  { text: '公民館のラジオ体操、6時半から。堀田さんは 穴の中で参加', when: between(7, 21, 8, 20) },
  { text: '土用の丑の日。トシ子さん、うなぎを 穴の中へ', when: between(7, 24, 7, 30) },
  { text: '花火大会、今年も河原で。穴の中からは 見えません', when: between(7, 26, 8, 10) },
  { text: '夏祭り、今年も公民館で。穴は会場ではありません', when: between(7, 21, 8, 20) },
  { text: '高校野球はじまる。町内の 応援は 堀田さんちのテレビで', when: between(8, 5, 8, 23) },
  { text: 'お盆の帰省ラッシュ、ピーク。堀田さんちの穴は すいています', when: between(8, 10, 8, 16), w: 2 },
  { text: 'お盆。迎え火、今夜。穴の中でも たく人あり', when: between(8, 13, 8, 13), w: 4 },
  { text: '盆踊り、公民館前で。堀田さんは 穴の中で 少し 踊った', when: between(8, 14, 8, 16), w: 3 },
  { text: 'お盆 おわる。送り火、今夜', when: between(8, 16, 8, 16), w: 4 },
  { text: '台風、接近中。穴には フタを', when: between(8, 18, 9, 20), w: 0.7 },
  { text: '台風一過。穴の水は 佐藤さんが くみだした', when: between(8, 20, 9, 25), w: 0.5 },
  { text: '宿題の ドリル、町内の 小学生の 3割が 未着手', when: between(8, 20, 8, 31), w: 1.5 },
  { text: '敬老の日。堀田さん（67）、掘る', when: between(9, 15, 9, 21), w: 3 },
  { text: '十五夜。お月見だんご、穴の中まで とどく', when: between(9, 20, 9, 30), w: 2 },
  { text: '秋の気配。セミ、例年どおり 静かに', when: (c) => c.m >= 9 },
  { text: '運動会、10月に。堀田さんは 町内の 玉入れ代表', when: (c) => c.m >= 9 },
  { text: '町内のセミ、例年どおり', when: (c) => c.m <= 8 },

  // ---- ユウタくん（9）：夏休みの自由研究は「穴」
  { text: 'ユウタくん（9）、自由研究のテーマを「穴」に決定', when: (c) => c.day <= 10, w: 2 },
  { text: 'ユウタくん、標本箱が {zukan}種類に', when: (c) => c.zukan >= 3, w: 1.5 },
  { text: 'ユウタくん、絵日記に 穴をかく。きょうで {day}日連続', when: (c) => c.day >= 5 },
  { text: 'ユウタくん、出土品の 説明文を 毎日書く。字が うまくなる', when: (c) => c.zukan >= 10 },
  { text: 'ユウタくん、標本箱を ふやす（2箱目）', when: (c) => c.zukan >= 20 },
  { text: 'ユウタくん、標本箱を 3箱に。おばあちゃん「置くとこ ないわよ」', when: (c) => c.zukan >= 35 },
  { text: 'ユウタくん、ほかの宿題は まだ', when: (c) => c.left <= 14 && c.left > 0, w: 1.5 },
  { text: 'ユウタくん、自由研究を まとめる。模造紙 4枚に', when: (c) => c.left <= 5 && c.left >= 0, w: 2 },
  { text: 'ユウタくんの自由研究「おじいちゃんの穴」、提出。先生「穴ですね」', when: (c) => c.left < 0 && c.left >= -10, w: 3 },
  { text: 'ユウタくんの自由研究、学校の ろうかに はり出される', when: (c) => c.left < -5 },
  { text: 'ユウタくん、2学期も 観察を つづけると 宣言', when: (c) => c.left < -3 },

  // ---- 自分の穴に反応する記事（自己関連づけ効果）
  { text: '堀田さんの最高記録、{best}。町内会は「特にコメントなし」', when: (c) => c.best > 5 },
  { text: '漬物石、ぶじ 引き上げ。トシ子さん、漬物を 再開', when: (c) => c.broken >= 1 },
  { text: 'むかしの冷蔵庫、粗大ゴミに出される（250円）', when: (c) => c.broken >= 2 },
  { text: '水道局の人、「なにも見なかった」と 話す', when: (c) => c.broken >= 3 },
  { text: '大きな土偶、資料館に 寄贈。目は まだ 合う', when: (c) => c.broken >= 4 },
  { text: '恐竜の骨、組み立て 完了。1本 あまる', when: (c) => c.broken >= 5 },
  { text: '地底ワニ、まだ寝ている', when: (c) => c.broken >= 6 && c.broken < 10 },
  { text: '堀田さん、昭和の層に。「なつかしい」と 近所の人', when: (c) => c.best >= 30 && c.best < 100 },
  { text: '堀田さん、江戸の層へ。町内会、時代考証を 検討', when: (c) => c.best >= 100 && c.best < 250 },
  { text: '堀田さん、縄文の層へ。町内会長「縄文は 町内か」', when: (c) => c.best >= 250 },
  { text: '堀田さんの穴から 恐竜。町内会、回覧板で 周知', when: (c) => c.best >= 400 },
  { text: '堀田さん、地底湖に到達。釣り人が ちらほら', when: (c) => c.best >= 1000 },
  { text: '地底人の町と 回覧板の交換、はじまる', when: (c) => c.best >= 3000, w: 2 },
  { text: '地底人の町内会長、「地上の方も ゴミ出しは火曜」', when: (c) => c.best >= 3000 },
  // ---- M5：マントル温泉・地球の核・地球の裏側・空（ブラジル側）
  { text: '町内会の会議、7時間目に 突入。議題は 穴', when: (c) => c.best >= 9000 && c.broken < 7 },
  { text: '町内会の会議、終了。結論「様子を見る」', when: (c) => c.broken >= 7 },
  { text: '堀田さん、10km 地点を 通過。地底人の町内会長が 手をふる', when: (c) => c.best >= 10000, w: 2 },
  { text: 'マントル温泉、源泉かけ流し。温度は 測れない', when: (c) => c.best >= 10000 },
  { text: '堀田さん、マントル温泉で フルーツ牛乳。腰に手', when: (c) => c.best >= 30000 },
  { text: 'のぼせ、ぶじ 回復。堀田さん「ちょっと 休んだだけ」', when: (c) => c.broken >= 8 },
  { text: '堀田さん、地球の核に 到達。大家さんが 出てくる', when: (c) => c.best >= 100000, w: 2 },
  { text: '地球の大家さん（年齢 不明）「家賃の話は あとで」', when: (c) => c.best >= 100000 },
  { text: '地球の中心、通過。佐藤さん「土の質が 変わった」', when: (c) => c.best >= 6371000, w: 2 },
  { text: '大家さんとの お話、まとまる。契約書に ハンコ', when: (c) => c.broken >= 9 },
  { text: '堀田さんの穴、ブラジル側の 町内会でも 話題に', when: (c) => c.best >= 8000000 },
  { text: 'ブラジル側の 回覧板、届く。読めないが 雰囲気は 同じ', when: (c) => c.best >= 10000000 },
  { text: '堀田さん、地球の裏側に 出る。ブラジルの人「オラ」', when: (c) => c.broken >= 10, w: 3 },
  { text: '堀田さんちの穴、地球を 貫通。町内会は 静観', when: (c) => c.broken >= 10, w: 2 },
  { text: 'ユウタくんの自由研究、地球の 反対側まで 続く', when: (c) => c.broken >= 10 },
  { text: '穴をのぞくと ブラジルの空。トシ子さん「洗濯物 乾くかしら」', when: (c) => c.broken >= 10 },
  { text: '堀田さん、空を 掘りはじめる。理由は 言わない', when: (c) => c.broken >= 10 && c.best >= 12750000, w: 2 },
  { text: 'ブラジル上空で 土のようなものが 降る。佐藤さん 買い取り', when: (c) => c.broken >= 10 && c.best >= 12770000 },
  { text: '気象庁「上空に 堀田さん。天気には 影響なし」', when: (c) => c.broken >= 10 && c.best >= 12800000 },
  { text: '堀田さんの最高記録、{best}。地球の直径を こえる', when: (c) => c.best >= 12742000 },
  { text: 'ポチ、本日も元気。掘る速さは毎秒{pochi}', when: (c) => c.pochiLv > 0, w: 1.5 },
  { text: 'ポチ、町内の犬で いちばん 掘るのが速い', when: (c) => c.pochiLv >= 10 },
  { text: 'ポチ、となり町の犬にも 名前が 知られる', when: (c) => c.pochiLv >= 25 },
  { text: 'ポチ、地底の犬と 文通を はじめる', when: (c) => c.pochiLv >= 40 },
  { text: '堀田さんちの井戸のスイカ、町内で 好評', when: built('well') },
  { text: 'スイカ農協、堀田さんちの庭に 発足', when: built('well', 15) },
  { text: '堀田の湯、町内会長が 常連に。なにも言わない', when: built('onsen') },
  { text: '堀田温泉郷、観光バス 1日 3本に', when: built('onsen', 15) },
  { text: '堀田石油、町内の 灯油を まかなう', when: built('oil') },
  { text: '堀田エネルギー、となり町にも 電気を', when: built('oil', 15) },
  { text: '堀田家資料館、入館料 100円。ユウタくんが 受付', when: built('museum') },
  { text: '世界堀田遺産に登録。町内会は 静観', when: built('museum', 15) },
  { text: '堀田さんちの庭で 水が出たとの うわさ', when: (c) => has('well')(c) && c.garden.well === 0 },
  { text: '堀田さんちの穴から 湯けむり', when: (c) => has('onsen')(c) && c.garden.onsen === 0 },
  { text: '堀田さんちから 黒い水。洗濯物は 室内に', when: (c) => has('oil')(c) && c.garden.oil === 0 },
  { text: '堀田さんの家、また 増築。役所は 静観', when: (c) => FACILITY_IDS.filter((id) => c.garden[id] > 0).length >= 2 },
  // ---- M4.1：堀田さんの進化
  { text: '縄文の層で 光るかけら。町内会「光っているだけ」', when: (c) => c.best >= 265 && (c.evo ?? 0) === 0 },
  { text: '堀田さん、はちまき姿で 目撃される', when: (c) => (c.evo ?? 0) === 1, w: 2 },
  { text: '堀田さん、作業着を 新調。ポケットが 多い', when: (c) => (c.evo ?? 0) === 2, w: 2 },
  { text: '堀田さん、ヘルメット着用。町内会「安全第一」', when: (c) => (c.evo ?? 0) >= 3 },
  { text: '夜の穴から 明かり。堀田さんの ヘッドライト', when: (c) => (c.evo ?? 0) >= 4 },
  { text: '堀田さん、ちょっと光っている。電気代は かからない', when: (c) => (c.evo ?? 0) >= 6, w: 2 },
  { text: '町内会、堀田さんを 公認。理由は 不明', when: (c) => (c.evo ?? 0) >= 7 },
  { text: '地底のテレビで 堀田さん特集。本人は 見ていない', when: (c) => (c.evo ?? 0) >= 8 },
  { text: '堀田さん（67）、進化について「特に ない」', when: (c) => (c.evo ?? 0) >= 2 },

  // ---- M5.1：割った岩盤の「その後」（プレイテスト 2026-12-08「地層をクリアしたら、それに関係する記事が増えてもいい」）
  //   割るたびに、回覧板に流れる記事の種類が増える（自分のしたことが 町に何かを起こしている：effectance、自己関連づけ効果）
  { text: '漬物石の漬物、町内で 評判。石のおかげと トシ子さん', when: (c) => c.broken >= 1 },
  { text: '堀田さんちの庭の土、佐藤さんが「いい土」と 太鼓判', when: (c) => c.broken >= 1 },
  { text: '昭和の層の 黒電話、公民館に 展示。だれも かけない', when: (c) => c.broken >= 2 },
  { text: 'むかしの冷蔵庫の 回収、トラックが 2往復', when: (c) => c.broken >= 2 },
  { text: '水道局、「江戸の水道管は 管轄外」と 回答', when: (c) => c.broken >= 3 },
  { text: '江戸の小判、町内会の会計に 入る。帳簿が 合わない', when: (c) => c.broken >= 3 },
  { text: '土偶まんじゅう、公民館の 売店で 発売', when: (c) => c.broken >= 4 },
  { text: '縄文土器で 炊いた ごはん、トシ子さん「ふつう」', when: (c) => c.broken >= 4 },
  { text: '資料館の土偶、夜に 少し 動くとの うわさ。館長（ユウタくん）は 否定', when: (c) => c.broken >= 4 },
  { text: '恐竜の骨の あまった1本、ポチが 持っている', when: (c) => c.broken >= 5 },
  { text: '恐竜の足あと せんべい、商店街で 発売', when: (c) => c.broken >= 5 },
  { text: '町内会、恐竜の 住民登録を 検討。前例なし', when: (c) => c.broken >= 5 },
  { text: '地底ワニ、寝返りを うつ。町内会は 静観', when: (c) => c.broken >= 6 },
  { text: '地底湖の魚、佐藤さん「知らない魚」と 買い取り', when: (c) => c.broken >= 6 },
  { text: '地底湖の水の 麦茶、町内で「まろやか」と 評判', when: (c) => c.broken >= 6 },
  { text: '地底人の町と 姉妹都市に。調印式は 穴の中で', when: (c) => c.broken >= 7, w: 1.5 },
  { text: '地底人の子ども、ユウタくんと 文通。字が さかさま', when: (c) => c.broken >= 7 },
  { text: '地底人の町内会長、地上の 盆踊りに 参加。うまい', when: (c) => c.broken >= 7 },
  { text: '地底の回覧板、地上より 1枚 多い', when: (c) => c.broken >= 7 },
  { text: 'マントル温泉まんじゅう、人間に 大人気！ 熱いので 冷まして', when: (c) => c.broken >= 8, w: 2 },
  { text: 'マントル温泉の素、商店街で 発売。お湯は 自分で', when: (c) => c.broken >= 8 },
  { text: '町内会の 慰安旅行、行き先は マントル温泉に', when: (c) => c.broken >= 8 },
  { text: 'マントル温泉に「長湯注意」の看板。地底人が 書いた', when: (c) => c.broken >= 8 },
  { text: '地球の大家さん、町内会に 加入。会費は 前払い', when: (c) => c.broken >= 9, w: 1.5 },
  { text: '地球の中心の土、佐藤さん「芯が ある」', when: (c) => c.broken >= 9 },
  { text: '大家さん、敬老会に 招待される。年齢不明のため 全部の会に', when: (c) => c.broken >= 9 },
  { text: '地球の家賃、堀田さんが 払うことに。金額は ひみつ', when: (c) => c.broken >= 9 },
  { text: 'ブラジルの町内会と 回覧板を交換。ゴミ出しの曜日が ちがう', when: (c) => c.broken >= 10 },
  { text: 'ブラジルの子ども、堀田さんの穴を のぞいて「ジャポン」', when: (c) => c.broken >= 10 },
  { text: '堀田さんの穴、地球の 両側から 通行可能に。通行料は なし', when: (c) => c.broken >= 10 },

  // ---- M5.1：いま掘っている深さ（最高記録）の様子
  { text: '地底人の商店街、本日 セール。値札が 読めない', when: (c) => c.best >= 3000 && c.best < 10000 },
  { text: 'マントル温泉の湯けむり、地上からも 見える気がする', when: (c) => c.best >= 10000 && c.best < 100000 },
  { text: '地球の核、思ったより 静か。堀田さん談', when: (c) => c.best >= 100000 && c.best < 6371000 },
  { text: '地球の裏側、少し 坂。堀田さん談', when: (c) => c.best >= 6371000 && c.best < 12742000 },
  { text: '空を掘る 堀田さん、飛行機から 目撃される', when: (c) => c.best >= 12760000 && c.best < 12842000 },
  // ---- M6：空の岩盤（かみなり様）・宇宙・月
  { text: 'ブラジル上空で かみなり。堀田さん、おへそは 出していない', when: (c) => c.best >= 12842000 && c.broken < 11, w: 2 },
  { text: '堀田さん、宇宙に 到達。ヘルメットは 金魚鉢（洗ってある）', when: (c) => c.broken >= 11, w: 3 },
  { text: 'かみなり様、町内会に 加入。太鼓の練習は 夜9時まで', when: (c) => c.broken >= 11, w: 1.5 },
  { text: 'かみなり様の 太鼓、公民館に 寄贈。鳴らすと 雨', when: (c) => c.broken >= 11 },
  { text: 'とら柄のパンツ、商店街で 発売。かみなり様 公認', when: (c) => c.broken >= 11 },
  { text: '宇宙の回覧板、とどく。「月で もちつき大会」', when: (c) => c.broken >= 11 },
  { text: '堀田さんちの穴、宇宙から 見える。点', when: (c) => c.broken >= 11 && c.best >= 30000000 },
  { text: '人工衛星、堀田さんを よける。おたがいに 会釈', when: (c) => c.broken >= 11 && c.best >= 50000000 },
  { text: '月まで あと半分。トシ子さん「お弁当、2つ いるわね」', when: (c) => c.best >= 200000000 && c.broken < 12, w: 2 },
  { text: '月が 大きく 見える。町内会、お月見の 準備に 入る', when: (c) => c.best >= 300000000 && c.broken < 12, w: 2 },
  { text: '月のうさぎ、もちつきの 手を 止めて 下を 見る', when: (c) => c.best >= 380000000 && c.broken < 12, w: 2 },
  // ---- M6：月に着いたあと（エンディングのあと。掘るのは おしまい）
  { text: '堀田さんちの穴、月に 到達。町内会は 静観', when: (c) => c.broken >= 12, w: 3 },
  { text: '堀田さん（67）、月で「……着いた」', when: (c) => c.broken >= 12, w: 2 },
  { text: 'ポチ、月の犬と 友だちに。毎晩 糸電話', when: (c) => c.broken >= 12, w: 2 },
  { text: '月のうさぎの おもち、町内に くばられる。やわらかい', when: (c) => c.broken >= 12 },
  { text: '町内会、穴の 埋め戻しを 終了。「月に つながっているので」', when: (c) => c.broken >= 12 },
  { text: '月の もちつき大会、町内会から 3名 参加', when: (c) => c.broken >= 12 },
  { text: 'ユウタくんの自由研究「穴」、月で 完結。原稿用紙 4万枚', when: (c) => c.broken >= 12 },
  { text: '佐藤さん、月の土の 買い取りを 開始。トラックは 3台目', when: (c) => c.broken >= 12 },
  { text: '今夜は 満月。穴の 向こうに うさぎが 見える', when: (c) => c.broken >= 12 },

  // ---- M5.1：深い地層の設備の「その後」（建てて、大きくするほど 話が進む：続きが気になる）
  { text: '堀田さんちの穴の中に 大きな足あと', when: (c) => has('dino')(c) && c.garden.dino === 0 },
  { text: '堀田ザウルスパーク 開園。恐竜は 動かない', when: built('dino'), w: 1.5 },
  { text: 'ザウルスパーク、修学旅行の 定番に。恐竜は まだ 動かない', when: built('dino', 10) },
  { text: '恐竜のいる町、観光大使に ポチを 任命', when: built('dino', 20) },
  { text: '堀田の天然水、町内の自販機に。1本 100円', when: built('water'), w: 1.5 },
  { text: '堀田の天然水、「地底の味がする」と 評判。地底の味は 不明', when: built('water', 10) },
  { text: '堀田ウォーター、海外へ 輸出。ラベルは 手書き', when: built('water', 20) },
  { text: '民宿ほった、地底人の予約で いっぱい。地上の人は 泊まれない', when: built('inn'), w: 1.5 },
  { text: '民宿ほった、朝ごはんが 評判。トシ子さんの 漬物', when: built('inn', 10) },
  { text: 'ホテル堀田 地底、星が つく。地底なので 星は 見えない', when: built('inn', 20) },
  { text: '温泉まんじゅう工場、試運転。1個目は 町内会長が 食べた', when: built('manju'), w: 1.5 },
  { text: 'マントル温泉まんじゅう、行列 2時間。最後尾は 地底', when: built('manju', 10) },
  { text: 'まんじゅう世界本社、ブラジルにも 出店。あんこは 甘め', when: built('manju', 20) },
  { text: '堀田電力、営業開始。町内の街灯が 少し 明るい', when: built('geo'), w: 1.5 },
  { text: '堀田電力、全国に 送電。請求書は 手書き', when: built('geo', 10) },
  { text: '地球まるごと堀田電力、停電ゼロ。堀田さんは 寝ている', when: built('geo', 20) },
  { text: '堀田商事 ブラジル支店、開店。店長は 現地の人。ポチの写真が かざってある', when: built('brazil'), w: 1.5 },
  { text: 'ブラジル支店から コーヒー豆。トシ子さん「お茶のほうが いい」', when: built('brazil', 10) },
  { text: '堀田商事、地球の 両側に 支店。間は 穴で つながっている', when: built('brazil', 20) },
  { text: '堀田遊覧気球、初フライト。町内会長が 手を ふる', when: built('balloon'), w: 1.5 },
  { text: '遊覧気球から 町内を 一望。堀田さんちの穴は 見えない（細い）', when: built('balloon', 10) },
  { text: '空の堀田観光、ブラジル側でも 人気。気球は 手作り', when: built('balloon', 20) },
  { text: '堀田衛星放送、開局。番組は 穴の中の 生中継のみ', when: built('eisei'), w: 1.5 },
  { text: 'BSほった、視聴率 1位。ずっと 穴', when: built('eisei', 10) },
  { text: '宇宙まるごと堀田放送、月にも 電波。うさぎも 見ている', when: built('eisei', 20) },

  // ---- M5.1：いつでも（ふえた分）
  { text: '本日の穴の天気：ところにより 土', when: always },
  { text: '町内の地図、更新。堀田さんちの ところに「穴」', when: always },
  { text: '郵便局「堀田さんちの郵便受け、穴に 落とさないように」', when: always },
  { text: '回覧板の はんこ欄、堀田さんの ところだけ 土', when: always },
  { text: '町内の落とし物：軍手（片方）。穴の近くで', when: always },
  { text: '商店街の くじびき、1等は スコップ', when: always },
  { text: '堀田さん、本日も 6時に 起床。トシ子さん談', when: always },
  { text: '町内会、「穴の見学は 静かに」と 呼びかけ', when: always },
  { text: '公民館の書道教室、今月の お題は「穴」', when: always },
  { text: 'クリーニング店、堀田さんの 作業着だけ 別料金', when: always },
  { text: '町内の小学生の なりたい職業 1位、「穴」', when: (c) => c.day >= 10 },
  { text: '佐藤さん、トラックを 買いかえ（2台目）', when: (c) => c.best >= 100 },
  { text: '佐藤さん、土の 置き場に こまる。町内会は 静観', when: (c) => c.best >= 1000 },
  { text: '本日の ポチ：元気', when: (c) => c.pochiLv > 0 },

  // ---- M6.1：月の設備（建てた段で 話が進む）
  { text: '月の犬小屋に 表札。「ポチ（別荘）」', when: onMoon('inugoya'), w: 2 },
  { text: '月の犬御殿、地球からも 見えると 天文台', when: onMoon('inugoya', 3) },
  { text: 'うさぎのもち屋 開店。行列は 月面で 最長', when: onMoon('mochi'), w: 2 },
  { text: '堀田もち、町内会の 敬老会で 配布へ', when: onMoon('mochi', 3) },
  { text: 'クレーターの湯、のぼせた人 ゼロ。重力が 弱いため', when: onMoon('yu'), w: 2 },
  { text: '月の健康ランド、マントル温泉と 相互割引', when: onMoon('yu', 3) },
  { text: '地球見ベンチ 設置。「うちの屋根が 見えた」と堀田さん', when: onMoon('miharashi'), w: 2 },
  { text: '地球見タワー、晴れた日は トシ子さんの洗濯物まで 見える', when: onMoon('miharashi', 4) },
  { text: '糸電話ボックス 開通。通話料 10円、往復 2.6秒', when: onMoon('denwa'), w: 2 },
  { text: '糸の光回線、町内会の回覧板が 月まで 回るように', when: onMoon('denwa', 4) },
  { text: '月の縁側 完成。座布団は 3枚', when: onMoon('bessou'), w: 2 },
  { text: '月の堀田町、町内会長に うさぎさんが 就任', when: onMoon('bessou', 4), w: 3 },
];
