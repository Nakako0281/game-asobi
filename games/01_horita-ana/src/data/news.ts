// 町内ニュース（画面の上を流れる回覧板）。M4 で、日付と自分の進み具合で記事を選ぶようにした
//
// M4 のプレイテスト Ⓑ「掲示板の情報が増えたら楽しい。ユウタくんのこととか、時事的なこととか、お盆とか夏休みあと何日とか」
//   - 同じ記事ばかりだと慣れる（Schultz 1997）。新しいこと自体が報酬になる（Bunzeck & Düzel 2006）
//   - 自分に関係する情報は目に留まりやすい（自己関連づけ効果：Rogers, Kuiper & Kirker 1977）→ 自分が掘った深さ・建てた設備・割った岩盤の記事
//   - 「時事」は、ゲームの中の世界の出来事だけにする（現実のニュースは書かない：すぐ古くなり、作り話の本当のニュースになる）。
//     日付は「遊んだ日数」で進むので、現実の日付で急かすことはない（あと何日、は ゲームの中の夏休みの話）
// トーン：真顔のシュール。規模だけが異常なのに、町はふつうに暮らしている
import { FACILITY_IDS, type FacilityId } from '../balance';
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
  { text: '堀田さん、空を 掘りはじめる。理由は 言わない', when: (c) => c.broken >= 10 && c.best >= 12800000, w: 2 },
  { text: 'ブラジル上空で 土のようなものが 降る。佐藤さん 買い取り', when: (c) => c.broken >= 10 && c.best >= 13000000 },
  { text: '気象庁「上空に 堀田さん。天気には 影響なし」', when: (c) => c.broken >= 10 && c.best >= 14000000 },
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
];
