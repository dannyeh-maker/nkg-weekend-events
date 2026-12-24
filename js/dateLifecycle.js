/**
 * Asia/Taipei (+08:00) 三態活動生命週期引擎（單一真相來源）
 * 嚴禁使用 new Date().toISOString().slice(0, 10) 避免 UTC 跨日誤差
 */

const TAIPEI_TZ = 'Asia/Taipei';
const TAIPEI_OFFSET = '+08:00';

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * 取得指定毫秒時間戳在 Asia/Taipei 時區的年月日時分秒
 */
export function getTaipeiParts(nowMs = Date.now()) {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: TAIPEI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const map = {};
  for (const part of dtf.formatToParts(new Date(nowMs))) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(hour),
    minute: Number(map.minute),
    second: Number(map.second),
    ymd: `${map.year}-${map.month}-${map.day}`,
    hm: `${hour}:${map.minute}`,
  };
}

/**
 * 格式化目前判定基準時間（例："2026-12-24 20:00 (GMT+8)"）
 */
export function formatTaipeiReferenceTime(nowMs = Date.now()) {
  const p = getTaipeiParts(nowMs);
  return `${p.ymd} ${p.hm} (GMT+8)`;
}

/**
 * 將 YYYY-MM-DD 與時分秒組合為含 +08:00 時區的 ISO 8601 字串
 */
export function toTaipeiIso(ymd, hh = 0, mm = 0, ss = 0) {
  return `${ymd}T${pad2(hh)}:${pad2(mm)}:${pad2(ss)}${TAIPEI_OFFSET}`;
}

/**
 * 在 YYYY-MM-DD 上加減天數（純日曆運算，不走 UTC 跨日）
 */
export function shiftYmd(ymd, deltaDays) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * 將 ISO 8601 字串或純日期 YYYY-MM-DD 解析為 UTC 毫秒時間戳（預設視為 +08:00）
 * 若只有日期無結束時間，defaultEndOfDay = true 時自動補 23:59:59+08:00
 */
export function parseTaipeiTimestamp(raw, defaultEndOfDay = false) {
  const s = String(raw || '').trim();
  if (!s) return NaN;

  // 純日期格式 YYYY-MM-DD 或 YYYY/MM/DD
  const dateOnly = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (dateOnly) {
    const ymd = `${dateOnly[1]}-${pad2(Number(dateOnly[2]))}-${pad2(Number(dateOnly[3]))}`;
    const iso = defaultEndOfDay ? toTaipeiIso(ymd, 23, 59, 59) : toTaipeiIso(ymd, 0, 0, 0);
    return Date.parse(iso);
  }

  // 有時間但缺時區偏移（例：2026-12-26T16:00:00）自動補 +08:00
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    const withSec = s.length === 16 ? `${s}:00` : s;
    return Date.parse(`${withSec}${TAIPEI_OFFSET}`);
  }

  return Date.parse(s);
}

/**
 * 將任意時間字串正規化為標準 ISO 8601 +08:00 字串
 */
export function normalizeTaipeiIso(raw, defaultEndOfDay = false) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const dateOnly = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (dateOnly) {
    const ymd = `${dateOnly[1]}-${pad2(Number(dateOnly[2]))}-${pad2(Number(dateOnly[3]))}`;
    return defaultEndOfDay ? toTaipeiIso(ymd, 23, 59, 59) : toTaipeiIso(ymd, 0, 0, 0);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
    return `${s}:00${TAIPEI_OFFSET}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
    return `${s}${TAIPEI_OFFSET}`;
  }
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) return '';
  const p = getTaipeiParts(ms);
  return toTaipeiIso(p.ymd, p.hour, p.minute, p.second);
}

/**
 * 依目前台北時間推算本週五／週六／週日的 YYYY-MM-DD（不使用 toISOString）
 */
export function getTaipeiWeekendMap(nowMs = Date.now(), weekendRange = '') {
  if (weekendRange) {
    const m = String(weekendRange).match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (m) {
      const fri = `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
      return { 週五晚: fri, 週六: shiftYmd(fri, 1), 週日: shiftYmd(fri, 2) };
    }
  }

  const p = getTaipeiParts(nowMs);
  const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(); // 0=Sun..5=Fri..6=Sat
  let offsetToFri;
  if (dow === 0) offsetToFri = -2;
  else if (dow === 6) offsetToFri = -1;
  else offsetToFri = 5 - dow;

  const fri = shiftYmd(p.ymd, offsetToFri);
  return { 週五晚: fri, 週六: shiftYmd(fri, 1), 週日: shiftYmd(fri, 2) };
}

/**
 * 從文字（如 festival_period）擷取所有西元日期 YYYY-MM-DD
 */
export function extractAllDatesYmd(text = '') {
  const matches = [...String(text || '').matchAll(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/g)];
  return matches.map((m) => `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`);
}

/**
 * 為缺少 start_at / end_at 的舊資料自動推算結構化 +08:00 ISO 時間欄位
 */
export function deriveEventTimestamps(ev, referenceNowMs = Date.now()) {
  let start_at = normalizeTaipeiIso(ev.start_at, false);
  let end_at = normalizeTaipeiIso(ev.end_at, true);
  let festival_end_at = normalizeTaipeiIso(ev.festival_end_at, true);

  // 若有舊的 end_date 欄位，補成該日 23:59:59+08:00
  if (!end_at && ev.end_date) {
    end_at = normalizeTaipeiIso(ev.end_date, true);
  }

  // 若有明確西元日期區間寫在 festival_period 內，優先擷取
  const periodDates = extractAllDatesYmd(ev.festival_period || '');
  if (!start_at && periodDates.length >= 1) {
    start_at = toTaipeiIso(periodDates[0], 0, 0, 0);
  }
  if (!festival_end_at && ev.event_type === 'seasonal_festival' && periodDates.length >= 2) {
    festival_end_at = toTaipeiIso(periodDates[periodDates.length - 1], 23, 59, 59);
  }
  if (!end_at && periodDates.length >= 2) {
    end_at = toTaipeiIso(periodDates[periodDates.length - 1], 23, 59, 59);
  }

  // 若仍缺 start_at 或 end_at，依 day_tags + time_text 推算本週末實際起訖時間（支援跨午夜）
  if (!start_at || !end_at) {
    const wk = getTaipeiWeekendMap(referenceNowMs, ev.weekend_range || '');
    const tags = Array.isArray(ev.day_tags) && ev.day_tags.length > 0 ? ev.day_tags : ['週六', '週日'];
    const firstYmd = wk[tags[0]] || wk['週六'];
    const lastYmd = wk[tags[tags.length - 1]] || firstYmd;

    const tm = String(ev.time_text || '').match(
      /(\d{1,2})[:：](\d{2})\s*[-~～至]\s*(\d{1,2})[:：](\d{2})/
    );

    if (tm) {
      const sh = Math.min(23, Math.max(0, Number(tm[1])));
      const sm = Math.min(59, Math.max(0, Number(tm[2])));
      let eh = Number(tm[3]);
      const em = Math.min(59, Math.max(0, Number(tm[4])));

      if (!start_at) start_at = toTaipeiIso(firstYmd, sh, sm, 0);

      if (!end_at) {
        if (eh >= 24) {
          end_at = toTaipeiIso(lastYmd, 23, 59, 59);
        } else if (eh < sh || (eh === sh && em < sm)) {
          // 跨午夜活動（例如 21:00 - 02:00）：結束日自動 +1 天
          end_at = toTaipeiIso(shiftYmd(lastYmd, 1), eh, em, 0);
        } else {
          end_at = toTaipeiIso(lastYmd, eh, em, 0);
        }
      }
    } else {
      if (!start_at) {
        start_at = tags[0] === '週五晚' ? toTaipeiIso(firstYmd, 17, 0, 0) : toTaipeiIso(firstYmd, 9, 0, 0);
      }
      if (!end_at) {
        end_at = toTaipeiIso(lastYmd, 23, 59, 59);
      }
    }
  }

  return {
    start_at,
    end_at,
    festival_end_at: festival_end_at || (ev.event_type === 'seasonal_festival' ? end_at : ''),
  };
}

/**
 * 單一真相來源：判定活動三態生命週期
 * - upcoming（未開始）: nowMs < startMs
 * - active（進行中）:   startMs <= nowMs <= endMs
 * - expired（已過期）:  nowMs > endMs
 */
export function getEventLifecycle(ev, nowMs = Date.now()) {
  const derived = deriveEventTimestamps(ev || {}, nowMs);
  const startMs = parseTaipeiTimestamp(derived.start_at, false);

  const effectiveEndIso =
    ev?.event_type === 'seasonal_festival' && derived.festival_end_at
      ? derived.festival_end_at
      : derived.end_at;
  const endMs = parseTaipeiTimestamp(effectiveEndIso, true);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return {
      status: 'upcoming',
      startMs: NaN,
      endMs: NaN,
      start_at: derived.start_at,
      end_at: effectiveEndIso,
    };
  }

  let status;
  if (nowMs < startMs) {
    status = 'upcoming';
  } else if (nowMs <= endMs) {
    status = 'active';
  } else {
    status = 'expired';
  }

  return {
    status,
    startMs,
    endMs,
    start_at: derived.start_at,
    end_at: effectiveEndIso,
  };
}
