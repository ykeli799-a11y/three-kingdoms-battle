/**
 * Historical notes for the opening of the 190 CE anti-Dong Zhuo coalition.
 * Camp labels are historical place names, not playable city ownership or map nodes.
 */
export const SCENARIO_190_HISTORY = Object.freeze({
  scenarioId: "scenario_190_anti_dong_zhuo",
  year: 190,
  startLabel: "初平元年正月",
  sources: [
    { id: "sanguozhi_wudi_ji", title: "《三國志·魏書·武帝紀》", url: "https://www.sanguozhi.wiki/zh-Hant/chapters/001", type: "primary_text" },
    { id: "houhanshu_xiaoxiandi_ji", title: "《後漢書·孝獻帝紀》", url: "https://zh.wikisource.org/zh-hant/後漢書/卷9", type: "primary_text" },
    { id: "zizhi_tongjian_han_51", title: "《資治通鑑》卷五十九・漢紀五十一", url: "https://www.gxdq.com/a/55f/145056d.html", type: "historical_chronicle" }
  ],
  events: [
    {
      id: "190_first_month_coalition",
      date: "初平元年・正月",
      title: "關東州郡起兵討董",
      summary: "袁術、韓馥、孔伷、劉岱、王匡、袁紹、張邈、張超、橋瑁、袁遺、鮑信等州郡長官起兵，推舉袁紹為盟主；曹操以行奮武將軍身分參與。",
      sourceIds: ["sanguozhi_wudi_ji"]
    },
    {
      id: "190_second_month_capital_move",
      date: "初平元年・二月",
      title: "獻帝遷都長安",
      summary: "董卓挾持獻帝西遷長安，自己仍留屯洛陽，並焚燒宮室。這是洛陽局勢劇變的關鍵事件。",
      sourceIds: ["sanguozhi_wudi_ji", "houhanshu_xiaoxiandi_ji"]
    },
    {
      id: "190_second_month_bianshui",
      date: "初平元年・起兵會盟後",
      title: "曹操西進成皋，汴水交戰",
      summary: "曹操在酸棗會合義軍後主張進軍，隨後西向成皋；張邈遣衛茲分兵相助，曹軍在滎陽汴水一帶遭遇董卓部將徐榮，交戰失利。此段行動次序依《三國志·武帝紀》記載整理，不將其硬定為二月某日。",
      sourceIds: ["sanguozhi_wudi_ji"]
    }
  ],
  coalitionLeaders: [
    { name: "袁紹", office: "勃海太守", deployment: "屯河內" },
    { name: "袁術", office: "後將軍", deployment: "屯魯陽（南陽郡）" },
    { name: "韓馥", office: "冀州牧", deployment: "留鄴" },
    { name: "孔伷", office: "豫州刺史", deployment: "屯潁川" },
    { name: "劉岱", office: "兗州刺史", deployment: "屯酸棗" },
    { name: "張邈", office: "陳留太守", deployment: "屯酸棗" },
    { name: "張超", office: "廣陵太守", deployment: "與兄張邈等屯酸棗" },
    { name: "王匡", office: "河內太守", deployment: "與袁紹屯河內" },
    { name: "橋瑁", office: "東郡太守", deployment: "屯酸棗" },
    { name: "袁遺", office: "山陽太守", deployment: "屯酸棗" },
    { name: "鮑信", office: "濟北相", deployment: "史料此段未明載其當時駐地" },
    { name: "曹操", office: "行奮武將軍", deployment: "189年冬於己吾起兵；190年初與義軍屯酸棗，後西進成皋" }
  ],
  cityNotes: {
    city_luoyang: {
      title: "董卓留屯雒陽",
      text: "190年二月，董卓遷獻帝至長安，自己仍留屯洛陽並焚燒宮室。這是當季重要史事；本城的控制與朝廷遷移不能混為一談。"
    },
    city_chenliu: {
      title: "張邈任陳留太守",
      text: "張邈以陳留太守身分參與討董聯盟。曹操曾到陳留散家財、募集義兵，並於189年冬在己吾起兵；不能因此直接推定190年陳留城由曹操統治。"
    },
    city_ye: {
      title: "韓馥留鄴",
      text: "初平元年討董聯軍起兵時，史料記載冀州牧韓馥留鄴。本劇本據其官職與駐地，將鄴設定為韓馥勢力的行政根據城；這是對政治控制的合理推定，不代表史料記載了城內兵力、人口或城防數字。"
    },
    city_xu: {
      title: "許縣的勢力歸屬待考",
      text: "目前可確認許縣的漢代縣治背景與地理位置，但尚無足夠直接史料確認190年此城由哪一方實際控制，因此暫不指定勢力。"
    },
    city_zhongmu: {
      title: "中牟的勢力歸屬待考",
      text: "目前可確認中牟屬東漢河南尹的行政地理脈絡，但尚無足夠直接史料確認190年此城的實際控制者，因此暫不指定勢力。"
    }
  }
});
