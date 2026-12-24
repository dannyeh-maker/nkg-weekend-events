/**
 * 跨平台標準 RFC 5545 .ics 行事曆生成與派送引擎（相容 iOS Apple Calendar / Android Google Calendar）
 */

import { validateSourceUrl, buildDirectSearchUrl } from './urlValidator.js';
import { getWeekendDateMap, parseEventTimeRange } from './googleCalendarHelper.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function ymdToCompact(ymd) {
  return String(ymd).replace(/-/g, '');
}

function nowStampUtc() {
  const d = new Date();
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

/**
 * 嚴格轉義 RFC 5545 欄位文字（確保換行轉為 \n 不截斷，並跳脫逗號、分號與反斜線）
 */
function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

const TAIPEI_VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Asia/Taipei',
  'X-LIC-LOCATION:Asia/Taipei',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0800',
  'TZOFFSETTO:+0800',
  'TZNAME:CST',
  'DTSTART:19700101T000000',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n');

function wrapVCalendar(vevents) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SouthTWWeekend//Events//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:南高嘉週末活動與晚餐行程',
    'X-WR-TIMEZONE:Asia/Taipei',
    TAIPEI_VTIMEZONE,
    ...vevents,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

function buildEventVEvent(ev, dayTag, nearbyFoods = [], referenceDate = new Date()) {
  const dateMap = getWeekendDateMap(referenceDate, ev.weekend_range || '');
  const ymd = dateMap[dayTag] || dateMap[ev.day_tags?.[0]] || dateMap['週六'];
  const compact = ymdToCompact(ymd);
  const { start, end } = parseEventTimeRange(ev.time_text, dayTag);
  const stamp = nowStampUtc();
  const uid = `${ev.id}-${Date.now()}@southtw-weekend`;

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.map_query || ev.venue || ev.title)}`;
  const urlCheck = validateSourceUrl(ev.source_url);
  const sourceLink = urlCheck.status === 'valid_detail' ? ev.source_url : buildDirectSearchUrl(ev);

  const lines = [
    `時段：${dayTag}（${ymd}）${ev.time_text || ''}`,
    ev.weekend_highlight ? `${ev.weekend_highlight}` : '',
    `亮點：${ev.summary || ''}`,
    `活動導航：${mapUrl}`,
    `活動詳情：${sourceLink}`,
  ].filter(Boolean);

  const topFoods = Array.isArray(nearbyFoods) ? nearbyFoods.slice(0, 3) : [];
  if (topFoods.length > 0) {
    lines.push('');
    lines.push('周邊特色小吃推薦：');
    topFoods.forEach((f, idx) => {
      const fMap = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(f.map_query || `${f.city}${f.district}${f.name}`)}`;
      lines.push(`${idx + 1}. ${f.name}（${f.signature_dish}）｜${f.open_hours}`);
      lines.push(`   導航：${fMap}`);
    });
  }

  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Asia/Taipei:${compact}T${start}`,
    `DTEND;TZID=Asia/Taipei:${compact}T${end}`,
    `SUMMARY:${escapeIcsText(`[${ev.city.replace(/市|縣/, '')}・${ev.district}] ${ev.title}`)}`,
    `LOCATION:${escapeIcsText(ev.map_query || `${ev.venue} ${ev.city}${ev.district}`)}`,
    `DESCRIPTION:${escapeIcsText(lines.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`60 分鐘後開始：${ev.title}`)}`,
    'END:VALARM',
    'END:VEVENT',
  ].join('\r\n');
}

function buildDinnerVEvent(food, dayTag = '週六', referenceDate = new Date()) {
  const dateMap = getWeekendDateMap(referenceDate);
  const ymd = dateMap[dayTag] || dateMap['週六'];
  const compact = ymdToCompact(ymd);
  const stamp = nowStampUtc();
  const uid = `${food.food_id}-${Date.now()}@southtw-weekend`;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(food.map_query || `${food.city}${food.district}${food.name}`)}`;

  const lines = [
    `必點招牌：${food.signature_dish}`,
    `分類：${food.category}${food.dinner_friendly ? '（晚餐有營業）' : ''}`,
    `營業時間：${food.open_hours}`,
    `距離提示：${food.distance_note}`,
    `地圖導航：${mapUrl}`,
  ];

  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Asia/Taipei:${compact}T173000`,
    `DTEND;TZID=Asia/Taipei:${compact}T190000`,
    `SUMMARY:${escapeIcsText(`🍜 晚餐：${food.name}（${food.signature_dish}）`)}`,
    `LOCATION:${escapeIcsText(food.map_query || `${food.city}${food.district}${food.name}`)}`,
    `DESCRIPTION:${escapeIcsText(lines.join('\n'))}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`60 分鐘後晚餐：${food.name}`)}`,
    'END:VALARM',
    'END:VEVENT',
  ].join('\r\n');
}

export function buildSingleEventIcs(ev, dayTag, nearbyFoods = [], referenceDate = new Date()) {
  return wrapVCalendar([buildEventVEvent(ev, dayTag, nearbyFoods, referenceDate)]);
}

export function buildSingleDinnerIcs(food, dayTag = '週六', referenceDate = new Date()) {
  return wrapVCalendar([buildDinnerVEvent(food, dayTag, referenceDate)]);
}

export function buildBatchItineraryIcs(
  scheduledEvents = [],
  scheduledDinners = [],
  referenceDate = new Date()
) {
  const vevents = [];
  for (const item of scheduledEvents) {
    vevents.push(buildEventVEvent(item.event, item.dayTag, item.nearbyFoods || [], referenceDate));
  }
  for (const item of scheduledDinners) {
    vevents.push(buildDinnerVEvent(item.food, item.dayTag, referenceDate));
  }
  if (vevents.length === 0) return '';
  return wrapVCalendar(vevents);
}

/**
 * 跨平台派送 .ics：
 * - iOS (Safari / PWA standalone)：避免失效的 <a download> Blob，改用 data:text/calendar 喚起原生「加入行事曆」
 * - Android / Desktop：使用標準 Blob 下載 .ics 檔
 */
export async function deliverIcsToDevice(icsContent, filename, { isIos = false, isStandalone = false } = {}) {
  if (!icsContent) return false;

  if (isIos) {
    // 若在 iOS PWA standalone 且系統支援檔案分享，可作為備援；優先使用 data:text/calendar 直接喚起 Apple 行事曆
    if (isStandalone && navigator.share && navigator.canShare) {
      try {
        const file = new File([icsContent], filename, { type: 'text/calendar;charset=utf-8' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: '加入 Apple 行事曆',
          });
          return true;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return false;
      }
    }
    window.location.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(icsContent)}`;
    return true;
  }

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}
