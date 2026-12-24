/**
 * Google Calendar Deep Link（Asia/Taipei 零時差）＋ 整套週末行程 .ics 匯出引擎
 */

import { validateSourceUrl, buildDirectSearchUrl } from './urlValidator.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatYmd(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatMd(ymd) {
  const parts = String(ymd).split('-');
  return parts.length === 3 ? `${Number(parts[1])}/${Number(parts[2])}` : ymd;
}

function ymdToCompact(ymd) {
  return String(ymd).replace(/-/g, '');
}

/**
 * 依據目前系統時間（或活動自帶 weekend_range）推算本週五、週六、週日的實際 YYYY-MM-DD
 */
export function getWeekendDateMap(referenceDate = new Date(), weekendRange = '') {
  // 若資料有提供 weekend_range（例如 "2026-12-25 ~ 2026-12-27"），優先解析首日為週五
  if (weekendRange) {
    const match = String(weekendRange).match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) {
      const fri = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
      const sat = new Date(fri);
      sat.setDate(fri.getDate() + 1);
      const sun = new Date(fri);
      sun.setDate(fri.getDate() + 2);
      return {
        週五晚: formatYmd(fri),
        週六: formatYmd(sat),
        週日: formatYmd(sun),
      };
    }
  }

  const base = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  const dow = base.getDay(); // 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
  // 週一(1)~週五(5)：取本週五；週六(6)：取昨天週五；週日(0)：取前天週五
  let offsetToFri;
  if (dow === 0) offsetToFri = -2;
  else if (dow === 6) offsetToFri = -1;
  else offsetToFri = 5 - dow;

  const fri = new Date(base);
  fri.setDate(base.getDate() + offsetToFri);
  const sat = new Date(fri);
  sat.setDate(fri.getDate() + 1);
  const sun = new Date(fri);
  sun.setDate(fri.getDate() + 2);

  return {
    週五晚: formatYmd(fri),
    週六: formatYmd(sat),
    週日: formatYmd(sun),
  };
}

export function getShortDateLabel(dayTag, referenceDate = new Date(), weekendRange = '') {
  const map = getWeekendDateMap(referenceDate, weekendRange);
  return formatMd(map[dayTag] || map['週六']);
}

/**
 * 解析 time_text（例："11:00 - 17:30"）為 { start: "110000", end: "173000" }
 */
export function parseEventTimeRange(timeText = '', dayTag = '週六') {
  const m = String(timeText).match(/(\d{1,2})[:：](\d{2})\s*[-~～至]\s*(\d{1,2})[:：](\d{2})/);
  if (m) {
    let sh = Math.min(23, Math.max(0, Number(m[1])));
    const sm = Math.min(59, Math.max(0, Number(m[2])));
    let eh = Math.min(23, Math.max(0, Number(m[3])));
    let em = Math.min(59, Math.max(0, Number(m[4])));

    // 若標示 24:00 或結束早於開始（跨午夜），收尾在當日 23:59
    if (Number(m[3]) >= 24 || eh < sh || (eh === sh && em <= sm)) {
      eh = 23;
      em = 59;
    }
    return {
      start: `${pad2(sh)}${pad2(sm)}00`,
      end: `${pad2(eh)}${pad2(em)}00`,
    };
  }

  if (dayTag === '週五晚') {
    return { start: '180000', end: '210000' };
  }
  return { start: '130000', end: '170000' };
}

/**
 * 產生「活動」的 Google Calendar 官方 Deep Link（強制 ctz=Asia/Taipei，不加 Z）
 */
export function buildEventGoogleCalendarUrl(ev, dayTag, nearbyFoods = [], referenceDate = new Date()) {
  const dateMap = getWeekendDateMap(referenceDate, ev.weekend_range || '');
  const ymd = dateMap[dayTag] || dateMap[ev.day_tags?.[0]] || dateMap['週六'];
  const { start, end } = parseEventTimeRange(ev.time_text, dayTag);
  const compactDate = ymdToCompact(ymd);
  const datesParam = `${compactDate}T${start}/${compactDate}T${end}`;

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.map_query || ev.venue || ev.title)}`;
  const urlCheck = validateSourceUrl(ev.source_url);
  const sourceLink = urlCheck.status === 'valid_detail' ? ev.source_url : buildDirectSearchUrl(ev);

  const detailLines = [
    `📅 時段：${dayTag}（${ymd}）${ev.time_text || ''}`,
    ev.weekend_highlight ? `🔥 ${ev.weekend_highlight}` : '',
    `💡 亮點：${ev.summary || ''}`,
    `📍 場地：${ev.venue || ''}`,
    `🗺️ 活動導航：${mapUrl}`,
    `🔗 活動詳情／來源：${sourceLink}`,
  ].filter(Boolean);

  // 自動附上該活動前 3 間周邊晚餐小吃與導航連結
  const top3Foods = Array.isArray(nearbyFoods) ? nearbyFoods.slice(0, 3) : [];
  if (top3Foods.length > 0) {
    detailLines.push('');
    detailLines.push('🍜 活動後周邊晚餐推薦：');
    top3Foods.forEach((f, idx) => {
      const fMap = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.map_query || `${f.city}${f.district}${f.name}`)}`;
      detailLines.push(`${idx + 1}. ${f.name}（${f.signature_dish}）`);
      detailLines.push(`   🕒 ${f.open_hours}｜🗺️ ${fMap}`);
    });
  }

  detailLines.push('');
  detailLines.push('— 由「南高嘉週末活動美食搜」一鍵加入');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[${ev.city.replace(/市|縣/, '')}・${ev.district}] ${ev.title}`,
    dates: datesParam,
    ctz: 'Asia/Taipei',
    location: ev.map_query || `${ev.venue} ${ev.city}${ev.district}`,
    details: detailLines.join('\n'),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * 產生「周邊晚餐小吃」的 Google Calendar 官方 Deep Link
 * 預設時段：該日 17:30 至 19:00（Asia/Taipei，不加 Z）
 */
export function buildDinnerGoogleCalendarUrl(food, dayTag = '週六', referenceDate = new Date()) {
  const dateMap = getWeekendDateMap(referenceDate);
  const ymd = dateMap[dayTag] || dateMap['週六'];
  const compactDate = ymdToCompact(ymd);
  const datesParam = `${compactDate}T173000/${compactDate}T190000`;

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(food.map_query || `${food.city}${food.district}${food.name}`)}`;
  const detailLines = [
    `🍜 必點招牌：${food.signature_dish}`,
    `🏷️ 分類：${food.category}${food.dinner_friendly ? '（晚餐時段有營業）' : ''}`,
    `🕒 營業時間：${food.open_hours}`,
    `🧭 位置提示：${food.distance_note}`,
    `🗺️ Google Maps 導航：${mapUrl}`,
    '',
    '— 由「南高嘉週末活動美食搜」一鍵加入',
  ];

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `🍜 晚餐：${food.name}（${food.signature_dish}）`,
    dates: datesParam,
    ctz: 'Asia/Taipei',
    location: food.map_query || `${food.city}${food.district}${food.name}`,
    details: detailLines.join('\n'),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ===== 整套週末行程批次 .ics 匯出（含 TZID=Asia/Taipei） =====
function escapeIcs(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function nowStampUtc() {
  const d = new Date();
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

/**
 * 將「我的行程」內所有活動與晚餐一次打包成標準 .ics 檔（可供 Google / Apple 行事曆批次匯入）
 */
export function generateWeekendItineraryIcs(
  scheduledEvents = [], // Array<{ event, dayTag, nearbyFoods }>
  scheduledDinners = [], // Array<{ food, dayTag }>
  referenceDate = new Date()
) {
  const dateMap = getWeekendDateMap(referenceDate);
  const stamp = nowStampUtc();
  const vevents = [];

  for (const item of scheduledEvents) {
    const { event: ev, dayTag, nearbyFoods = [] } = item;
    const evDateMap = getWeekendDateMap(referenceDate, ev.weekend_range || '');
    const ymd = evDateMap[dayTag] || dateMap['週六'];
    const compact = ymdToCompact(ymd);
    const { start, end } = parseEventTimeRange(ev.time_text, dayTag);
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.map_query || ev.venue || ev.title)}`;
    const urlCheck = validateSourceUrl(ev.source_url);
    const sourceLink = urlCheck.status === 'valid_detail' ? ev.source_url : buildDirectSearchUrl(ev);

    const lines = [
      `時段：${dayTag} ${ev.time_text || ''}`,
      ev.weekend_highlight ? `${ev.weekend_highlight}` : '',
      `亮點：${ev.summary || ''}`,
      `導航：${mapUrl}`,
      `詳情：${sourceLink}`,
    ].filter(Boolean);

    if (nearbyFoods.length > 0) {
      lines.push('');
      lines.push('周邊晚餐推薦：');
      nearbyFoods.slice(0, 3).forEach((f, i) => {
        const fMap = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.map_query || `${f.city}${f.district}${f.name}`)}`;
        lines.push(`${i + 1}. ${f.name}（${f.signature_dish}） ${fMap}`);
      });
    }

    vevents.push(
      [
        'BEGIN:VEVENT',
        `UID:nkg-evt-${ev.id}-${compact}@nkg-weekend-pwa`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Taipei:${compact}T${start}`,
        `DTEND;TZID=Asia/Taipei:${compact}T${end}`,
        `SUMMARY:${escapeIcs(`[${ev.city.replace(/市|縣/, '')}・${ev.district}] ${ev.title}`)}`,
        `LOCATION:${escapeIcs(ev.map_query || ev.venue || '')}`,
        `DESCRIPTION:${escapeIcs(lines.join('\n'))}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcs(`15 分鐘後開始：${ev.title}`)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  for (const item of scheduledDinners) {
    const { food, dayTag } = item;
    const ymd = dateMap[dayTag] || dateMap['週六'];
    const compact = ymdToCompact(ymd);
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(food.map_query || `${food.city}${food.district}${food.name}`)}`;

    const desc = [
      `必點招牌：${food.signature_dish}`,
      `營業時間：${food.open_hours}`,
      `位置提示：${food.distance_note}`,
      `導航：${mapUrl}`,
    ].join('\n');

    vevents.push(
      [
        'BEGIN:VEVENT',
        `UID:nkg-dinner-${food.food_id}-${compact}@nkg-weekend-pwa`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Taipei:${compact}T173000`,
        `DTEND;TZID=Asia/Taipei:${compact}T190000`,
        `SUMMARY:${escapeIcs(`🍜 晚餐：${food.name}（${food.signature_dish}）`)}`,
        `LOCATION:${escapeIcs(food.map_query || `${food.city}${food.district}${food.name}`)}`,
        `DESCRIPTION:${escapeIcs(desc)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcs(`晚餐時間：${food.name}`)}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n')
    );
  }

  if (vevents.length === 0) return '';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NKG Weekend Events PWA//Itinerary Export//ZH-TW',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:南高嘉週末行程＋晚餐',
    'X-WR-TIMEZONE:Asia/Taipei',
    ...vevents,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
