/**
 * 南高嘉完整行政區對照表、鄰近區域推薦表與地標反查字典
 * 臺南市 (37 區) / 高雄市 (38 區) / 嘉義市 (2 區) / 嘉義縣 (18 鄉鎮市)
 */

export const CITIES = ['臺南市', '高雄市', '嘉義市', '嘉義縣'];

export const UNKNOWN_DISTRICT = '待確認區';

export const DEFAULT_PINNED_DISTRICTS = [
  { city: '臺南市', district: '安南區' },
  { city: '臺南市', district: '安定區' },
  { city: '臺南市', district: '善化區' },
  { city: '臺南市', district: '佳里區' },
];

export const DISTRICTS_BY_CITY = {
  臺南市: [
    '中西區', '東區', '南區', '北區', '安平區', '安南區',
    '永康區', '歸仁區', '新化區', '左鎮區', '玉井區', '楠西區',
    '南化區', '仁德區', '關廟區', '龍崎區', '官田區', '麻豆區',
    '佳里區', '西港區', '七股區', '將軍區', '學甲區', '北門區',
    '新營區', '後壁區', '白河區', '東山區', '六甲區', '下營區',
    '柳營區', '鹽水區', '善化區', '大內區', '山上區', '新市區',
    '安定區',
  ],
  高雄市: [
    '楠梓區', '左營區', '鼓山區', '三民區', '鹽埕區', '前金區',
    '新興區', '苓雅區', '前鎮區', '旗津區', '小港區', '鳳山區',
    '大寮區', '鳥松區', '林園區', '仁武區', '大樹區', '大社區',
    '岡山區', '路竹區', '橋頭區', '梓官區', '彌陀區', '永安區',
    '燕巢區', '田寮區', '阿蓮區', '茄萣區', '湖內區', '旗山區',
    '美濃區', '內門區', '杉林區', '甲仙區', '六龜區', '茂林區',
    '桃源區', '那瑪夏區',
  ],
  嘉義市: ['東區', '西區'],
  嘉義縣: [
    '太保市', '朴子市', '布袋鎮', '大林鎮', '民雄鄉', '溪口鄉',
    '新港鄉', '六腳鄉', '東石鄉', '義竹鄉', '鹿草鄉', '水上鄉',
    '中埔鄉', '竹崎鄉', '梅山鄉', '番路鄉', '大埔鄉', '阿里山鄉',
  ],
};

/**
 * 同縣市生活圈鄰近區提示（用於 0 活動區點擊時優先推薦鄰近有活動的行政區）
 */
export const DISTRICT_NEIGHBORS = {
  臺南市: {
    安南區: ['安定區', '北區', '安平區', '西港區', '永康區', '中西區'],
    安定區: ['善化區', '安南區', '西港區', '新市區', '麻豆區', '佳里區'],
    善化區: ['安定區', '新市區', '麻豆區', '官田區', '大內區', '山上區'],
    佳里區: ['西港區', '麻豆區', '學甲區', '將軍區', '七股區', '安定區'],
    中西區: ['北區', '東區', '南區', '安平區', '永康區'],
    東區: ['中西區', '北區', '南區', '永康區', '仁德區'],
    仁德區: ['東區', '南區', '歸仁區', '永康區', '關廟區'],
    永康區: ['東區', '北區', '新市區', '安南區', '仁德區', '歸仁區'],
    新市區: ['善化區', '安定區', '永康區', '新化區', '山上區'],
    安平區: ['中西區', '南區', '北區', '安南區'],
    北區: ['中西區', '東區', '安南區', '永康區', '安平區'],
    南區: ['中西區', '東區', '安平區', '仁德區'],
    麻豆區: ['善化區', '佳里區', '安定區', '西港區', '官田區', '下營區'],
    西港區: ['佳里區', '安定區', '安南區', '麻豆區', '七股區'],
    新營區: ['鹽水區', '柳營區', '後壁區', '下營區', '白河區'],
  },
  高雄市: {
    左營區: ['鼓山區', '楠梓區', '三民區', '仁武區', '鹽埕區'],
    鹽埕區: ['鼓山區', '前金區', '旗津區', '苓雅區', '三民區'],
    鼓山區: ['左營區', '鹽埕區', '三民區', '前金區'],
    鳳山區: ['苓雅區', '三民區', '前鎮區', '鳥松區', '大寮區', '小港區'],
    三民區: ['左營區', '鼓山區', '新興區', '前金區', '苓雅區', '鳳山區', '仁武區'],
    前鎮區: ['苓雅區', '鳳山區', '小港區', '旗津區', '鹽埕區'],
    苓雅區: ['前金區', '新興區', '前鎮區', '鳳山區', '三民區', '鹽埕區'],
    楠梓區: ['左營區', '橋頭區', '仁武區', '大社區', '梓官區'],
    岡山區: ['橋頭區', '燕巢區', '路竹區', '永安區', '梓官區'],
  },
  嘉義市: {
    東區: ['西區'],
    西區: ['東區'],
  },
  嘉義縣: {
    太保市: ['朴子市', '水上鄉', '六腳鄉', '新港鄉', '民雄鄉', '鹿草鄉'],
    民雄鄉: ['新港鄉', '溪口鄉', '大林鎮', '竹崎鄉', '太保市'],
    朴子市: ['太保市', '六腳鄉', '東石鄉', '布袋鎮', '鹿草鄉'],
    水上鄉: ['太保市', '中埔鄉', '鹿草鄉'],
  },
};

/**
 * 地標反查行政區字典 (venue_to_district)
 * 支援「臺/台」自動容錯（比對前會統一將「台」轉「臺」）
 */
export const VENUE_TO_DISTRICT = [
  // 臺南市
  { keyword: '善化糖廠', city: '臺南市', district: '善化區' },
  { keyword: '深緣及水', city: '臺南市', district: '善化區' },
  { keyword: '南科考古館', city: '臺南市', district: '新市區' },
  { keyword: '樹谷生活科學館', city: '臺南市', district: '新市區' },
  { keyword: '奇美博物館', city: '臺南市', district: '仁德區' },
  { keyword: '十鼓', city: '臺南市', district: '仁德區' },
  { keyword: '仁德糖廠', city: '臺南市', district: '仁德區' },
  { keyword: '臺灣歷史博物館', city: '臺南市', district: '安南區' },
  { keyword: '臺史博', city: '臺南市', district: '安南區' },
  { keyword: '四草', city: '臺南市', district: '安南區' },
  { keyword: '鹿耳門', city: '臺南市', district: '安南區' },
  { keyword: '臺江文化中心', city: '臺南市', district: '安南區' },
  { keyword: '安定保安宮', city: '臺南市', district: '安定區' },
  { keyword: '古寶無患子', city: '臺南市', district: '安定區' },
  { keyword: '蕭壠文化園區', city: '臺南市', district: '佳里區' },
  { keyword: '藍晒圖', city: '臺南市', district: '中西區' },
  { keyword: '臺南美術館', city: '臺南市', district: '中西區' },
  { keyword: '南美館', city: '臺南市', district: '中西區' },
  { keyword: '林百貨', city: '臺南市', district: '中西區' },
  { keyword: '河樂廣場', city: '臺南市', district: '中西區' },
  { keyword: '海安路', city: '臺南市', district: '中西區' },
  { keyword: '神農街', city: '臺南市', district: '中西區' },
  { keyword: '赤崁樓', city: '臺南市', district: '中西區' },
  { keyword: '孔廟', city: '臺南市', district: '中西區' },
  { keyword: '安平古堡', city: '臺南市', district: '安平區' },
  { keyword: '安平樹屋', city: '臺南市', district: '安平區' },
  { keyword: '漁光島', city: '臺南市', district: '安平區' },
  { keyword: '億載金城', city: '臺南市', district: '安平區' },
  { keyword: '臺南文化中心', city: '臺南市', district: '東區' },
  { keyword: '南紡購物中心', city: '臺南市', district: '東區' },
  { keyword: '成功大學', city: '臺南市', district: '東區' },
  { keyword: '水交社', city: '臺南市', district: '南區' },
  { keyword: '黃金海岸', city: '臺南市', district: '南區' },
  { keyword: '臺南市立圖書館新總館', city: '臺南市', district: '永康區' },
  { keyword: '臺南新總館', city: '臺南市', district: '永康區' },
  { keyword: '大東文化藝術中心', city: '高雄市', district: '鳳山區' },
  { keyword: '高雄市立圖書館總館', city: '高雄市', district: '前鎮區' },
  { keyword: '梅嶺美術館', city: '嘉義縣', district: '朴子市' },
  { keyword: '金臻圖書館', city: '嘉義縣', district: '朴子市' },
  { keyword: '嘉義市文化局圖書館', city: '嘉義市', district: '東區' },
  { keyword: '總爺藝文中心', city: '臺南市', district: '麻豆區' },
  { keyword: '七股鹽山', city: '臺南市', district: '七股區' },
  { keyword: '井仔腳', city: '臺南市', district: '北門區' },
  { keyword: '月津港', city: '臺南市', district: '鹽水區' },
  { keyword: '新營文化中心', city: '臺南市', district: '新營區' },
  { keyword: '虎頭埤', city: '臺南市', district: '新化區' },
  { keyword: '左鎮化石園區', city: '臺南市', district: '左鎮區' },
  { keyword: '山上花園水道博物館', city: '臺南市', district: '山上區' },
  { keyword: '三井OUTLET', city: '臺南市', district: '歸仁區' },
  { keyword: '大臺南會展中心', city: '臺南市', district: '歸仁區' },

  // 高雄市
  { keyword: '駁二', city: '高雄市', district: '鹽埕區' },
  { keyword: '大港橋', city: '高雄市', district: '鹽埕區' },
  { keyword: '高雄流行音樂中心', city: '高雄市', district: '鹽埕區' },
  { keyword: '高流', city: '高雄市', district: '鹽埕區' },
  { keyword: '棧貳庫', city: '高雄市', district: '鼓山區' },
  { keyword: '高雄市立美術館', city: '高雄市', district: '鼓山區' },
  { keyword: '高美館', city: '高雄市', district: '鼓山區' },
  { keyword: '內惟藝術中心', city: '高雄市', district: '鼓山區' },
  { keyword: '凹子底', city: '高雄市', district: '鼓山區' },
  { keyword: '西子灣', city: '高雄市', district: '鼓山區' },
  { keyword: '壽山動物園', city: '高雄市', district: '鼓山區' },
  { keyword: '衛武營', city: '高雄市', district: '鳳山區' },
  { keyword: '大東文化藝術中心', city: '高雄市', district: '鳳山區' },
  { keyword: '蓮池潭', city: '高雄市', district: '左營區' },
  { keyword: '見城館', city: '高雄市', district: '左營區' },
  { keyword: '漢神巨蛋', city: '高雄市', district: '左營區' },
  { keyword: '高雄巨蛋', city: '高雄市', district: '左營區' },
  { keyword: '龍虎塔', city: '高雄市', district: '左營區' },
  { keyword: '世運主場館', city: '高雄市', district: '左營區' },
  { keyword: '夢時代', city: '高雄市', district: '前鎮區' },
  { keyword: '高雄展覽館', city: '高雄市', district: '前鎮區' },
  { keyword: '高雄總圖', city: '高雄市', district: '前鎮區' },
  { keyword: 'SKM PARK', city: '高雄市', district: '前鎮區' },
  { keyword: '草衙道', city: '高雄市', district: '前鎮區' },
  { keyword: '中央公園', city: '高雄市', district: '前金區' },
  { keyword: '愛河灣', city: '高雄市', district: '苓雅區' },
  { keyword: '高雄文化中心', city: '高雄市', district: '苓雅區' },
  { keyword: '科工館', city: '高雄市', district: '三民區' },
  { keyword: '橋頭糖廠', city: '高雄市', district: '橋頭區' },
  { keyword: '澄清湖', city: '高雄市', district: '鳥松區' },
  { keyword: '旗津海水浴場', city: '高雄市', district: '旗津區' },
  { keyword: '美濃民俗村', city: '高雄市', district: '美濃區' },
  { keyword: '旗山老街', city: '高雄市', district: '旗山區' },
  { keyword: '佛陀紀念館', city: '高雄市', district: '大樹區' },
  { keyword: '義大世界', city: '高雄市', district: '大樹區' },

  // 嘉義市
  { keyword: '檜意森活村', city: '嘉義市', district: '東區' },
  { keyword: '嘉義公園', city: '嘉義市', district: '東區' },
  { keyword: '嘉義製材所', city: '嘉義市', district: '東區' },
  { keyword: '嘉義市立博物館', city: '嘉義市', district: '東區' },
  { keyword: '蘭潭', city: '嘉義市', district: '東區' },
  { keyword: '嘉義文創園區', city: '嘉義市', district: '西區' },
  { keyword: '嘉義市立美術館', city: '嘉義市', district: '西區' },
  { keyword: '嘉美館', city: '嘉義市', district: '西區' },
  { keyword: '文化路夜市', city: '嘉義市', district: '西區' },
  { keyword: '中正公園', city: '嘉義市', district: '西區' },
  { keyword: '嘉義文化路', city: '嘉義市', district: '西區' },

  // 嘉義縣
  { keyword: '故宮南院', city: '嘉義縣', district: '太保市' },
  { keyword: '蒜頭糖廠', city: '嘉義縣', district: '六腳鄉' },
  { keyword: '高跟鞋教堂', city: '嘉義縣', district: '布袋鎮' },
  { keyword: '東石漁人碼頭', city: '嘉義縣', district: '東石鄉' },
  { keyword: '旺萊山', city: '嘉義縣', district: '民雄鄉' },
  { keyword: '中正大學', city: '嘉義縣', district: '民雄鄉' },
  { keyword: '表演藝術中心', city: '嘉義縣', district: '民雄鄉' },
  { keyword: '新港奉天宮', city: '嘉義縣', district: '新港鄉' },
  { keyword: '佐登妮絲城堡', city: '嘉義縣', district: '大林鎮' },
  { keyword: '太平雲梯', city: '嘉義縣', district: '梅山鄉' },
  { keyword: '奮起湖', city: '嘉義縣', district: '竹崎鄉' },
  { keyword: '阿里山森林遊樂區', city: '嘉義縣', district: '阿里山鄉' },
];

/**
 * 統一將「台」正規化為「臺」並去除多餘空白，方便比對
 */
export function normalizeText(str = '') {
  return String(str).replace(/台/g, '臺').trim();
}

/**
 * 正規化縣市名稱
 */
export function normalizeCity(rawCity = '') {
  const s = normalizeText(rawCity);
  if (!s) return '';
  if (s.includes('臺南')) return '臺南市';
  if (s.includes('高雄')) return '高雄市';
  if (s.includes('嘉義市')) return '嘉義市';
  if (s.includes('嘉義縣')) return '嘉義縣';
  return '';
}

/**
 * 檢查行政區是否屬於指定縣市
 */
export function isValidDistrict(city, district) {
  if (!city || !district) return false;
  const list = DISTRICTS_BY_CITY[city];
  return Array.isArray(list) && list.includes(district);
}

/**
 * 從任意文字（標題、場地、地址、原始公告）反查縣市與行政區
 * 順序：
 * 1. 先比對明確的縣市 + 行政區組合
 * 2. 比對內建地標字典 VENUE_TO_DISTRICT
 * 3. 比對唯一行政區名稱（排除嘉義市與臺南市皆有的「東區」衝突）
 */
export function inferLocationFromText(text = '', preferredCity = '') {
  const norm = normalizeText(text);
  const normUpper = norm.toUpperCase();
  let detectedCity = normalizeCity(preferredCity) || normalizeCity(norm);

  // 1. 若已知縣市，直接找該縣市內的行政區
  if (detectedCity && DISTRICTS_BY_CITY[detectedCity]) {
    for (const dist of DISTRICTS_BY_CITY[detectedCity]) {
      if (norm.includes(dist)) {
        return { city: detectedCity, district: dist, confidence: 'verified' };
      }
    }
  }

  // 2. 比對地標字典 (venue_to_district)
  for (const entry of VENUE_TO_DISTRICT) {
    const kw = normalizeText(entry.keyword).toUpperCase();
    if (normUpper.includes(kw)) {
      if (!detectedCity || detectedCity === entry.city) {
        return {
          city: entry.city,
          district: entry.district,
          confidence: 'inferred',
          matchedLandmark: entry.keyword,
        };
      }
    }
  }

  // 3. 在所有縣市中找唯一行政區名（跳過重複名稱如「東區」除非有縣市）
  const matches = [];
  for (const city of CITIES) {
    for (const dist of DISTRICTS_BY_CITY[city]) {
      if (norm.includes(dist)) {
        matches.push({ city, district: dist });
      }
    }
  }
  if (matches.length === 1) {
    return {
      city: matches[0].city,
      district: matches[0].district,
      confidence: 'inferred',
    };
  }

  // 4. 無法辨識行政區，歸入待確認區（不可丟棄）
  return {
    city: detectedCity || '臺南市',
    district: UNKNOWN_DISTRICT,
    confidence: 'unknown',
  };
}

/**
 * 產生釘選區的唯一鍵
 */
export function getPinKey(city, district) {
  return `${city}::${district}`;
}
