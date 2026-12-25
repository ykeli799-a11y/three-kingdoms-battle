/**
 * Source catalogue for the first Eastern Han Central Plains geography slice.
 * CHGIS records were consulted only as research leads and are not redistributed.
 */
export const GEOGRAPHY_SOURCES_V1 = Object.freeze([
  {
    sourceId: "hou_hanshu_junguo_zhi",
    title: "《後漢書·郡國志》",
    url: "https://www.shidianguji.com/zh/book/HY2998/chapter/1kvp7pinfntid",
    publisher: "識典古籍",
    sourceType: "primary_text",
    notes: "Eastern Han administrative gazetteer. Lists 河南尹、滎陽 and 陳留郡 counties; supports the existence and administrative context of the named places, not modern coordinates."
  },
  {
    sourceId: "luoyang_henan_gov",
    title: "河南省人民政府：東漢至北魏洛陽故城遺址",
    url: "https://english.henan.gov.cn/2023/01-09/2669530.html",
    publisher: "河南省人民政府",
    sourceType: "official_heritage_record",
    notes: "Identifies the Eastern Han to Northern Wei Luoyang city site and places it on the Yiluo Plain east of modern Luoyang."
  },
  {
    sourceId: "luoyang_site_coordinates",
    title: "漢魏洛陽故城座標與遺址資訊",
    url: "https://zh.wikipedia.org/wiki/%E6%B1%89%E9%AD%8F%E6%B4%9B%E9%98%B3%E6%95%85%E5%9F%8E",
    publisher: "維基百科（彙整公開遺址資訊）",
    sourceType: "coordinate_reference",
    notes: "Used only for an approximate representative point of the archaeological site; not a surveyed city-centre coordinate."
  },
  {
    sourceId: "hulao_xingyang_gov",
    title: "荥阳市人民政府：荥阳与虎牢关、成皋城遗址",
    url: "https://www.xingyang.gov.cn/bmdt/9869939.jhtml",
    publisher: "荥阳市人民政府",
    sourceType: "official_local_history",
    notes: "Describes Hulao Pass, its strategic position, historical names and the Chenggao city remains in the Hulao area."
  },
  {
    sourceId: "hulao_pass_coordinates",
    title: "Hulao Pass location reference",
    url: "https://en.wikipedia.org/wiki/Hulao_Pass",
    publisher: "Wikipedia",
    sourceType: "coordinate_reference",
    notes: "Used as an approximate map point for the pass area; the exact ancient gate and fortification footprint requires archaeological confirmation."
  },
  {
    sourceId: "chenliu_historical_geography",
    title: "《欽定古今圖書集成·職方典·陳留縣》",
    url: "https://zh.wikisource.org/zh-hans/%E6%AC%BD%E5%AE%9A%E5%8F%A4%E4%BB%8A%E5%9C%96%E6%9B%B8%E9%9B%86%E6%88%90/%E6%96%B9%E8%BC%BF%E5%BD%99%E7%B7%A8/%E8%81%B7%E6%96%B9%E5%85%B8/%E7%AC%AC0373%E5%8D%B7",
    publisher: "維基文庫",
    sourceType: "historical_geography_text",
    notes: "Records the Han-era Chenliu county seat as an older walled site north of the later county seat; exact modern identification is uncertain."
  },
  {
    sourceId: "chenliu_modern_reference",
    title: "GeoNames: Chenliu populated place",
    url: "https://www.geonames.org/1815102/chenliu.html",
    publisher: "GeoNames",
    sourceType: "modern_coordinate_reference",
    notes: "Provides the modern Chenliu town reference point. The ancient-city point in this data set is offset north using the historical gazetteer's approximate '20 li north' description and is explicitly low-confidence."
  },
  {
    sourceId: "chenliu_local_gov",
    title: "河南政務服務網：陳留鎮簡介",
    url: "https://www.hnzwfw.gov.cn/410212101000/detail.html?region=410212101000",
    publisher: "河南政務服務網",
    sourceType: "official_local_geography",
    notes: "Confirms the modern Chenliu town location relative to Kaifeng; it is not treated as the exact Han county seat."
  },
  {
    sourceId: "xu_county_history",
    title: "建安區人民政府：許縣歷史沿革",
    url: "https://www.jianan.gov.cn/jagk/002002/subpage.html",
    publisher: "許昌市建安區人民政府",
    sourceType: "official_local_history",
    notes: "States that Xu County was established in the Han period and that Cao Cao moved the Han court to Xu in 196 CE; supports the distinction between 許縣 and the later 許都."
  },
  {
    sourceId: "xu_site_archaeology",
    title: "許昌市人民政府：漢魏許都故城遺址考古勘探",
    url: "https://www.xuchang.gov.cn/zjxc/005010/20251205/49e3c6e9-df14-4442-a9d5-10c356cc2676.html",
    publisher: "許昌市人民政府",
    sourceType: "official_archaeology_record",
    notes: "Locates the Han-Wei Xudu archaeological site around Zhangpan Town and identifies it as the place to which the Han emperor was moved in the late Eastern Han."
  },
  {
    sourceId: "xu_site_coordinates",
    title: "Amap: 漢魏許都故城遺址",
    url: "https://www.amap.com/place/B017600REV",
    publisher: "高德地圖",
    sourceType: "coordinate_reference",
    notes: "Used as an approximate representative coordinate for the archaeological site, not as a claim that the modern Xuchang city centre was the Han county seat."
  },
  {
    sourceId: "zhongmu_ancient_city",
    title: "大河網：七年自證「我是我」——發現古中牟城牆",
    url: "https://news.dahe.cn/2023/07-03/1264045.html",
    publisher: "大河網（引述中牟縣文化廣電旅遊體育局）",
    sourceType: "archaeology_news_report",
    notes: "報導中牟縣城東關洞上村發現古城牆，初步判定為中牟城遺址；指出最上層夯土可追溯漢代，具體年代與範圍仍待研究。"
  },
  {
    sourceId: "zhongmu_dongguan_coordinates",
    title: "中牟縣東關村地理位置參照",
    url: "https://haiba.cn/zhongmu_1576/",
    publisher: "綠獅海拔相機（地名座標彙整）",
    sourceType: "modern_coordinate_reference",
    notes: "東關村現代代表點，用於定位古城牆報導所指東關區域；不是考古城牆的精確測量座標。"
  },
  {
    sourceId: "ye_county_dila",
    title: "中央研究院地名規範資料庫：鄴縣",
    url: "https://authority.dila.edu.tw/place/search.php?code=PL000000001468",
    publisher: "中央研究院地名規範資料庫",
    sourceType: "historical_place_authority",
    notes: "用作東漢鄴縣歷史地名與代表位置的參考；座標是歷史地名代表點，不是190年城牆或韓馥營帳的精確測量點。"
  },
  {
    sourceId: "guandu_battle_location",
    title: "官渡古戰場位置與歷史沿革",
    url: "https://travel.sina.com.cn/spot/guandgzc.html?from=wap",
    publisher: "新浪旅遊（地方文史資料彙整）",
    sourceType: "historical_battlefield_reference",
    notes: "將官渡古戰場定位於中牟縣城東北約2.5公里官渡橋村一帶，並記錄建安五年（200）官渡之戰；不代表整個戰場邊界已精確測定。"
  },
  {
    sourceId: "guandu_bridge_coordinates",
    title: "Amap：官渡橋村地理座標",
    url: "https://www.amap.com/place/B01730HW08",
    publisher: "高德地圖",
    sourceType: "modern_coordinate_reference",
    notes: "官渡橋村代表點，用作官渡渡口/戰場走廊的近似座標，不是古渡口的考古測量點。"
  },
  {
    sourceId: "yingchuan_commandery_dila",
    title: "中央研究院地名規範資料庫：潁川郡（東漢郡級行政中心）",
    url: "https://authority.dila.edu.tw/place/search.php?code=PL000000024924",
    publisher: "中央研究院地名規範資料庫",
    sourceType: "historical_place_authority",
    notes: "確認東漢24至220年間潁川郡級行政中心位於今河南禹州一帶；資料庫原始座標為GRS67，本地圖不直接將該座標冒充WGS84。"
  },
  {
    sourceId: "yangzhai_modern_reference",
    title: "禹州市地理位置參照",
    url: "https://en.wikipedia.org/wiki/Yuzhou,_Henan",
    publisher: "公開地理座標彙整",
    sourceType: "modern_coordinate_reference",
    notes: "只用現代禹州市代表座標作陽翟區域的低可信度地圖定位；不代表東漢陽翟城牆、城門或郡治建築的精確位置。"
  },
  {
    sourceId: "wan_city_archaeology_2024",
    title: "Animal use in Han dynasty cities: Zooarchaeological evidence from Yishengci, Nanyang",
    url: "https://doi.org/10.1016/j.ara.2024.100514",
    publisher: "Archaeological Research in Asia / Elsevier",
    sourceType: "peer_reviewed_archaeology",
    notes: "2024年研究指出漢代宛城為南陽郡治，並定位漢代宛城遺址於今南陽市宛城區；研究同時說明古城邊界仍未完全確定。"
  },
  {
    sourceId: "wan_city_site_coordinates",
    title: "漢宛城遺址座標參照",
    url: "https://zh.wikipedia.org/wiki/宛城遗址",
    publisher: "公開遺址座標彙整",
    sourceType: "coordinate_reference",
    notes: "僅用作漢宛城遺址區域代表點；不代表190年城牆邊界或精確城門位置。"
  },
  {
    sourceId: "henei_commandery_dila",
    title: "中央研究院地名規範資料庫：東漢河內郡治懷縣",
    url: "https://authority.dila.edu.tw/place/search.php?code=PL000000024557",
    publisher: "中央研究院地名規範資料庫",
    sourceType: "historical_place_authority",
    notes: "記錄東漢24至220年河內郡級行政中心在懷縣；條目座標使用GRS67，本專案不直接將其當成WGS84城址座標。"
  },
  {
    sourceId: "huai_county_site_wuzhi_annals",
    title: "《武陟縣志》卷十九：懷縣故城",
    url: "https://www.shidianguji.com/zh/book/NLG312001059871/chapter/1l3gt5qinsmix",
    publisher: "識典古籍",
    sourceType: "historical_geography_text",
    notes: "記載懷城即漢懷縣故城，在後世武陟縣西十一里張村一帶；僅提供區域方位，不代表精確城牆座標。"
  },
  {
    sourceId: "wuzhi_modern_reference",
    title: "武陟縣現代地理位置",
    url: "https://mapcarta.com/15927364",
    publisher: "OpenStreetMap / GeoNames 彙整",
    sourceType: "modern_coordinate_reference",
    notes: "以現代武陟縣代表點作為懷縣故城區域定位的方向基準，再依縣志所載向西偏移估算；不是漢代城址測量點。"
  },
  {
    sourceId: "pingyu_historical_seat",
    title: "《讀史方輿紀要》卷五十：平輿城",
    url: "https://zh.wikisource.org/zh/%E8%AE%80%E5%8F%B2%E6%96%B9%E8%BC%BF%E7%B4%80%E8%A6%81/%E5%8D%B7%E4%BA%94%E5%8D%81",
    publisher: "維基文庫",
    sourceType: "historical_geography_text",
    notes: "記載漢置平輿縣並為汝南郡治；所述古城位置相對後世府城，不能直接視為現代平輿縣城中心或精確漢代城址。"
  },
  {
    sourceId: "pingyu_modern_reference",
    title: "平輿縣現代地理位置",
    url: "https://mapcarta.com/15942914",
    publisher: "OpenStreetMap / GeoNames 彙整",
    sourceType: "modern_coordinate_reference",
    notes: "只用現代平輿縣代表點作汝南地區的低可信度區域定位；漢代平輿故城與現代縣城的精確重合關係未確認。"
  },
  {
    sourceId: "mengjin_ferry_eight_passes",
    title: "孟津地名探究：孟津渡與小平津的區別",
    url: "https://www.thepaper.cn/newsDetail_forward_29151789",
    publisher: "澎湃新聞政務號（引述《孟津縣志》）",
    sourceType: "historical_local_geography",
    notes: "指出孟津渡與東漢184年設置的小平津是不同渡口，並列入洛陽八關；渡口群位置因黃河改道仍有爭議。"
  },
  {
    sourceId: "mengjin_ferry_research",
    title: "人文地理：孟津渡渡口分布與位置考證",
    url: "https://www.jstage.jst.go.jp/article/jjhg/72/1/72_21/_pdf",
    publisher: "人文地理學會",
    sourceType: "peer_reviewed_historical_geography",
    notes: "研究討論孟津渡南北兩岸多處渡口及其位置辨識問題；本專案只標示渡口區域，不指定未經證實的精確登岸點。"
  },
  {
    sourceId: "huimeng_modern_reference",
    title: "會盟鎮現代地理位置",
    url: "https://mapcarta.com/29800132",
    publisher: "OpenStreetMap / GeoNames 彙整",
    sourceType: "modern_coordinate_reference",
    notes: "以會盟鎮作孟津古渡區域的現代定位參考；不是漢代孟津渡、孟津關或小平津的精確座標。"
  },
  {
    sourceId: "puyang_gaocheng_archaeology",
    title: "河南省文物考古研究院：2020年度濮陽高城遺址發掘",
    url: "https://www.hnswwkgyjy.cn/NewsView.php?News_ID=2052",
    publisher: "河南省文物考古研究院",
    sourceType: "official_archaeology_record",
    notes: "高城遺址位於濮陽縣五星鄉西高城村一帶，城牆地層包含秦漢時段；與其他研究合讀，作濮陽古城區域定位依據，不宣稱漢代城牆全部保存。"
  },
  {
    sourceId: "puyang_dongjun_historical_seat",
    title: "袁廣闊：河南黃河故道兩岸古文化資源保護和利用探索",
    url: "https://www.aisixiang.com/data/190062.html",
    publisher: "愛思想（考古研究者文章）",
    sourceType: "historical_archaeology_research",
    notes: "指出濮陽高城遺址與秦漢東郡郡治所在地的歷史地理關係；本專案據此標示濮陽區域，不推定190年具體守將或勢力歸屬。"
  },
  {
    sourceId: "puyang_gaocheng_coordinates",
    title: "濮陽衛國故城／高城遺址代表座標",
    url: "https://zh.wikipedia.org/wiki/%E6%BF%AE%E9%99%BD%E8%A1%9B%E5%9C%8B%E6%95%85%E5%9F%8E",
    publisher: "公開文物地理資訊彙整",
    sourceType: "coordinate_reference",
    notes: "使用高城遺址公開代表點作區域定位；遺址範圍廣大，代表點不等於東漢城門或城牆中心。"
  },
  {
    sourceId: "liyang_city_archaeology",
    title: "河南省文物考古研究院：浚縣黎陽城遺址考古調查及勘探",
    url: "https://www.hnswwkgyjy.cn/ueditor/php/upload/file/20200918/1600400874947904.pdf",
    publisher: "河南省文物考古研究院",
    sourceType: "official_archaeology_record",
    notes: "考古調查指出黎陽城遺址位於浚縣黎陽街道河道村東，為西漢至北宋故城；本專案以現代黎陽區域代表點定位，非精確城址中心。"
  },
  {
    sourceId: "liyang_han_county_history",
    title: "《嘉慶重修一統志》：黎陽故城",
    url: "https://zh.wikisource.org/zh/%E5%98%89%E6%85%B6%E9%87%8D%E4%BF%AE%E4%B8%80%E7%B5%B1%E5%BF%97_%28%E5%9B%9B%E9%83%A8%E5%8F%A2%E5%88%8A%E6%9C%AC%29/%E5%8D%B7%E4%B8%80%E7%99%BE%E4%B9%9D%E5%8D%81%E5%85%AB%E8%87%B3%E4%BA%8C%E7%99%BE",
    publisher: "維基文庫",
    sourceType: "historical_geography_text",
    notes: "記載黎陽故城位於濬縣東北，漢置黎陽縣屬魏郡；行政沿革與現代故城位置仍須分別處理。"
  },
  {
    sourceId: "liyang_modern_reference",
    title: "黎陽廣場與浚縣現代地理參照",
    url: "https://mapcarta.com/W698095140",
    publisher: "OpenStreetMap / GeoNames 彙整",
    sourceType: "modern_coordinate_reference",
    notes: "使用黎陽廣場附近現代代表點作黎陽故城區域定位；古城遺址在河道村東，點位僅作低可信度地圖代表，不表示精確遺址中心。"
  },
  {
    sourceId: "yanjin_lingchang_ferry_history",
    title: "《元和郡縣圖志》卷八：延津即靈昌津",
    url: "https://ctext.org/wiki.pl?chapter=718044&if=gb",
    publisher: "中國哲學書電子化計劃",
    sourceType: "historical_geography_text",
    notes: "記載延津即靈昌津，為黃河渡津地名；具體漢代河道與登岸點隨黃河改道，不能直接以現代縣城中心代表古渡精確位置。"
  },
  {
    sourceId: "yanjin_modern_reference",
    title: "延津縣現代地理位置",
    url: "https://en.wikipedia.org/wiki/Yanjin_County,_Henan",
    publisher: "公開地理座標彙整",
    sourceType: "modern_coordinate_reference",
    notes: "只以現代延津縣代表點標示靈昌津區域的低可信度定位，不代表古渡的精確位置。"
  },
  {
    sourceId: "yellow_river_han_course_research",
    title: "長谷川順二：前漢至東漢黃河河道變遷研究",
    url: "https://www.jstage.jst.go.jp/article/shigaku/123/3/123_KJ00009323521/_article/-char/en",
    publisher: "日本史學會《史學雜誌》",
    sourceType: "peer_reviewed_historical_geography",
    notes: "以文獻、遙測與田野調查研究黃河歷史改道，指出東漢王景治河後的河道與前漢河道不同；本專案只採河道時代區分，不把研究成果簡化成精確座標線。"
  },
  {
    sourceId: "yellow_river_puyang_donge_research",
    title: "長谷川順二：東漢《水經注》黃河古河道復原研究",
    url: "https://toyo-bunko.repo.nii.ac.jp/record/3105/files/Memoirs75_02_Hasegawa.pdf",
    publisher: "東洋文庫《東洋學報》",
    sourceType: "peer_reviewed_historical_geography",
    notes: "研究以《水經注》、遙測與田野調查復原後漢黃河河道，涵蓋今河南濮陽至山東東阿、聊城一帶；可支持河道區域與時代背景，不能直接當成190年精確河槽測量。"
  },
  {
    sourceId: "luoyang_basin_river_course_research",
    title: "尹玲玲、羅麗娟：漢魏隋唐洛陽盆地河流變遷",
    url: "https://www.lsdlyj.com.cn/EN/Y2024/V44/I1",
    publisher: "《歷史地理研究》",
    sourceType: "peer_reviewed_historical_geography",
    notes: "研究伊水、洛水、瀍水、澗水在漢魏隋唐的流向與河槽變化；指出伊水與洛水受地質構造影響且匯流位置曾變遷。本專案只用作區域水系方向參考。"
  },

]);