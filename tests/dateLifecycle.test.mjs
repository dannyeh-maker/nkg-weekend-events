import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getEventLifecycle,
  deriveEventTimestamps,
  formatTaipeiReferenceTime,
  parseTaipeiTimestamp,
} from '../js/dateLifecycle.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NOW_REF_MS = Date.parse('2026-12-24T20:00:00+08:00'); // 2026-12-24 20:00 GMT+8

console.log('=== 執行 dateLifecycle 三態生命週期單元測試 ===');
console.log('基準時間:', formatTaipeiReferenceTime(NOW_REF_MS));

// 1. 昨日已結束活動 -> expired
{
  const yesterdayEvent = {
    id: 'test-yesterday',
    title: '昨日已結束市集',
    event_type: 'weekend_only',
    start_at: '2026-12-23T10:00:00+08:00',
    end_at: '2026-12-23T18:00:00+08:00',
  };
  const res = getEventLifecycle(yesterdayEvent, NOW_REF_MS);
  assert.equal(res.status, 'expired', '昨日已結束活動應判為 expired');
  console.log('✓ [PASS] 昨日已結束活動 -> expired');
}

// 2. 今日進行中活動 -> active
{
  const todayActiveEvent = {
    id: 'test-today-active',
    title: '平安夜星光音樂會',
    event_type: 'weekend_only',
    start_at: '2026-12-24T18:00:00+08:00',
    end_at: '2026-12-24T22:00:00+08:00',
  };
  const res = getEventLifecycle(todayActiveEvent, NOW_REF_MS);
  assert.equal(res.status, 'active', '今日進行中活動應判為 active');
  console.log('✓ [PASS] 今日進行中活動 -> active');
}

// 3. 尚未開始的週末活動 -> upcoming
{
  const upcomingEvent = {
    id: 'test-upcoming',
    title: '善化糖廠週末市集',
    event_type: 'weekend_only',
    start_at: '2026-12-26T11:00:00+08:00',
    end_at: '2026-12-27T17:30:00+08:00',
  };
  const res = getEventLifecycle(upcomingEvent, NOW_REF_MS);
  assert.equal(res.status, 'upcoming', '尚未開始活動應判為 upcoming');
  console.log('✓ [PASS] 尚未開始週末活動 -> upcoming');
}

// 4. 跨午夜活動（21:00 - 02:00）自動推算與邊界判定
{
  const crossMidnight = deriveEventTimestamps(
    {
      id: 'test-cross-midnight',
      event_type: 'weekend_only',
      day_tags: ['週五晚'],
      time_text: '21:00 - 02:00',
      weekend_range: '2026-12-25 ~ 2026-12-27',
    },
    NOW_REF_MS
  );
  assert.equal(crossMidnight.start_at, '2026-12-25T21:00:00+08:00');
  assert.equal(crossMidnight.end_at, '2026-12-26T02:00:00+08:00', '跨午夜結束日應自動 +1 天');

  const at0100 = getEventLifecycle(crossMidnight, Date.parse('2026-12-26T01:00:00+08:00'));
  assert.equal(at0100.status, 'active', '跨午夜 01:00 應仍為 active');

  const at0201 = getEventLifecycle(crossMidnight, Date.parse('2026-12-26T02:01:00+08:00'));
  assert.equal(at0201.status, 'expired', '跨午夜 02:01 應判為 expired');
  console.log('✓ [PASS] 跨午夜活動（21:00 - 02:00）-> 01:00 active / 02:01 expired');
}

// 5. 跨週 seasonal_festival（以 festival_end_at 為準）未到期案例
{
  const bandFest = {
    id: 'cyi-band-fest',
    title: '嘉義市國際管樂節',
    event_type: 'seasonal_festival',
    start_at: '2026-12-19T10:00:00+08:00',
    end_at: '2026-12-20T21:00:00+08:00', // 即使單週 end_at 過了，festival_end_at 仍有效
    festival_end_at: '2027-01-01T23:59:59+08:00',
  };
  const res = getEventLifecycle(bandFest, NOW_REF_MS);
  assert.equal(res.status, 'active', '跨週期間節慶在 festival_end_at 前應為 active');

  const afterFest = getEventLifecycle(bandFest, Date.parse('2027-01-02T00:00:01+08:00'));
  assert.equal(afterFest.status, 'expired', '跨週期間節慶過了 festival_end_at 應為 expired');
  console.log('✓ [PASS] 跨週 seasonal_festival -> 未到期 active / 過期 expired');
}

// 6. 純日期無結束時間自動補 23:59:59+08:00
{
  const dateOnlyMs = parseTaipeiTimestamp('2026-12-24', true);
  assert.equal(dateOnlyMs, Date.parse('2026-12-24T23:59:59+08:00'));
  const res = getEventLifecycle(
    { start_at: '2026-12-24', end_at: '2026-12-24', event_type: 'weekend_only' },
    NOW_REF_MS
  );
  assert.equal(res.status, 'active', '當日純日期在 20:00 應仍為 active');
  console.log('✓ [PASS] 純日期自動補 23:59:59+08:00');
}

// 7. 檢核專案實際 data/weekend-events.json 全數欄位完整性
{
  const jsonPath = path.resolve(__dirname, '../data/weekend-events.json');
  const payload = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.ok(payload.generated_at && payload.generated_at.endsWith('+08:00'), '應含 +08:00 generated_at');
  assert.ok(Array.isArray(payload.events) && payload.events.length >= 20, 'events 陣列應完整');
  for (const ev of payload.events) {
    assert.ok(ev.start_at && ev.start_at.includes('+08:00'), `${ev.id} 缺少 +08:00 start_at`);
    assert.ok(ev.end_at && ev.end_at.includes('+08:00'), `${ev.id} 缺少 +08:00 end_at`);
    const lc = getEventLifecycle(ev, NOW_REF_MS);
    assert.notEqual(lc.status, 'expired', `預設活動 ${ev.id} 在基準日不應已過期`);
  }
  console.log(`✓ [PASS] data/weekend-events.json 全數 ${payload.events.length} 筆皆含 +08:00 時間且無過期`);
}

console.log('=== 所有 7 項單元測試全數通過！ ===');
