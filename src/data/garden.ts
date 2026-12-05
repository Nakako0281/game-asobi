// 庭の設備（大物を掘り当てると建てられる）のテキスト。トーン：真顔のシュール
// 規模だけが異常になっていくのに、誰もおどろかない
import type { FacilityId } from '../balance';

export interface FacilityInfo {
  /** 掘り当てたときの見出し */
  find: string;
  /** 設備の名前（Lv の段階ごと。5Lvごとに変わる） */
  names: string[];
  /** 掘り当てたときのトシ子さん */
  findLine: string;
  /** 建てたときのトシ子さん */
  buildLine: string;
  /** まだ掘り当てていないとき、札に出すヒント */
  hint: string;
}

export const FACILITY_INFO: Record<FacilityId, FacilityInfo> = {
  well: {
    find: '水脈を 掘り当てた！',
    names: ['井戸', '冷やしスイカ屋', 'スイカ直売所', 'スイカ農協'],
    findLine: 'あら、水が出たわね。スイカでも 冷やす？',
    buildLine: 'スイカ、1玉 300円で 売れたわよ',
    hint: 'なにか 冷たいものが ある',
  },
  onsen: {
    find: '温泉を 掘り当てた！',
    names: ['堀田の湯', '堀田の湯（露天）', '堀田温泉旅館', '堀田温泉郷'],
    findLine: 'お湯が出たわよ。……入っていく？',
    buildLine: '町内会長さんが 入りに来たわよ。なにも言わなかったけど',
    hint: 'なにか あたたかい',
  },
  oil: {
    find: '石油を 掘り当てた！',
    names: ['堀田石油', '堀田石油（株）', '堀田石油ホールディングス', '堀田エネルギー'],
    findLine: '黒いのが出たわね。洗濯物、しまっとくわ',
    buildLine: '佐藤さんが 灯油を買いに来たわよ',
    hint: 'なにか くさい',
  },
  museum: {
    find: '遺跡を 掘り当てた！',
    names: ['堀田家資料館', '堀田家博物館', '国立堀田博物館', '世界堀田遺産'],
    findLine: '昔の人も 掘ってたのね。……血筋かしら',
    buildLine: '修学旅行の バスが 来たわよ',
    hint: 'なにか ふるい',
  },
};

/** 家が増築されたとき（段階ごと） */
export const HOUSE_LINES: Record<number, string> = {
  1: '物置、建てといたわよ',
  2: 'お父さん、2階が できたわよ',
  3: '玄関に のれん かけといたわ',
  4: '家、金色に してみたの',
  5: 'お父さん、家が 塔に なったわよ',
};
