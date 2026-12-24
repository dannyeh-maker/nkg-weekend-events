/**
 * 每週五 17:00 提醒規則 ＋ 台灣國定假日提前／延後／停發引擎 ＋ .ics 行事曆產生器
 */

const WEEKDAY_NAMES = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const DEFAULT_TIME = '17:00';

export function formatDateYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYmd(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(ymd, delta) {
  const dt = parseYmd(ymd);
  dt.setDate(dt.getDate() + delta);
  return formatDateYmd(dt);
}

export function getWeekdayLabel(ymd) {
  const dt = parseYmd(ymd);
  return WEEKDAY_NAMES[dt.getDay()];
}

function isWeekend(ymd) {
  const day = parseYmd(ymd).getDay();
  return day === 0 || day === 6;
}

function findAdjacentWorkday(startYmd, step, holidaySet) {
  let cursor = addDays(startYmd, step);
  for (let i = 0; i < 14; i += 1) {
    if (!isWeekend(cursor) && !holidaySet.has(cursor)) {
      return cursor;
    }
    cursor = addDays(cursor, step);
  }
  return cursor;
}

/**
 * 取得基準週五日期（YYYY-MM-DD）
 * 若今天是週五且尚未過 23:59，仍以本週五作為基準週五
 */
export function getCurrentOrNextFriday(referenceDate = new Date()) {
  const d = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );
  const dow = d.getDay(); // 0=Sun..5=Fri..6=Sat
  const diff = (5 - dow + 7) % 7;
  d.setDate(d.getDate() + diff);
  return formatDateYmd(d);
}

/**
 * 計算單一基準週五的實際提醒時間與假日移位結果
 * @param {string} baseFridayYmd - "YYYY-MM-DD"
 * @param {Array} holidays - holidays.json 陣列
 * @param {object|null} manualOverride - { base_friday: "YYYY-MM-DD", mode: "auto"|"advance"|"delay"|"normal"|"skip" }
 * @param {string} timeStr - 預設 "17:00"
 */
export function resolveReminderForFriday(
  baseFridayYmd,
  holidays = [],
  manualOverride = null,
  timeStr = DEFAULT_TIME
) {
  const holidayMap = new Map(holidays.map((h) => [h.date, h]));
  const holidaySet = new Set(holidays.map((h) => h.date));

  // 1. 檢查使用者針對本週的手動覆寫設定
  if (
    manualOverride &&
    manualOverride.base_friday === baseFridayYmd &&
    manualOverride.mode &&
    manualOverride.mode !== 'auto'
  ) {
    const mode = manualOverride.mode;
    if (mode === 'normal') {
      return {
        base_friday: baseFridayYmd,
        effective_date: baseFridayYmd,
        effective_time: timeStr,
        weekday_label: getWeekdayLabel(baseFridayYmd),
        is_shifted: false,
        skipped: false,
        is_manual: true,
        policy: 'normal',
        holiday_name: '',
        shift_reason: `已手動設定本週照常（${baseFridayYmd} ${timeStr}）`,
      };
    }
    if (mode === 'skip') {
      return {
        base_friday: baseFridayYmd,
        effective_date: baseFridayYmd,
        effective_time: timeStr,
        weekday_label: getWeekdayLabel(baseFridayYmd),
        is_shifted: true,
        skipped: true,
        is_manual: true,
        policy: 'skip',
        holiday_name: '',
        shift_reason: '手動覆寫：本週暫停提醒',
      };
    }
    if (mode === 'advance') {
      const shifted = findAdjacentWorkday(baseFridayYmd, -1, holidaySet);
      return {
        base_friday: baseFridayYmd,
        effective_date: shifted,
        effective_time: timeStr,
        weekday_label: getWeekdayLabel(shifted),
        is_shifted: true,
        skipped: false,
        is_manual: true,
        policy: 'advance',
        holiday_name: '',
        shift_reason: `手動覆寫提前至 ${shifted}（${getWeekdayLabel(shifted)}）${timeStr}`,
      };
    }
    if (mode === 'delay') {
      const shifted = findAdjacentWorkday(baseFridayYmd, 1, holidaySet);
      return {
        base_friday: baseFridayYmd,
        effective_date: shifted,
        effective_time: timeStr,
        weekday_label: getWeekdayLabel(shifted),
        is_shifted: true,
        skipped: false,
        is_manual: true,
        policy: 'delay',
        holiday_name: '',
        shift_reason: `手動覆寫延後至 ${shifted}（${getWeekdayLabel(shifted)}）${timeStr}`,
      };
    }
  }

  // 2. 比對 holidays.json 國定假日規則
  const holiday = holidayMap.get(baseFridayYmd);
  if (!holiday) {
    return {
      base_friday: baseFridayYmd,
      effective_date: baseFridayYmd,
      effective_time: timeStr,
      weekday_label: getWeekdayLabel(baseFridayYmd),
      is_shifted: false,
      skipped: false,
      is_manual: false,
      policy: 'normal',
      holiday_name: '',
      shift_reason: '',
    };
  }

  if (holiday.policy === 'skip') {
    return {
      base_friday: baseFridayYmd,
      effective_date: baseFridayYmd,
      effective_time: timeStr,
      weekday_label: getWeekdayLabel(baseFridayYmd),
      is_shifted: true,
      skipped: true,
      is_manual: false,
      policy: 'skip',
      holiday_name: holiday.name,
      shift_reason: `遇${holiday.name}，本週停發提醒`,
    };
  }

  const isDelay = holiday.policy === 'delay';
  const effectiveDate =
    holiday.override_date ||
    findAdjacentWorkday(baseFridayYmd, isDelay ? 1 : -1, holidaySet);
  const actionWord = isDelay ? '延後' : '提前';

  return {
    base_friday: baseFridayYmd,
    effective_date: effectiveDate,
    effective_time: timeStr,
    weekday_label: getWeekdayLabel(effectiveDate),
    is_shifted: effectiveDate !== baseFridayYmd,
    skipped: false,
    is_manual: false,
    policy: holiday.policy,
    holiday_name: holiday.name,
    shift_reason: `遇${holiday.name}，${actionWord}至 ${effectiveDate} ${timeStr}`,
  };
}

/**
 * 取得「下一次」有效提醒（若本週移位後的時間已過，自動往下一個週五找）
 */
export function getNextReminder(
  holidays = [],
  manualOverride = null,
  referenceDate = new Date(),
  timeStr = DEFAULT_TIME
) {
  let baseFri = getCurrentOrNextFriday(referenceDate);
  const [hh, mm] = timeStr.split(':').map(Number);

  for (let i = 0; i < 6; i += 1) {
    const res = resolveReminderForFriday(baseFri, holidays, manualOverride, timeStr);
    if (res.skipped) {
      // 若使用者手動選擇 skip，第一輪回傳給面板顯示「本週停發」
      if (i === 0 && res.is_manual) return res;
      baseFri = addDays(baseFri, 7);
      continue;
    }
    const [y, m, d] = res.effective_date.split('-').map(Number);
    const triggerAt = new Date(y, m - 1, d, hh || 17, mm || 0, 0, 0);
    if (triggerAt.getTime() >= referenceDate.getTime() - 60 * 1000) {
      return res;
    }
    baseFri = addDays(baseFri, 7);
  }

  return resolveReminderForFriday(baseFri, holidays, manualOverride, timeStr);
}

/**
 * 產生帶查詢參數的 PWA 深連結網址
 */
export function buildDeepLinkUrl(baseUrl, { city = '', district = '', day = '', tab = '' } = {}) {
  let cleanBase = baseUrl || window.location.origin + window.location.pathname;
  try {
    const u = new URL(cleanBase);
    u.search = '';
    if (city && city !== '全部') u.searchParams.set('city', city);
    if (district) u.searchParams.set('district', district);
    if (day && day !== '全部時段') u.searchParams.set('day', day);
    if (tab && tab !== 'explore') u.searchParams.set('tab', tab);
    return u.toString();
  } catch {
    return cleanBase;
  }
}

// ===== .ics Calendar Export (RFC 5545) =====
function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsLocalStamp(ymd, timeStr = DEFAULT_TIME, addMinutes = 0) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const dt = new Date(y, m - 1, d, hh || 17, (mm || 0) + addMinutes, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

function buildIcsEventBlock(reminder, deepLinkUrl, regionLabel) {
  const dtStart = toIcsLocalStamp(reminder.effective_date, reminder.effective_time, 0);
  const dtEnd = toIcsLocalStamp(reminder.effective_date, reminder.effective_time, 30);
  const nowStamp = toIcsLocalStamp(formatDateYmd(new Date()), '00:00', 0) + 'Z';
  const uid = `nkg-weekend-${reminder.base_friday}-${reminder.effective_date}@nkg-weekend-pwa`;

  const titlePrefix = reminder.is_shifted ? '【改期】' : '';
  const summary = `${titlePrefix}南高嘉週末活動＋晚餐快搜（${regionLabel || '全部區域'}）`;

  const descLines = [
    `快速查看本週末活動與周邊晚餐：${deepLinkUrl}`,
    reminder.is_shifted && reminder.shift_reason ? `提醒異動：${reminder.shift_reason}` : '',
    `基準週五：${reminder.base_friday}`,
  ].filter(Boolean);

  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;TZID=Asia/Taipei:${dtStart}`,
    `DTEND;TZID=Asia/Taipei:${dtEnd}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`,
    `URL:${deepLinkUrl}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText('10 分鐘後查看南高嘉週末活動與晚餐清單！')}`,
    'END:VALARM',
    'END:VEVENT',
  ].join('\r\n');
}

function wrapIcsCalendar(vevents) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NKG Weekend Events PWA//Reminder Engine//ZH-TW',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:南高嘉週末活動美食提醒',
    'X-WR-TIMEZONE:Asia/Taipei',
    ...vevents,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function generateSingleWeekIcs(reminder, deepLinkUrl, regionLabel = '') {
  if (!reminder || reminder.skipped) return '';
  return wrapIcsCalendar([buildIcsEventBlock(reminder, deepLinkUrl, regionLabel)]);
}

/**
 * 產生未來 52 週（全年）每週五 17:00 提醒 .ics（自動套用 holidays.json 提前／延後／停發規則）
 */
export function generateAnnualIcs(
  holidays = [],
  deepLinkUrl = '',
  regionLabel = '',
  referenceDate = new Date(),
  timeStr = DEFAULT_TIME
) {
  let cursorFri = getCurrentOrNextFriday(referenceDate);
  const blocks = [];

  for (let w = 0; w < 52; w += 1) {
    const resolved = resolveReminderForFriday(cursorFri, holidays, null, timeStr);
    if (!resolved.skipped) {
      blocks.push(buildIcsEventBlock(resolved, deepLinkUrl, regionLabel));
    }
    cursorFri = addDays(cursorFri, 7);
  }

  return wrapIcsCalendar(blocks);
}
