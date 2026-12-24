import {
  CITIES,
  UNKNOWN_DISTRICT,
  normalizeText,
  normalizeCity,
  isValidDistrict,
  inferLocationFromText,
} from './districts.js';
import {
  validateSourceUrl,
  buildDirectSearchUrl,
  buildBackupSearchUrl,
} from './urlValidator.js';

export { validateSourceUrl, buildDirectSearchUrl, buildBackupSearchUrl };

function inferVenueCategory(raw) {
  const explicit = String(raw.venue_category || '').trim();
  if (explicit === 'arts_center' || explicit === 'library' || explicit === 'general') {
    return explicit;
  }
  const combined = `${raw.title || ''} ${raw.venue || ''} ${raw.summary || ''}`;
  if (/(圖書館|新總館|總圖|繪本中心|繪本劇場|親子共讀|說故事)/.test(combined)) {
    return 'library';
  }
  if (/(藝文中心|文化中心|美術館|演藝廳|劇場|表演藝術中心|衛武營|十鼓|大東文化|音樂會|偶戲)/.test(combined)) {
    return 'arts_center';
  }
  return 'general';
}
const VALID_DAY_TAGS = ['週五晚', '週六', '週日'];
const VALID_CONFIDENCE = ['verified', 'inferred', 'unknown'];

/**
 * 從檔期文字（例："2026/12/19 - 2027/01/01" 或 "至 2026-03-31"）擷取最後一個明確西元日期 YYYY-MM-DD
 */
export function extractEndDateYmd(text = '') {
  const matches = [...String(text || '').matchAll(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/g)];
  if (matches.length === 0) return '';
  const last = matches[matches.length - 1];
  const y = Number(last[1]);
  const m = String(Number(last[2])).padStart(2, '0');
  const d = String(Number(last[3])).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 判斷活動是否已過期（比對 end_date 或 festival_period 結束日是否早於今日）
 */
export function isEventExpired(ev, referenceDate = new Date()) {
  const endYmd = String(ev?.end_date || '').trim() || extractEndDateYmd(ev?.festival_period || '');
  if (!endYmd) return false;
  const parts = endYmd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return false;
  const endDt = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
  const todayStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );
  return endDt.getTime() < todayStart.getTime();
}

function generateId(title, idx) {
  const base = normalizeText(title || 'event')
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '')
    .slice(0, 12);
  return `evt-${Date.now().toString(36)}-${idx}-${base || 'item'}`;
}

function normalizeDayTags(tags) {
  if (!Array.isArray(tags)) return ['週六', '週日'];
  const cleaned = [];
  for (const t of tags) {
    const s = String(t).trim();
    if (VALID_DAY_TAGS.includes(s) && !cleaned.includes(s)) {
      cleaned.push(s);
    } else if (s.includes('五') && !cleaned.includes('週五晚')) {
      cleaned.push('週五晚');
    } else if (s.includes('六') && !cleaned.includes('週六')) {
      cleaned.push('週六');
    } else if ((s.includes('日') || s.includes('天')) && !cleaned.includes('週日')) {
      cleaned.push('週日');
    }
  }
  return cleaned.length > 0 ? cleaned : ['週六', '週日'];
}

function inferDayTagsFromText(text) {
  const tags = [];
  if (/(週五|星期五|禮拜五|五晚|周五)/.test(text)) tags.push('週五晚');
  if (/(週六|星期六|禮拜六|周六|六日)/.test(text)) tags.push('週六');
  if (/(週日|星期日|禮拜日|週天|禮拜天|周日|六日)/.test(text)) tags.push('週日');
  if (tags.length > 0) return tags;
  if (/(週末|周末)/.test(text)) return ['週六', '週日'];
  return ['週六', '週日'];
}

function inferSourceNameFromUrl(url) {
  if (!url) return '手動貼上情報';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host.includes('twtainan')) return '臺南旅遊網';
    if (host.includes('khh.travel')) return '高雄旅遊網';
    if (host.includes('accupass')) return 'Accupass';
    if (host.includes('pier2')) return '駁二藝術特區';
    if (host.includes('chiayi')) return '嘉義旅遊網';
    if (host.includes('facebook') || host.includes('fb.')) return 'Facebook 活動';
    if (host.includes('instagram')) return 'Instagram';
    return host;
  } catch {
    return '手動貼上情報';
  }
}

/**
 * 將單筆原始物件正規化為符合標準 Schema 的活動資料
 */
export function normalizeEvent(raw, index = 0) {
  const title = String(raw.title || '').trim() || `未命名週末活動 #${index + 1}`;
  const venue = String(raw.venue || '').trim() || '依現場公告為準';
  const rawCity = normalizeCity(raw.city || '');
  const rawDistrict = normalizeText(raw.district || '');

  let city = rawCity;
  let district = '';
  let district_confidence = VALID_CONFIDENCE.includes(raw.district_confidence)
    ? raw.district_confidence
    : '';

  if (city && isValidDistrict(city, rawDistrict)) {
    district = rawDistrict;
    if (!district_confidence) district_confidence = 'verified';
  } else {
    const combinedText = `${raw.city || ''} ${raw.district || ''} ${venue} ${title} ${raw.map_query || ''} ${raw.summary || ''}`;
    const inferred = inferLocationFromText(combinedText, city);
    city = CITIES.includes(inferred.city) ? inferred.city : '臺南市';
    district = inferred.district;
    district_confidence = inferred.confidence;
  }

  const VALID_EVENT_TYPES = ['weekend_only', 'seasonal_festival', 'ongoing'];
  const event_type = VALID_EVENT_TYPES.includes(raw.event_type)
    ? raw.event_type
    : 'weekend_only';
  const venue_category = inferVenueCategory(raw);
  const festival_period = String(raw.festival_period || '').trim();
  const weekend_highlight = String(raw.weekend_highlight || '').trim();
  const end_date = String(raw.end_date || '').trim() || extractEndDateYmd(festival_period);
  const day_tags = normalizeDayTags(raw.day_tags);
  const time_text = String(raw.time_text || '').trim() || '依主辦單位公告';
  const rawSummary = String(raw.summary || '').trim();
  const summary = rawSummary
    ? rawSummary.slice(0, 28)
    : `${city}${district === UNKNOWN_DISTRICT ? '' : district}週末推薦活動`;

  const source_url = /^https?:\/\//i.test(String(raw.source_url || '').trim())
    ? String(raw.source_url).trim()
    : '';
  const urlCheck = validateSourceUrl(source_url);
  const source_name =
    String(raw.source_name || '').trim() || inferSourceNameFromUrl(source_url);

  const map_query =
    String(raw.map_query || '').trim() ||
    `${venue !== '依現場公告為準' ? venue : title} ${city}${district === UNKNOWN_DISTRICT ? '' : district}`;

  const nearby_food_ids = Array.isArray(raw.nearby_food_ids)
    ? raw.nearby_food_ids.map((x) => String(x).trim()).filter(Boolean)
    : [];

  return {
    id: String(raw.id || '').trim() || generateId(title, index),
    title,
    city,
    district,
    district_confidence,
    event_type,
    venue_category,
    festival_period,
    weekend_highlight,
    end_date,
    day_tags,
    time_text,
    venue,
    summary,
    source_name,
    source_url,
    url_status: urlCheck.status,
    url_reason: urlCheck.reason,
    map_query,
    nearby_food_ids,
  };
}

/**
 * 解析單一段落純文字公告為活動物件
 */
function parsePlainTextBlock(block, index) {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const fullText = lines.join('\n');

  // 擷取網址
  const urlMatch = fullText.match(/https?:\/\/[^\s)）\]】>]+/i);
  const source_url = urlMatch ? urlMatch[0] : '';

  // 擷取時間
  const timeRangeMatch = fullText.match(/(\d{1,2}[:：]\d{2}\s*[-~～至]\s*\d{1,2}[:：]\d{2})/);
  const timeLabelLine = lines.find((l) => /^(時間|活動時間|開放時間)[:：]/.test(l));
  let time_text = '依主辦單位公告';
  if (timeRangeMatch) {
    time_text = timeRangeMatch[1].replace(/：/g, ':').replace(/[～至~]/g, ' - ').replace(/\s*-\s*/, ' - ');
  } else if (timeLabelLine) {
    time_text = timeLabelLine.replace(/^(時間|活動時間|開放時間)[:：]\s*/, '').trim();
  }

  // 擷取地點/場地
  const venueLabelLine = lines.find((l) => /^(地點|場地|活動地點|位置|地址)[:：]/.test(l));
  let venue = '';
  if (venueLabelLine) {
    venue = venueLabelLine.replace(/^(地點|場地|活動地點|位置|地址)[:：]\s*/, '').trim();
  }

  // 擷取來源
  const sourceLabelLine = lines.find((l) => /^(來源|主辦|主辦單位)[:：]/.test(l));
  const source_name = sourceLabelLine
    ? sourceLabelLine.replace(/^(來源|主辦|主辦單位)[:：]\s*/, '').trim()
    : inferSourceNameFromUrl(source_url);

  // 擷取標題（第一行非標籤、非純網址）
  const titleLine =
    lines.find(
      (l) =>
        !/^(時間|活動時間|開放時間|地點|場地|活動地點|位置|地址|來源|主辦|主辦單位|網址|連結)[:：]/.test(l) &&
        !/^https?:\/\//i.test(l)
    ) || lines[0];
  const title = titleLine.replace(/^[\d一二三四五六七八九十]+[\.、\)\）]\s*/, '').replace(/^[•\-★☆◆■▶]+\s*/, '').trim();

  // 擷取亮點摘要
  const summaryLabelLine = lines.find((l) => /^(亮點|簡介|介紹|內容|特色)[:：]/.test(l));
  let summary = '';
  if (summaryLabelLine) {
    summary = summaryLabelLine.replace(/^(亮點|簡介|介紹|內容|特色)[:：]\s*/, '').trim();
  } else {
    const extraLine = lines.find(
      (l) =>
        l !== titleLine &&
        l !== venueLabelLine &&
        l !== timeLabelLine &&
        l !== sourceLabelLine &&
        !/^https?:\/\//i.test(l)
    );
    summary = extraLine ? extraLine.replace(/^https?:\/\/\S+/g, '').trim() : '';
  }
  if (summary.length > 25) {
    summary = summary.slice(0, 24) + '…';
  }

  // 推論位置與地標
  const loc = inferLocationFromText(`${venue} ${fullText}`);
  if (!venue && loc.matchedLandmark) {
    venue = loc.matchedLandmark;
  }

  // 判斷類型與時段
  const event_type = /(管樂節|燈節|空山祭|蜂炮|燈會|嘉年華|期間節慶|年度盛事)/.test(fullText)
    ? 'seasonal_festival'
    : /(常設展|跨月|檔期中|特展期間|展期至)/.test(fullText)
      ? 'ongoing'
      : 'weekend_only';
  const periodLine = lines.find((l) => /^(檔期|展期|節慶期間|活動期間)[:：]/.test(l));
  const festival_period = periodLine
    ? periodLine.replace(/^(檔期|展期|節慶期間|活動期間)[:：]\s*/, '').trim()
    : '';
  const highlightLine = lines.find((l) => /^(本週末重點|週末重點|本週重頭戲)[:：]/.test(l));
  const weekend_highlight = highlightLine ? highlightLine.trim() : '';
  const day_tags = inferDayTagsFromText(fullText);

  return normalizeEvent(
    {
      title,
      city: loc.city,
      district: loc.district,
      district_confidence: loc.confidence,
      event_type,
      festival_period,
      weekend_highlight,
      day_tags,
      time_text,
      venue: venue || '依現場公告為準',
      summary: summary || `${loc.city}${loc.district === UNKNOWN_DISTRICT ? '' : loc.district}精選週末活動`,
      source_name,
      source_url,
    },
    index
  );
}

/**
 * 雙模式解析器：自動偵測 JSON 或原始純文字公告
 * 回傳 { mode: 'json' | 'text', events: Event[], warnings: string[] }
 */
export function parseImportInput(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { mode: 'empty', events: [], warnings: ['請先貼上 JSON 陣列或活動公告純文字。'] };
  }

  const warnings = [];

  // 1. 嘗試解析 JSON
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.events)
          ? parsed.events
          : [parsed];

      const events = list
        .filter((item) => item && typeof item === 'object')
        .map((item, idx) => normalizeEvent(item, idx));

      const unknownCount = events.filter((e) => e.district === UNKNOWN_DISTRICT).length;
      if (unknownCount > 0) {
        warnings.push(`有 ${unknownCount} 筆活動未能辨識行政區，已自動歸入「${UNKNOWN_DISTRICT}」保留。`);
      }
      const shallowCount = events.filter((e) => e.url_status === 'invalid_or_list').length;
      if (shallowCount > 0) {
        warnings.push(`ℹ️ 有 ${shallowCount} 筆活動無單篇內頁網址或為列表／首頁，已自動改為「直搜活動詳情」防呆模式（絕不產生 404）。`);
      }

      return { mode: 'json', events, warnings };
    } catch (err) {
      warnings.push(`JSON 格式解析失敗（${err.message}），已自動切換為純文字公告轉檔模式。`);
    }
  }

  // 2. 純文字公告轉檔（以空白行或分隔線切分多筆）
  const blocks = trimmed
    .split(/\r?\n\s*(?:---+|\={3,})\s*\r?\n|\r?\n\s*\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const events = blocks
    .map((block, idx) => parsePlainTextBlock(block, idx))
    .filter(Boolean);

  const inferredCount = events.filter((e) => e.district_confidence === 'inferred').length;
  const unknownCount = events.filter((e) => e.district === UNKNOWN_DISTRICT).length;
  if (inferredCount > 0) {
    warnings.push(`已透過地標字典自動推論 ${inferredCount} 筆活動的行政區。`);
  }
  if (unknownCount > 0) {
    warnings.push(`有 ${unknownCount} 筆未能辨識行政區，已歸入「${UNKNOWN_DISTRICT}」方便後續確認。`);
  }
  const shallowCount = events.filter((e) => e.url_status === 'invalid_or_list').length;
  if (shallowCount > 0) {
    warnings.push(`ℹ️ 有 ${shallowCount} 筆活動無單篇內頁網址或為列表／首頁，已自動改為「直搜活動詳情」防呆模式（絕不產生 404）。`);
  }

  return { mode: 'text', events, warnings };
}

function normalizeFoodCategory(rawCat = '') {
  const s = String(rawCat || '').trim();
  if (s === '正餐主食' || s === '夜市點心' || s === '甜品飲料') return s;
  if (/(甜品|冰品|飲料|豆花|茶|奶|粉圓|愛玉)/.test(s)) return '甜品飲料';
  if (/(夜市|點心|碳烤|臭豆腐|黑輪|肉圓|蚵仔煎|鹽酥雞)/.test(s)) return '夜市點心';
  return '正餐主食';
}

/**
 * 將單筆小吃資料正規化為標準 district-foods.json Schema
 */
export function normalizeFood(raw, index = 0) {
  const name = String(raw.name || '').trim() || `未命名在地小吃 #${index + 1}`;
  const rawCity = normalizeCity(raw.city || '');
  const rawDistrict = normalizeText(raw.district || '');

  let city = rawCity;
  let district = '';

  if (city && isValidDistrict(city, rawDistrict)) {
    district = rawDistrict;
  } else {
    const inferred = inferLocationFromText(
      `${raw.city || ''} ${raw.district || ''} ${raw.map_query || ''} ${raw.distance_note || ''} ${name}`,
      city
    );
    city = CITIES.includes(inferred.city) ? inferred.city : '臺南市';
    district = inferred.district;
  }

  const category = normalizeFoodCategory(raw.category);
  const signature_dish = String(raw.signature_dish || '').trim().slice(0, 32) || '在地人氣招牌餐點';
  const dinner_friendly = raw.dinner_friendly !== false;
  const open_hours = String(raw.open_hours || '').trim() || '依現場公告營業時間為準';
  const distance_note = String(raw.distance_note || '').trim() || `${city}${district}在地推薦`;
  const map_query =
    String(raw.map_query || '').trim() ||
    `${city}${district === UNKNOWN_DISTRICT ? '' : district}${name}`;

  const food_id =
    String(raw.food_id || raw.id || '').trim() ||
    `food-${Date.now().toString(36)}-${index}`;

  return {
    food_id,
    name,
    city,
    district,
    category,
    signature_dish,
    dinner_friendly,
    open_hours,
    distance_note,
    map_query,
  };
}

/**
 * 解析行政區小吃 JSON 陣列輸入
 */
export function parseFoodImportInput(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { foods: [], warnings: ['請先貼上行政區小吃 JSON 陣列。'] };
  }

  const warnings = [];
  try {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.foods)
        ? parsed.foods
        : [parsed];

    const foods = list
      .filter((item) => item && typeof item === 'object')
      .map((item, idx) => normalizeFood(item, idx));

    const unknownCount = foods.filter((f) => f.district === UNKNOWN_DISTRICT).length;
    if (unknownCount > 0) {
      warnings.push(`有 ${unknownCount} 筆小吃未能辨識行政區，已歸入「${UNKNOWN_DISTRICT}」。`);
    }

    return { foods, warnings };
  } catch (err) {
    return {
      foods: [],
      warnings: [`小吃 JSON 格式解析失敗：${err.message}，請確認括號與逗號格式正確。`],
    };
  }
}
