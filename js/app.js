import {
  CITIES,
  DISTRICTS_BY_CITY,
  DISTRICT_NEIGHBORS,
  DEFAULT_PINNED_DISTRICTS,
  UNKNOWN_DISTRICT,
  normalizeText,
  normalizeCity,
  isValidDistrict,
  getPinKey,
} from './districts.js';
import {
  normalizeEvent,
  parseImportInput,
  normalizeFood,
  parseFoodImportInput,
  validateSourceUrl,
  buildDirectSearchUrl,
  buildBackupSearchUrl,
  getEventLifecycle,
} from './parser.js';
import { formatTaipeiReferenceTime } from './dateLifecycle.js';
import {
  getNextReminder,
  buildDeepLinkUrl,
  generateSingleWeekIcs,
  generateAnnualIcs,
} from './reminderEngine.js';
import {
  buildEventGoogleCalendarUrl,
  buildDinnerGoogleCalendarUrl,
  getShortDateLabel,
} from './googleCalendarHelper.js';
import {
  buildSingleEventIcs,
  buildSingleDinnerIcs,
  buildBatchItineraryIcs,
  deliverIcsToDevice,
} from './icsCalendarHelper.js';

const STORAGE_KEYS = {
  EVENTS: 'nkg_weekend_events_v8',
  EVENTS_SOURCE: 'nkg_weekend_events_source_v8',
  EVENTS_GENERATED_AT: 'nkg_weekend_events_gen_v8',
  EVENTS_RANGE: 'nkg_weekend_events_range_v8',
  FOODS: 'nkg_district_foods_v2',
  FOODS_SOURCE: 'nkg_district_foods_source_v2',
  PINNED: 'nkg_pinned_districts_v1',
  ITINERARY: 'nkg_itinerary_ids_v1',
  ITINERARY_DAY_MAP: 'nkg_itinerary_day_map_v1',
  DINNER_PLAN: 'nkg_dinner_plan_v1',
  TRACKED_FESTIVALS: 'nkg_tracked_festivals_v1',
  REMINDER_OVERRIDE: 'nkg_reminder_override_v1',
  REMINDER_TARGET: 'nkg_reminder_target_v1',
  AUTO_OPEN_GCAL: 'nkg_auto_open_gcal_v1',
};

const DAY_ORDER = ['週五晚', '週六', '週日'];
const FOOD_CATEGORIES = ['全部', '正餐主食', '夜市點心', '甜品飲料'];
const EVENT_TYPE_FILTERS = [
  { key: 'default', label: '全部' },
  { key: 'weekend_only', label: '本週末限定' },
  { key: 'seasonal_festival', label: '🎪 期間節慶/盛事' },
  { key: 'arts_center', label: '🎭 藝文展演' },
  { key: 'library', label: '📚 圖書館' },
  { key: 'include_ongoing', label: '含長期展覽' },
];

const state = {
  events: [],
  foods: [],
  holidays: [],
  annualFestivals: [],
  eventsSourceLabel: '預設活動檔',
  foodsSourceLabel: '預設小吃庫',
  activeTab: 'explore', // explore | itinerary | import
  importModeTab: 'events', // events | foods | reminder
  selectedCity: '全部',
  selectedDistrictKeys: [], // string[] of "city::district"
  dropdownOpen: false,
  dropdownSearch: '',
  dropdownHideZero: false,
  searchQuery: '',
  selectedDay: '全部時段',
  selectedTypeFilter: 'default', // default (weekend_only + seasonal_festival) | weekend_only | seasonal_festival | include_ongoing
  showExpired: false,
  activeFestivalId: null, // 點擊年度節慶膠囊時的鎖定節慶 ID
  annualModalOpen: false,
  annualModalCity: '全部',
  pinnedKeys: [],
  itineraryIds: [],
  itineraryDayMap: {}, // { [eventId]: '週五晚' | '週六' | '週日' }
  trackedFestivalIds: [],
  dinnerPlan: { 週五晚: [], 週六: [], 週日: [] },
  autoOpenGcal: true,
  pendingDayPickerEventId: null,
  reminderOverride: null, // { base_friday, mode }
  reminderTargetKey: '', // "臺南市::安南區" | ""
  expandedFoodCards: new Set(),
  foodDrawerFilters: new Map(), // eventId -> { category: '全部', dinnerOnly: false }
  emptyDistrictNotice: null,
  parsedEventPreview: null,
  importKeepExpired: false,
  parsedFoodPreview: null,
  deferredInstallPrompt: null,
  installBannerDismissed: false,
  isStandalone: false,
  isLineBrowser: false,
  isIos: false,
  isIosSafari: false,
};

// ===== LocalStorage Helpers =====
function loadStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveStorageJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('localStorage 寫入失敗:', err);
  }
}

function initUserPrefs() {
  const savedPins = loadStorageJson(STORAGE_KEYS.PINNED, null);
  if (Array.isArray(savedPins)) {
    state.pinnedKeys = savedPins;
  } else {
    state.pinnedKeys = DEFAULT_PINNED_DISTRICTS.map((p) => getPinKey(p.city, p.district));
    saveStorageJson(STORAGE_KEYS.PINNED, state.pinnedKeys);
  }

  const savedItinerary = loadStorageJson(STORAGE_KEYS.ITINERARY, []);
  state.itineraryIds = Array.isArray(savedItinerary) ? savedItinerary : [];

  const savedDayMap = loadStorageJson(STORAGE_KEYS.ITINERARY_DAY_MAP, {});
  state.itineraryDayMap = savedDayMap && typeof savedDayMap === 'object' ? savedDayMap : {};

  const savedAutoGcal = localStorage.getItem(STORAGE_KEYS.AUTO_OPEN_GCAL);
  state.autoOpenGcal = savedAutoGcal === null ? true : savedAutoGcal === 'true';

  const savedTracked = loadStorageJson(STORAGE_KEYS.TRACKED_FESTIVALS, []);
  state.trackedFestivalIds = Array.isArray(savedTracked) ? savedTracked : [];

  const savedDinner = loadStorageJson(STORAGE_KEYS.DINNER_PLAN, null);
  if (savedDinner && typeof savedDinner === 'object') {
    state.dinnerPlan = {
      週五晚: Array.isArray(savedDinner['週五晚']) ? savedDinner['週五晚'] : [],
      週六: Array.isArray(savedDinner['週六']) ? savedDinner['週六'] : [],
      週日: Array.isArray(savedDinner['週日']) ? savedDinner['週日'] : [],
    };
  }

  state.reminderOverride = loadStorageJson(STORAGE_KEYS.REMINDER_OVERRIDE, null);
  state.reminderTargetKey =
    localStorage.getItem(STORAGE_KEYS.REMINDER_TARGET) ||
    (state.pinnedKeys[0] || '臺南市::安南區');
}

async function loadHolidaysData() {
  try {
    const res = await fetch('./data/holidays.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.holidays = Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn('載入假日表失敗，將使用預設週五 17:00 規則:', err);
    state.holidays = [];
  }
}

async function loadAnnualFestivalsData() {
  try {
    const res = await fetch('./data/annual-festivals.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.annualFestivals = Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn('載入年度節慶資料庫失敗:', err);
    state.annualFestivals = [];
  }
}

function applyDeepLinkFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const rawCity = params.get('city');
  const rawDistrict = params.get('district');
  const rawDay = params.get('day');
  const rawTab = params.get('tab');
  const rawSubtab = params.get('subtab');

  const appliedNotes = [];

  if (rawTab && ['explore', 'itinerary', 'import'].includes(rawTab)) {
    state.activeTab = rawTab;
  }
  if (rawSubtab && ['events', 'foods', 'reminder'].includes(rawSubtab)) {
    state.activeTab = 'import';
    state.importModeTab = rawSubtab;
  }

  let matchedCity = '';
  if (rawCity) {
    matchedCity = normalizeCity(rawCity);
    if (matchedCity) {
      state.selectedCity = matchedCity;
      appliedNotes.push(matchedCity);
    }
  }

  if (rawDistrict) {
    const normDist = normalizeText(rawDistrict);
    if (matchedCity && isValidDistrict(matchedCity, normDist)) {
      state.selectedDistrictKeys = [getPinKey(matchedCity, normDist)];
      appliedNotes.push(normDist);
    } else if (!matchedCity) {
      for (const c of CITIES) {
        if (isValidDistrict(c, normDist)) {
          state.selectedCity = c;
          state.selectedDistrictKeys = [getPinKey(c, normDist)];
          appliedNotes.push(`${c}・${normDist}`);
          break;
        }
      }
    }
  }

  if (rawDay && ['全部時段', ...DAY_ORDER].includes(rawDay)) {
    state.selectedDay = rawDay;
    if (rawDay !== '全部時段') appliedNotes.push(rawDay);
  }

  if (appliedNotes.length > 0) {
    setTimeout(() => {
      showToast(`已透過提醒連結定位：${appliedNotes.join('・')}`);
    }, 350);
  }
}

async function loadEventsData(forceDefault = false, { bustCache = false } = {}) {
  const localEvents = loadStorageJson(STORAGE_KEYS.EVENTS, null);
  const localGenAt = localStorage.getItem(STORAGE_KEYS.EVENTS_GENERATED_AT) || '';
  const localRange = localStorage.getItem(STORAGE_KEYS.EVENTS_RANGE) || '';

  let serverPayload = null;
  try {
    const url = bustCache
      ? `./data/weekend-events.json?t=${Date.now()}`
      : './data/weekend-events.json';
    const res = await fetch(url, { cache: 'no-cache' });
    if (res.ok) {
      const raw = await res.json();
      if (Array.isArray(raw)) {
        serverPayload = { generated_at: '', weekend_range: '', events: raw };
      } else if (raw && Array.isArray(raw.events)) {
        serverPayload = {
          generated_at: String(raw.generated_at || ''),
          weekend_range: String(raw.weekend_range || ''),
          events: raw.events,
        };
      }
    }
  } catch (err) {
    console.warn('網路讀取 weekend-events.json 失敗，改用本機快取:', err);
  }

  // 若伺服器 JSON 的 generated_at 或 weekend_range 新於 localStorage，強制以較新檔期為準避免舊週資料復燃
  const serverGenMs = serverPayload?.generated_at ? Date.parse(serverPayload.generated_at) : NaN;
  const localGenMs = localGenAt ? Date.parse(localGenAt) : NaN;
  const serverIsNewer =
    Boolean(serverPayload) &&
    ((!Number.isNaN(serverGenMs) && (Number.isNaN(localGenMs) || serverGenMs > localGenMs)) ||
      (serverPayload.weekend_range && localRange && serverPayload.weekend_range !== localRange));

  if (!forceDefault && !serverIsNewer && Array.isArray(localEvents) && localEvents.length > 0) {
    state.events = localEvents.map((e, i) => normalizeEvent(e, i));
    state.eventsSourceLabel = localStorage.getItem(STORAGE_KEYS.EVENTS_SOURCE) || '本機匯入活動';
    return;
  }

  if (serverPayload) {
    state.events = serverPayload.events.map((e, i) => normalizeEvent(e, i));
    state.eventsSourceLabel = serverPayload.weekend_range
      ? `最新檔期 ${serverPayload.weekend_range}`
      : '預設活動檔';
    localStorage.setItem(STORAGE_KEYS.EVENTS_GENERATED_AT, serverPayload.generated_at || '');
    localStorage.setItem(STORAGE_KEYS.EVENTS_RANGE, serverPayload.weekend_range || '');
    if (forceDefault || serverIsNewer) {
      localStorage.removeItem(STORAGE_KEYS.EVENTS);
      localStorage.removeItem(STORAGE_KEYS.EVENTS_SOURCE);
      if (serverIsNewer && Array.isArray(localEvents) && localEvents.length > 0) {
        setTimeout(() => showToast('偵測到較新週末檔期資料，已自動更新清單！'), 400);
      }
    }
    return;
  }

  if (Array.isArray(localEvents) && localEvents.length > 0) {
    state.events = localEvents.map((e, i) => normalizeEvent(e, i));
    state.eventsSourceLabel = '離線本機快取';
  } else {
    showToast('無法讀取預設活動資料檔，請檢查網路或離線快取');
  }
}

async function loadFoodsData(forceDefault = false) {
  if (!forceDefault) {
    const localFoods = loadStorageJson(STORAGE_KEYS.FOODS, null);
    if (Array.isArray(localFoods) && localFoods.length > 0) {
      state.foods = localFoods.map((f, i) => normalizeFood(f, i));
      state.foodsSourceLabel = localStorage.getItem(STORAGE_KEYS.FOODS_SOURCE) || '本機匯入小吃';
      return;
    }
  }

  try {
    const res = await fetch('./data/district-foods.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.foods = Array.isArray(data) ? data.map((f, i) => normalizeFood(f, i)) : [];
    state.foodsSourceLabel = '預設小吃庫';
    if (forceDefault) {
      localStorage.removeItem(STORAGE_KEYS.FOODS);
      localStorage.removeItem(STORAGE_KEYS.FOODS_SOURCE);
    }
  } catch (err) {
    console.error('載入小吃資料失敗:', err);
    showToast('無法讀取預設小吃資料檔，請檢查網路或離線快取');
  }
}

// ===== Food Lookup for Events =====
function scoreFoodPriority(food) {
  let score = 0;
  if (food.dinner_friendly) score += 10;
  if (food.category === '正餐主食') score += 5;
  else if (food.category === '夜市點心') score += 2;
  return score;
}

function getFoodsForEvent(ev) {
  const byId = new Map(state.foods.map((f) => [f.food_id, f]));
  const result = [];
  const seen = new Set();

  if (Array.isArray(ev.nearby_food_ids) && ev.nearby_food_ids.length > 0) {
    for (const id of ev.nearby_food_ids) {
      const f = byId.get(id);
      if (f && !seen.has(f.food_id)) {
        result.push(f);
        seen.add(f.food_id);
      }
    }
  }

  // 自動補齊同 city + district 的全部小吃（確保批次追加的新口袋名單即時出現）
  for (const f of state.foods) {
    if (f.city === ev.city && f.district === ev.district && !seen.has(f.food_id)) {
      result.push(f);
      seen.add(f.food_id);
    }
  }

  // 預設優先排序：dinner_friendly: true 的正餐主食排最前面
  return result.sort((a, b) => scoreFoodPriority(b) - scoreFoodPriority(a));
}

function getFoodDrawerFilter(eventId) {
  return state.foodDrawerFilters.get(eventId) || { category: '全部', dinnerOnly: false };
}

function getTargetDinnerDay(ev) {
  if (state.selectedDay !== '全部時段' && ev.day_tags.includes(state.selectedDay)) {
    return state.selectedDay;
  }
  return ev.day_tags[0] || '週六';
}

// ===== Filtering Logic =====
function getBaseFilteredEvents({ ignoreDistrict = false } = {}) {
  const q = normalizeText(state.searchQuery).toLowerCase();
  const nowMs = Date.now();

  return state.events.filter((ev) => {
    const lifecycle = getEventLifecycle(ev, nowMs);
    if (!state.showExpired && lifecycle.status === 'expired') return false;
    if (state.selectedTypeFilter === 'default' && ev.event_type === 'ongoing') return false;
    if (state.selectedTypeFilter === 'weekend_only' && ev.event_type !== 'weekend_only') return false;
    if (state.selectedTypeFilter === 'seasonal_festival' && ev.event_type !== 'seasonal_festival') return false;
    if (state.selectedTypeFilter === 'arts_center' && ev.venue_category !== 'arts_center') return false;
    if (state.selectedTypeFilter === 'library' && ev.venue_category !== 'library') return false;

    if (state.selectedDay !== '全部時段' && !ev.day_tags.includes(state.selectedDay)) {
      return false;
    }

    if (state.selectedCity !== '全部' && ev.city !== state.selectedCity) {
      return false;
    }

    if (!ignoreDistrict && state.selectedDistrictKeys.length > 0) {
      if (!state.selectedDistrictKeys.includes(getPinKey(ev.city, ev.district))) {
        return false;
      }
    }

    if (q) {
      const nearbyFoods = getFoodsForEvent(ev);
      const foodText = nearbyFoods
        .map((f) => `${f.name} ${f.category} ${f.signature_dish}`)
        .join(' ');
      const haystack = normalizeText(
        `${ev.title} ${ev.city} ${ev.district} ${ev.venue} ${ev.summary} ${ev.festival_period || ''} ${ev.weekend_highlight || ''} ${ev.source_name} ${foodText}`
      ).toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

function getDistrictCounts() {
  const eventsForCount = getBaseFilteredEvents({ ignoreDistrict: true });
  const counts = new Map();
  for (const ev of eventsForCount) {
    const key = getPinKey(ev.city, ev.district);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function getDropdownCandidateItems(counts) {
  const q = normalizeText(state.dropdownSearch).toLowerCase();
  const targetCities = state.selectedCity === '全部' ? CITIES : [state.selectedCity];
  const allItems = [];
  const seen = new Set();

  for (const city of targetCities) {
    const list = DISTRICTS_BY_CITY[city] || [];
    for (const district of list) {
      const key = getPinKey(city, district);
      if (seen.has(key)) continue;
      seen.add(key);
      const count = counts.get(key) || 0;
      if (state.dropdownHideZero && count === 0) continue;
      if (q && !normalizeText(`${city}${district}`).toLowerCase().includes(q)) continue;
      allItems.push({
        city,
        district,
        key,
        count,
        isPinned: state.pinnedKeys.includes(key),
        isSelected: state.selectedDistrictKeys.includes(key),
      });
    }
    const unkKey = getPinKey(city, UNKNOWN_DISTRICT);
    const unkCount = counts.get(unkKey) || 0;
    if (unkCount > 0 && (!q || normalizeText(`${city}${UNKNOWN_DISTRICT}`).toLowerCase().includes(q))) {
      allItems.push({
        city,
        district: UNKNOWN_DISTRICT,
        key: unkKey,
        count: unkCount,
        isPinned: state.pinnedKeys.includes(unkKey),
        isSelected: state.selectedDistrictKeys.includes(unkKey),
      });
    }
  }

  return allItems;
}

function renderDistrictDropdown() {
  const triggerBtn = document.getElementById('district-dropdown-trigger');
  const triggerText = document.getElementById('district-trigger-text');
  const selectedChipsEl = document.getElementById('selected-district-chips');
  const panelEl = document.getElementById('district-dropdown-panel');
  const listEl = document.getElementById('district-dropdown-list');
  const statsEl = document.getElementById('dd-footer-stats');
  const hideZeroCb = document.getElementById('dd-hide-zero-toggle');

  const counts = getDistrictCounts();
  const activeTheme = getCityTheme(state.selectedCity);
  const selectedCount = state.selectedDistrictKeys.length;

  // 1. 觸發按鈕樣式與文案
  if (triggerBtn) {
    triggerBtn.dataset.cityTheme = activeTheme;
    triggerBtn.classList.toggle('open', state.dropdownOpen);
    triggerBtn.classList.toggle('has-selection', selectedCount > 0);
    triggerBtn.setAttribute('aria-expanded', state.dropdownOpen ? 'true' : 'false');
  }
  if (triggerText) {
    triggerText.textContent =
      selectedCount > 0
        ? `📍 已選 ${selectedCount} 個行政區`
        : '📍 選擇行政區（可複選・目前全部）';
  }

  // 2. 已選行政區快速膠囊列（收合狀態也能一鍵取消單區或全部）
  if (selectedChipsEl) {
    if (selectedCount === 0) {
      selectedChipsEl.hidden = true;
      selectedChipsEl.innerHTML = '';
    } else {
      selectedChipsEl.hidden = false;
      const chipsHtml = state.selectedDistrictKeys
        .map((key) => {
          const [city, district] = key.split('::');
          const theme = getCityTheme(city);
          const shortCity = (city || '').replace(/市|縣/, '');
          return `
            <button
              type="button"
              class="selected-dist-chip"
              data-action="remove-selected-district"
              data-key="${esc(key)}"
              data-city-theme="${theme}"
              title="點擊移除 ${esc(city)}・${esc(district)}"
            >
              <span>${esc(shortCity)}・${esc(district)}</span>
              <span class="chip-x" aria-hidden="true">×</span>
            </button>
          `;
        })
        .join('');
      selectedChipsEl.innerHTML = `
        ${chipsHtml}
        <button type="button" class="selected-dist-clear-btn" data-action="dd-clear-all">清除全部</button>
      `;
    }
  }

  // 3. 下拉面板展開狀態
  if (panelEl) {
    panelEl.hidden = !state.dropdownOpen;
    panelEl.dataset.cityTheme = activeTheme;
  }
  if (hideZeroCb) {
    hideZeroCb.checked = state.dropdownHideZero;
  }

  if (!state.dropdownOpen || !listEl) return;

  const items = getDropdownCandidateItems(counts);

  // 建立單列選項 HTML（每列高度 >= 44px）
  const renderRow = (item, showCityPrefix = false) => {
    const theme = getCityTheme(item.city);
    const shortCity = item.city.replace(/市|縣/, '');
    const countLabel = item.count > 0 ? `${item.count} 場活動` : '0';
    return `
      <div class="dd-row ${item.isSelected ? 'is-selected' : ''} ${item.count === 0 ? 'is-zero' : ''}" data-city-theme="${theme}">
        <label class="dd-row-main">
          <input
            type="checkbox"
            class="dd-checkbox"
            data-action="dd-toggle-item"
            data-key="${esc(item.key)}"
            ${item.isSelected ? 'checked' : ''}
          />
          <span class="dd-row-name">
            ${showCityPrefix ? `<span class="dd-city-prefix">${esc(shortCity)}</span>` : ''}
            ${esc(item.district)}
          </span>
          <span class="dd-count-badge ${item.count > 0 ? 'has-events' : 'zero-events'}">${esc(countLabel)}</span>
        </label>
        <button
          type="button"
          class="dd-pin-btn ${item.isPinned ? 'is-pinned' : ''}"
          data-action="toggle-pin"
          data-city="${esc(item.city)}"
          data-district="${esc(item.district)}"
          title="${item.isPinned ? '移出常用釘選區' : '加入常用釘選區'}"
          aria-label="${item.isPinned ? '移出常用釘選區' : '加入常用釘選區'} ${esc(item.district)}"
        >📌</button>
      </div>
    `;
  };

  let listHtml = '';

  // 群組 A：📌 常用釘選區置頂
  const pinnedItems = items
    .filter((it) => it.isPinned)
    .sort((a, b) => state.pinnedKeys.indexOf(a.key) - state.pinnedKeys.indexOf(b.key));

  if (pinnedItems.length > 0) {
    listHtml += `
      <div class="dd-group-header is-pinned-group">📌 常用釘選區</div>
      ${pinnedItems.map((it) => renderRow(it, state.selectedCity === '全部')).join('')}
    `;
  }

  // 群組 B：依縣市分組（避免重複列出已在釘選區的項目？保留完整縣市列表或僅列剩餘皆可；保留完整縣市但標示，或僅列未釘選以保持精簡。為避免 checkbox 重複混淆，縣市群組顯示該縣市所有未釘選區，若已釘選則在上方置頂區一目了然）
  const targetCities = state.selectedCity === '全部' ? CITIES : [state.selectedCity];
  for (const city of targetCities) {
    const cityItems = items.filter((it) => it.city === city && !it.isPinned);
    if (cityItems.length === 0) continue;
    const theme = getCityTheme(city);
    listHtml += `
      <div class="dd-group-header" data-city-theme="${theme}">${esc(city)}</div>
      ${cityItems.map((it) => renderRow(it, false)).join('')}
    `;
  }

  if (!listHtml) {
    listHtml = `<div class="dd-empty-msg">找不到符合條件的行政區，請調整搜尋字或取消「隱藏 0 活動」。</div>`;
  }

  listEl.innerHTML = listHtml;

  // 4. 面板底部即時統計
  if (statsEl) {
    if (selectedCount === 0) {
      const totalAll = getBaseFilteredEvents({ ignoreDistrict: true }).length;
      statsEl.textContent = `未限制區域（共 ${totalAll} 場活動）`;
    } else {
      const matchedEvents = getBaseFilteredEvents().length;
      statsEl.textContent = `已勾選 ${selectedCount} 區（共符合 ${matchedEvents} 場活動）`;
    }
  }
}

function findNearbyRecommendations(city, district, counts) {
  const neighborList = (DISTRICT_NEIGHBORS[city] && DISTRICT_NEIGHBORS[city][district]) || [];
  const recs = [];
  const used = new Set([district]);

  for (const nb of neighborList) {
    const c = counts.get(getPinKey(city, nb)) || 0;
    if (c > 0 && !used.has(nb)) {
      recs.push({ city, district: nb, count: c });
      used.add(nb);
    }
  }

  const cityDistricts = [...(DISTRICTS_BY_CITY[city] || []), UNKNOWN_DISTRICT];
  for (const d of cityDistricts) {
    if (used.has(d)) continue;
    const c = counts.get(getPinKey(city, d)) || 0;
    if (c > 0) {
      recs.push({ city, district: d, count: c });
      used.add(d);
    }
  }

  return recs.slice(0, 5);
}

// ===== Toast & Escaping =====
let toastTimer = null;
let pendingToastCallback = null;
function showToast(
  message,
  { actionLabel = '', actionUrl = '', onAction = null, duration = 2600 } = {}
) {
  const el = document.getElementById('toast');
  if (!el) return;
  pendingToastCallback = typeof onAction === 'function' ? onAction : null;

  if (actionLabel && onAction) {
    el.classList.add('has-action');
    el.innerHTML = `
      <span class="toast-msg">${esc(message)}</span>
      <button type="button" class="toast-action-link" data-action="toast-callback">${esc(actionLabel)}</button>
    `;
  } else if (actionLabel && actionUrl) {
    el.classList.add('has-action');
    el.innerHTML = `
      <span class="toast-msg">${esc(message)}</span>
      <a class="toast-action-link" href="${esc(actionUrl)}" target="_blank" rel="noopener noreferrer">${esc(actionLabel)}</a>
    `;
  } else {
    el.classList.remove('has-action');
    el.textContent = message;
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, actionLabel ? Math.max(duration, 5500) : duration);
}

function esc(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCityTheme(city = '') {
  if (city === '臺南市') return 'tainan';
  if (city === '高雄市') return 'kaohsiung';
  if (city === '嘉義市' || city === '嘉義縣') return 'chiayi';
  return 'all';
}

function getTotalItineraryCount() {
  const validEvents = state.itineraryIds.filter((id) =>
    state.events.some((e) => e.id === id)
  ).length;
  const foodIds = new Set(state.foods.map((f) => f.food_id));
  const validDinners = DAY_ORDER.reduce(
    (sum, day) => sum + (state.dinnerPlan[day] || []).filter((fid) => foodIds.has(fid)).length,
    0
  );
  const validTracked = state.trackedFestivalIds.filter((fid) =>
    state.annualFestivals.some((f) => f.festival_id === fid)
  ).length;
  return validEvents + validDinners + validTracked;
}

// ===== Rendering =====
function renderHeaderStats() {
  const nowMs = Date.now();
  const activeEvents = state.events.filter((e) => getEventLifecycle(e, nowMs).status !== 'expired');
  const totalWeekend = activeEvents.filter((e) => e.event_type === 'weekend_only').length;
  const totalFestival = activeEvents.filter((e) => e.event_type === 'seasonal_festival').length;
  const totalOngoing = activeEvents.filter((e) => e.event_type === 'ongoing').length;
  const metaEl = document.getElementById('header-meta');
  if (metaEl) {
    metaEl.textContent = `期間節慶 ${totalFestival} 場・本週限定 ${totalWeekend} 場・長期展 ${totalOngoing} 場・小吃 ${state.foods.length} 家`;
  }
  const clockEl = document.getElementById('reference-clock-badge');
  if (clockEl) {
    clockEl.textContent = `基準：${formatTaipeiReferenceTime(nowMs)}`;
  }

  const badge = document.getElementById('nav-itinerary-badge');
  if (badge) {
    const count = getTotalItineraryCount();
    badge.textContent = count > 0 ? String(count) : '';
    badge.hidden = count === 0;
  }
}

function renderCityPills() {
  const container = document.getElementById('city-pills');
  if (!container) return;

  const cities = ['全部', ...CITIES];
  container.innerHTML = cities
    .map((city) => {
      const active = state.selectedCity === city ? 'active' : '';
      const theme = getCityTheme(city);
      return `<button type="button" class="city-pill ${active}" data-city="${esc(city)}" data-city-theme="${theme}">${esc(city)}</button>`;
    })
    .join('');
}

function renderDistrictChips() {
  renderDistrictDropdown();
}

function renderTimeAndTypeFilters() {
  const timeContainer = document.getElementById('time-chips');
  if (timeContainer) {
    const days = ['全部時段', ...DAY_ORDER];
    timeContainer.innerHTML = days
      .map((d) => {
        const active = state.selectedDay === d ? 'active' : '';
        return `<button type="button" class="time-chip ${active}" data-day="${esc(d)}">${esc(d)}</button>`;
      })
      .join('');
  }

  const typeContainer = document.getElementById('type-chips');
  if (typeContainer) {
    typeContainer.innerHTML = EVENT_TYPE_FILTERS.map((f) => {
      const active = state.selectedTypeFilter === f.key ? 'active' : '';
      const festClass = f.key === 'seasonal_festival' ? 'is-festival-chip' : '';
      return `<button type="button" class="type-chip ${festClass} ${active}" data-type-filter="${esc(f.key)}">${esc(f.label)}</button>`;
    }).join('');
  }
}

function renderEmptyDistrictBanner() {
  const banner = document.getElementById('empty-district-banner');
  if (!banner) return;

  if (!state.emptyDistrictNotice) {
    banner.hidden = true;
    banner.innerHTML = '';
    return;
  }

  const { city, district, recommendations } = state.emptyDistrictNotice;
  const recHtml =
    recommendations.length > 0
      ? `
        <div class="rec-label">推薦同縣市有活動的鄰近區域：</div>
        <div class="rec-chips">
          ${recommendations
            .map(
              (r) => `
              <button
                type="button"
                class="rec-chip-btn"
                data-action="jump-district"
                data-city="${esc(r.city)}"
                data-district="${esc(r.district)}"
              >
                ${esc(r.district)} <span>(${r.count})</span>
              </button>`
            )
            .join('')}
        </div>
      `
      : `<div class="rec-label">目前條件下「${esc(city)}」暫無其他登錄活動，可嘗試切換「顯示含檔期中展覽」或「全部時段」。</div>`;

  banner.hidden = false;
  banner.innerHTML = `
    <div class="empty-banner-head">
      <strong>「${esc(city)}・${esc(district)}」本週末無登錄活動</strong>
      <button type="button" class="banner-close-btn" data-action="close-empty-banner" aria-label="關閉提示">✕</button>
    </div>
    ${recHtml}
  `;
}

function renderFoodDrawerHtml(ev) {
  const foods = getFoodsForEvent(ev);
  if (foods.length === 0) return '';

  const isExpanded = state.expandedFoodCards.has(ev.id);
  const targetDay = getTargetDinnerDay(ev);
  const filter = getFoodDrawerFilter(ev.id);

  // 預設完全收合以節省手機螢幕篇幅；點擊後才展開快篩列與完整小吃清單
  if (!isExpanded) {
    return `
      <div class="food-drawer collapsed">
        <button
          type="button"
          class="food-drawer-toggle"
          data-action="toggle-food-drawer"
          data-event-id="${esc(ev.id)}"
          aria-expanded="false"
        >
          <span class="food-drawer-title">
            🍜 周邊特色小吃 <span class="food-count">(共 ${foods.length} 間)</span>
          </span>
          <span class="drawer-chevron">展開查看 ▼</span>
        </button>
      </div>
    `;
  }

  const displayFoods = foods.filter((f) => {
    if (filter.dinnerOnly && !f.dinner_friendly) return false;
    if (filter.category !== '全部' && f.category !== filter.category) return false;
    return true;
  });

  const filterBarHtml = `
    <div class="food-filter-bar">
      <div class="food-cat-chips" role="group" aria-label="小吃類型篩選">
        ${FOOD_CATEGORIES.map((cat) => {
          const count =
            cat === '全部'
              ? foods.length
              : foods.filter((f) => f.category === cat).length;
          const active = filter.category === cat ? 'active' : '';
          const label = cat === '全部' ? `全部 (${count})` : `${cat}`;
          return `
            <button
              type="button"
              class="food-cat-chip ${active}"
              data-action="set-food-cat"
              data-event-id="${esc(ev.id)}"
              data-cat="${esc(cat)}"
            >${esc(label)}</button>
          `;
        }).join('')}
      </div>
      <label class="food-dinner-check">
        <input
          type="checkbox"
          data-action="toggle-food-dinner-only"
          data-event-id="${esc(ev.id)}"
          ${filter.dinnerOnly ? 'checked' : ''}
        />
        <span>僅看晚餐有開 (17:00後)</span>
      </label>
    </div>
  `;

  const itemsHtml =
    displayFoods.length > 0
      ? displayFoods
          .map((food) => {
            const foodMapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(food.map_query || `${food.city}${food.district}${food.name}`)}`;
            const isPlanned = (state.dinnerPlan[targetDay] || []).includes(food.food_id);

            return `
              <div class="food-item">
                <div class="food-item-head">
                  <div class="food-name-row">
                    <strong class="food-name">${esc(food.name)}</strong>
                    <span class="badge badge-food-cat">${esc(food.category)}</span>
                    ${food.dinner_friendly ? '<span class="badge badge-dinner-ok">晚餐可吃</span>' : '<span class="badge badge-daytime">午間限定</span>'}
                  </div>
                </div>
                <div class="food-dish">必點：${esc(food.signature_dish)}</div>
                <div class="food-meta">🕒 ${esc(food.open_hours)}</div>
                <div class="food-meta">🧭 ${esc(food.distance_note)}</div>
                <div class="food-mini-actions">
                  <a
                    class="mini-btn mini-btn-nav"
                    href="${esc(foodMapUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                  >📍 導航吃這家</a>
                  <button
                    type="button"
                    class="mini-btn mini-btn-plan ${isPlanned ? 'planned' : ''}"
                    data-action="toggle-dinner"
                    data-food-id="${esc(food.food_id)}"
                    data-day="${esc(targetDay)}"
                  >${isPlanned ? `✓ 已排入${esc(targetDay)}晚餐` : '＋ 排入晚餐'}</button>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="food-empty-filter">目前篩選條件下無符合的小吃，請切換分類或關閉晚餐限定。</div>`;

  return `
    <div class="food-drawer expanded">
      <button
        type="button"
        class="food-drawer-toggle"
        data-action="toggle-food-drawer"
        data-event-id="${esc(ev.id)}"
        aria-expanded="true"
      >
        <span class="food-drawer-title">
          🍜 周邊特色小吃 <span class="food-count">(共 ${foods.length} 間)</span>
        </span>
        <span class="drawer-chevron">收合 ▲</span>
      </button>
      ${filterBarHtml}
      <div class="food-drawer-list">${itemsHtml}</div>
      <button
        type="button"
        class="food-expand-footer-btn"
        data-action="toggle-food-drawer"
        data-event-id="${esc(ev.id)}"
      >收合周邊特色小吃 ▲</button>
    </div>
  `;
}

function createEventCardHtml(ev, { compactRemove = false, showFoodDrawer = true, scheduledDay = '' } = {}) {
  const isSaved = state.itineraryIds.includes(ev.id);
  const isOngoing = ev.event_type === 'ongoing';
  const isFestival = ev.event_type === 'seasonal_festival';
  const lifecycle = getEventLifecycle(ev, Date.now());
  const isExpired = lifecycle.status === 'expired';
  const isActiveNow = lifecycle.status === 'active';
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.map_query || ev.venue)}`;
  const urlCheck = validateSourceUrl(ev.source_url);
  const isValidDetail = urlCheck.status === 'valid_detail';
  const gcalDay = scheduledDay || state.itineraryDayMap[ev.id] || ev.day_tags[0] || '週六';
  const gcalUrl = compactRemove ? buildEventGoogleCalendarUrl(ev, gcalDay, getFoodsForEvent(ev)) : '';

  const sourceAreaHtml = isValidDetail
    ? `
      <div class="source-dual-group">
        <a
          class="action-btn btn-source is-direct"
          href="${esc(ev.source_url)}"
          target="_blank"
          rel="noopener noreferrer"
        >🔗 前往活動原頁</a>
        <a
          class="action-btn btn-backup-search"
          href="${esc(buildBackupSearchUrl(ev))}"
          target="_blank"
          rel="noopener noreferrer"
          title="若原頁面臨時 404 或需登入，改用 Google 備援搜尋"
        >🔍 備援搜尋</a>
      </div>
    `
    : `
      <a
        class="action-btn btn-source is-search"
        href="${esc(buildDirectSearchUrl(ev))}"
        target="_blank"
        rel="noopener noreferrer"
        title="透過 Google 精準直搜此活動詳情頁，避免 404 壞連結"
      >🔍 直搜活動詳情</a>
    `;

  const confidenceBadge =
    ev.district_confidence === 'unknown'
      ? '<span class="badge badge-warn">待確認區</span>'
      : ev.district_confidence === 'inferred'
        ? '<span class="badge badge-inferred" title="依地標自動推論行政區">地標推論</span>'
        : '';

  const venueCatBadge =
    ev.venue_category === 'library'
      ? '<span class="badge badge-library">📚 圖書館</span>'
      : ev.venue_category === 'arts_center'
        ? '<span class="badge badge-arts">🎭 藝文展演</span>'
        : '';

  const lifecycleBadge = isExpired
    ? '<span class="badge badge-expired">已結束</span>'
    : isActiveNow
      ? '<span class="badge badge-active-now">🟢 進行中</span>'
      : '';

  const typeBadge = isFestival
    ? ''
    : isOngoing
      ? '<span class="badge badge-ongoing">長期常設展</span>'
      : '<span class="badge badge-weekend">本週末限定</span>';

  const festivalBannerHtml = isFestival
    ? `<div class="festival-period-badge">🎪 期間節慶｜檔期：${esc(ev.festival_period || '期間限定年度盛事')}</div>`
    : '';

  const weekendHighlightHtml =
    isFestival && ev.weekend_highlight
      ? `<div class="festival-highlight-box">🔥 ${esc(ev.weekend_highlight)}</div>`
      : '';

  const dayTagsHtml = ev.day_tags
    .map((tag) => `<span class="day-tag">${esc(tag)}</span>`)
    .join('');
  const cityTheme = getCityTheme(ev.city);

  return `
    <article class="event-card ${isFestival ? 'is-festival' : isOngoing ? 'is-ongoing' : 'is-weekend'} ${isExpired ? 'is-expired' : ''}" data-city-theme="${cityTheme}">
      ${festivalBannerHtml}
      <div class="card-top-meta">
        <div class="card-location-row">
          <span class="badge badge-loc" data-city-theme="${cityTheme}">${esc(ev.city)}・${esc(ev.district)}</span>
          ${lifecycleBadge}
          ${typeBadge}
          ${venueCatBadge}
          ${confidenceBadge}
        </div>
        <div class="card-days-row">${dayTagsHtml}</div>
      </div>

      <h3 class="card-title">${esc(ev.title)}</h3>

      ${weekendHighlightHtml}

      <div class="card-info-line">
        <span class="info-icon" aria-hidden="true">📍</span>
        <span>${esc(ev.venue)}</span>
      </div>
      <div class="card-info-line">
        <span class="info-icon" aria-hidden="true">🕒</span>
        <span>${esc(ev.time_text)}</span>
      </div>

      <p class="card-summary">${esc(ev.summary)}</p>

      <div class="card-actions ${isValidDetail ? 'has-dual-source' : ''}">
        <a
          class="action-btn btn-nav"
          href="${esc(mapUrl)}"
          target="_blank"
          rel="noopener noreferrer"
        >🗺️ 活動導航</a>
        ${sourceAreaHtml}
        <button
          type="button"
          class="action-btn btn-save ${isSaved ? 'saved' : ''}"
          data-action="toggle-itinerary"
          data-id="${esc(ev.id)}"
          ${!compactRemove && isExpired ? 'disabled title="此活動已結束，無法排入新行程"' : ''}
        >${compactRemove ? '✕ 移除活動' : isExpired ? '已結束' : isSaved ? '✓ 已排入' : '★ 排入行程'}</button>
      </div>
      ${
        compactRemove && gcalUrl
          ? `
            <div class="itinerary-cal-row">
              <button
                type="button"
                class="action-btn btn-gcal-full"
                data-action="add-event-calendar"
                data-event-id="${esc(ev.id)}"
                data-day="${esc(gcalDay)}"
              >📅 加到手機行事曆（支援 Google / iOS）</button>
              ${
                !state.isIos
                  ? `<button type="button" class="action-btn btn-ics-mini" data-action="download-event-ics" data-event-id="${esc(ev.id)}" data-day="${esc(gcalDay)}" title="下載單筆 .ics 檔">⬇ .ics</button>`
                  : ''
              }
            </div>
          `
          : ''
      }

      ${showFoodDrawer ? renderFoodDrawerHtml(ev) : ''}
    </article>
  `;
}

function isEventMatchingFestival(ev, fest) {
  if (!ev || !fest) return false;
  if (ev.city !== fest.city) return false;
  const eTitle = normalizeText(ev.title);
  const fTitle = normalizeText(fest.title);
  const core = fTitle.split(/[－\-（(・]/)[0].trim();
  if (core.length >= 4 && eTitle.includes(core)) return true;
  if (eTitle.includes(fTitle) || fTitle.includes(eTitle)) return true;
  return false;
}

function renderMonthlyFestivalsBar() {
  const bar = document.getElementById('monthly-festivals-bar');
  if (!bar) return;

  if (state.annualFestivals.length === 0) {
    bar.hidden = true;
    return;
  }

  const currentMonth = new Date().getMonth() + 1;
  let monthly = state.annualFestivals.filter(
    (f) => Array.isArray(f.months) && f.months.includes(currentMonth)
  );

  // 若當月節慶超過 5 筆，優先排列使用者「已釘選常用行政區」所在的節慶
  if (monthly.length > 5) {
    monthly = [...monthly].sort((a, b) => {
      const aPin = state.pinnedKeys.indexOf(getPinKey(a.city, a.district));
      const bPin = state.pinnedKeys.indexOf(getPinKey(b.city, b.district));
      const aPinned = aPin >= 0;
      const bPinned = bPin >= 0;
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      if (aPinned && bPinned) return aPin - bPin;
      return 0;
    });
  }

  bar.hidden = false;
  bar.innerHTML = `
    <div class="monthly-fest-head">
      <span class="monthly-fest-title">🎪 ${currentMonth}月年度盛事提醒（點擊快搜）</span>
      <button type="button" class="annual-table-btn" data-action="open-annual-modal">
        📅 查看全年節慶總表
      </button>
    </div>
    <div class="festival-capsules">
      ${
        monthly.length > 0
          ? monthly
              .map((f) => {
                const theme = getCityTheme(f.city);
                const active = state.activeFestivalId === f.festival_id ? 'active' : '';
                const shortCity = f.city.replace(/市|縣/, '');
                return `
                  <button
                    type="button"
                    class="festival-capsule ${active}"
                    data-action="select-annual-festival"
                    data-festival-id="${esc(f.festival_id)}"
                    data-city-theme="${theme}"
                  >
                    <span class="capsule-loc">[${esc(shortCity)}・${esc(f.district)}]</span>
                    <span class="capsule-name">${esc(f.title)}</span>
                  </button>
                `;
              })
              .join('')
          : `<span class="monthly-fest-empty">本月無登錄大型節慶，可點右側查看全年總表</span>`
      }
    </div>
  `;
}

function createAnnualFestivalFallbackCardHtml(fest) {
  const cityTheme = getCityTheme(fest.city);
  const currentYear = new Date().getFullYear();
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${currentYear} ${fest.search_query}`)}`;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fest.map_query || `${fest.city}${fest.district}${fest.title}`)}`;
  const isTracked = state.trackedFestivalIds.includes(fest.festival_id);

  // 合成事件物件以複用完整的周邊特色小吃區塊（預設 3 間精選＋展開全部＋迷你快篩）
  const virtualEventForFood = {
    id: `fest-food-${fest.festival_id}`,
    city: fest.city,
    district: fest.district,
    day_tags: ['週六', '週日'],
    nearby_food_ids: [],
  };
  const foodDrawerHtml = renderFoodDrawerHtml(virtualEventForFood);

  return `
    <article class="event-card is-festival is-festival-spotlight" data-city-theme="${cityTheme}">
      <div class="festival-period-badge">🎪 年度盛事情報｜檔期：${esc(fest.period_label)}</div>
      <div class="card-top-meta">
        <div class="card-location-row">
          <span class="badge badge-loc" data-city-theme="${cityTheme}">${esc(fest.city)}・${esc(fest.district)}</span>
          <span class="badge badge-weekend">本月自動推薦</span>
        </div>
        <button type="button" class="banner-close-btn" data-action="clear-active-festival" title="關閉年度盛事篩選" aria-label="關閉年度盛事篩選">✕</button>
      </div>

      <h3 class="card-title">${esc(fest.title)}</h3>
      <p class="card-summary">${esc(fest.summary)}</p>

      <div class="card-actions festival-fallback-actions">
        <a
          class="action-btn btn-source is-direct"
          href="${esc(searchUrl)}"
          target="_blank"
          rel="noopener noreferrer"
        >🔍 查今年確切日期與場次</a>
        <a
          class="action-btn btn-nav"
          href="${esc(mapUrl)}"
          target="_blank"
          rel="noopener noreferrer"
        >📍 導航主會場</a>
        <button
          type="button"
          class="action-btn btn-save ${isTracked ? 'saved' : ''}"
          data-action="toggle-track-festival"
          data-festival-id="${esc(fest.festival_id)}"
        >${isTracked ? '★ 已追蹤' : '★ 標記追蹤'}</button>
      </div>

      ${foodDrawerHtml}
    </article>
  `;
}

function renderAnnualModal() {
  const modal = document.getElementById('annual-festivals-modal');
  if (!modal) return;
  modal.hidden = !state.annualModalOpen;
  if (!state.annualModalOpen) return;

  const tabsEl = document.getElementById('annual-modal-city-tabs');
  const listEl = document.getElementById('annual-modal-list');
  const currentMonth = new Date().getMonth() + 1;

  if (tabsEl) {
    const cities = ['全部', ...CITIES];
    tabsEl.innerHTML = cities
      .map((c) => {
        const active = state.annualModalCity === c ? 'active' : '';
        return `<button type="button" class="city-pill ${active}" data-action="set-annual-modal-city" data-city="${esc(c)}" data-city-theme="${getCityTheme(c)}">${esc(c)}</button>`;
      })
      .join('');
  }

  if (listEl) {
    const items = state.annualFestivals
      .filter((f) => state.annualModalCity === '全部' || f.city === state.annualModalCity)
      .sort((a, b) => (a.months[0] || 99) - (b.months[0] || 99));

    listEl.innerHTML = items
      .map((f) => {
        const theme = getCityTheme(f.city);
        const isCurrent = f.months.includes(currentMonth);
        return `
          <button
            type="button"
            class="annual-modal-item ${isCurrent ? 'is-current-month' : ''}"
            data-action="select-annual-festival"
            data-festival-id="${esc(f.festival_id)}"
            data-city-theme="${theme}"
          >
            <div class="annual-item-top">
              <span class="badge badge-loc" data-city-theme="${theme}">${esc(f.city)}・${esc(f.district)}</span>
              <span class="annual-month-tag">${esc(f.months.map((m) => `${m}月`).join(' / '))}</span>
              ${isCurrent ? '<span class="badge badge-weekend">本月推薦</span>' : ''}
            </div>
            <div class="annual-item-title">${esc(f.title)}</div>
            <div class="annual-item-period">${esc(f.period_label)}</div>
            <div class="annual-item-desc">${esc(f.summary)}</div>
          </button>
        `;
      })
      .join('');
  }
}

function selectAnnualFestival(festivalId) {
  const fest = state.annualFestivals.find((f) => f.festival_id === festivalId);
  if (!fest) return;

  // 若點擊已選中的同一膠囊，則取消鎖定
  if (state.activeFestivalId === festivalId && !state.annualModalOpen) {
    state.activeFestivalId = null;
    state.searchQuery = '';
    const searchInput = document.getElementById('search-input');
    const clearBtn = document.getElementById('clear-search-btn');
    if (searchInput) searchInput.value = '';
    if (clearBtn) clearBtn.hidden = true;
    renderAll();
    return;
  }

  state.annualModalOpen = false;
  state.activeTab = 'explore';
  state.activeFestivalId = fest.festival_id;
  state.selectedCity = fest.city;
  state.selectedDistrictKeys = [getPinKey(fest.city, fest.district)];
  state.dropdownOpen = false;
  state.emptyDistrictNotice = null;

  // 確保不隱藏期間節慶
  if (state.selectedTypeFilter === 'weekend_only') {
    state.selectedTypeFilter = 'default';
  }

  // 在搜尋框帶入節慶核心關鍵字
  const keyword = fest.title.split(/[（(]/)[0].trim();
  state.searchQuery = keyword;
  const searchInput = document.getElementById('search-input');
  const clearBtn = document.getElementById('clear-search-btn');
  if (searchInput) searchInput.value = keyword;
  if (clearBtn) clearBtn.hidden = false;

  renderAll();
  renderAnnualModal();
  showToast(`🎪 已切換至：${fest.city}・${fest.district}「${fest.title}」`);
}

function toggleTrackFestival(festivalId) {
  const fest = state.annualFestivals.find((f) => f.festival_id === festivalId);
  const idx = state.trackedFestivalIds.indexOf(festivalId);
  if (idx >= 0) {
    state.trackedFestivalIds.splice(idx, 1);
    showToast(`已取消追蹤「${fest ? fest.title : '年度盛事'}」`);
  } else {
    state.trackedFestivalIds.push(festivalId);
    showToast(`★ 已將「${fest ? fest.title : '年度盛事'}」加入追蹤清單`);
  }
  saveStorageJson(STORAGE_KEYS.TRACKED_FESTIVALS, state.trackedFestivalIds);
  renderHeaderStats();
  renderEventList();
  if (state.activeTab === 'itinerary') {
    renderItineraryTab();
  }
}

function renderEventList() {
  const listEl = document.getElementById('event-list');
  const countEl = document.getElementById('result-count');
  if (!listEl) return;

  let filtered = getBaseFilteredEvents();
  const activeFest = state.activeFestivalId
    ? state.annualFestivals.find((f) => f.festival_id === state.activeFestivalId)
    : null;

  let spotlightEventId = null;
  let fallbackFestivalCardHtml = '';

  if (activeFest) {
    // 尋找本週 weekend-events.json 是否已有該節慶的當週場次
    const matchedFromAll = state.events.find((ev) => isEventMatchingFestival(ev, activeFest));
    if (matchedFromAll) {
      spotlightEventId = matchedFromAll.id;
      // 確保它出現在最上方並以金色外框高亮
      filtered = [matchedFromAll, ...filtered.filter((e) => e.id !== matchedFromAll.id)];
    } else {
      // 防空白保底：渲染年度盛事專屬情報卡＋連動該區周邊小吃
      fallbackFestivalCardHtml = createAnnualFestivalFallbackCardHtml(activeFest);
    }
  }

  // 三態優先排序：active（進行中）置頂 -> upcoming（期間節慶 -> 本週限定 -> 長期展）-> expired（已結束放最後）
  const nowMs = Date.now();
  const statusRank = { active: 0, upcoming: 1, expired: 2 };
  const typeRank = { seasonal_festival: 0, weekend_only: 1, ongoing: 2 };
  filtered.sort((a, b) => {
    const sa = statusRank[getEventLifecycle(a, nowMs).status] ?? 1;
    const sb = statusRank[getEventLifecycle(b, nowMs).status] ?? 1;
    if (sa !== sb) return sa - sb;
    return (typeRank[a.event_type] ?? 9) - (typeRank[b.event_type] ?? 9);
  });

  const expiredCount = state.events.filter((e) => getEventLifecycle(e, nowMs).status === 'expired').length;

  const expiredToggle = document.getElementById('show-expired-toggle');
  if (expiredToggle) expiredToggle.checked = state.showExpired;

  if (countEl) {
    let districtLabel = state.selectedCity;
    if (state.selectedDistrictKeys.length === 1) {
      const [c, d] = state.selectedDistrictKeys[0].split('::');
      districtLabel = `${c}・${d}`;
    } else if (state.selectedDistrictKeys.length > 1) {
      districtLabel = `已選 ${state.selectedDistrictKeys.length} 區`;
    }
    const totalShown = filtered.length + (fallbackFestivalCardHtml ? 1 : 0);
    const expiredHint =
      expiredCount > 0 && !state.showExpired
        ? `｜已自動排除 ${expiredCount} 筆已過期`
        : '';
    countEl.textContent = `找到 ${totalShown} 筆活動（${districtLabel}／${state.selectedDay}）${expiredHint}`;
  }

  if (filtered.length === 0 && !fallbackFestivalCardHtml) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🌙</div>
        <p class="empty-title">目前條件下沒有符合的週末活動</p>
        <p class="empty-desc">可以清除關鍵字、切換其他行政區，或點擊「含長期展覽」。</p>
        <button type="button" class="secondary-btn" data-action="reset-filters">重設篩選條件</button>
      </div>
    `;
    return;
  }

  const cardsHtml = filtered
    .map((ev) => {
      const html = createEventCardHtml(ev);
      if (spotlightEventId && ev.id === spotlightEventId) {
        return html.replace('class="event-card ', 'class="event-card is-festival-spotlight ');
      }
      return html;
    })
    .join('');

  listEl.innerHTML = fallbackFestivalCardHtml + cardsHtml;
}

function renderItineraryTab() {
  const container = document.getElementById('itinerary-content');
  if (!container) return;

  const savedEvents = state.events.filter((ev) => state.itineraryIds.includes(ev.id));
  const trackedFests = state.annualFestivals.filter((f) =>
    state.trackedFestivalIds.includes(f.festival_id)
  );
  const foodById = new Map(state.foods.map((f) => [f.food_id, f]));

  const hasAnyDinner = DAY_ORDER.some((day) =>
    (state.dinnerPlan[day] || []).some((fid) => foodById.has(fid))
  );

  if (savedEvents.length === 0 && !hasAnyDinner && trackedFests.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⭐</div>
        <p class="empty-title">尚未排入任何週末活動或晚餐</p>
        <p class="empty-desc">在「探索活動」點擊「★ 排入行程」或展開周邊小吃點擊「＋ 排入晚餐」，這裡會自動依時段串接整理，並可一鍵複製貼到 LINE。</p>
        <button type="button" class="primary-btn" data-action="go-explore">去探索本週末活動與美食</button>
      </div>
    `;
    return;
  }

  const totalDinnerCount = DAY_ORDER.reduce(
    (sum, day) => sum + (state.dinnerPlan[day] || []).filter((fid) => foodById.has(fid)).length,
    0
  );

  const groupsHtml = DAY_ORDER.map((day) => {
    const dayEvents = savedEvents.filter((ev) => {
      const picked = state.itineraryDayMap[ev.id];
      return picked ? picked === day : ev.day_tags.includes(day);
    });
    const dayFoods = (state.dinnerPlan[day] || [])
      .map((fid) => foodById.get(fid))
      .filter(Boolean);

    if (dayEvents.length === 0 && dayFoods.length === 0) return '';

    const eventsHtml =
      dayEvents.length > 0
        ? `<div class="card-grid">${dayEvents
            .map((ev) =>
              createEventCardHtml(ev, {
                compactRemove: true,
                showFoodDrawer: false,
                scheduledDay: day,
              })
            )
            .join('')}</div>`
        : '';

    const dinnerHtml =
      dayFoods.length > 0
        ? `
          <div class="itinerary-dinner-block">
            <div class="itinerary-dinner-title">🍜 ${esc(day)}晚餐／周邊小吃 (${dayFoods.length})</div>
            <div class="itinerary-dinner-list">
              ${dayFoods
                .map((food) => {
                  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(food.map_query || `${food.city}${food.district}${food.name}`)}`;
                  const dinnerGcalUrl = buildDinnerGoogleCalendarUrl(food, day);
                  const foodTheme = getCityTheme(food.city);
                  return `
                    <div class="itinerary-dinner-card" data-city-theme="${foodTheme}">
                      <div class="food-name-row">
                        <strong class="food-name">${esc(food.name)}</strong>
                        <span class="badge badge-loc" data-city-theme="${foodTheme}">${esc(food.city)}・${esc(food.district)}</span>
                        <span class="badge badge-food-cat">${esc(food.category)}</span>
                        ${food.dinner_friendly ? '<span class="badge badge-dinner-ok">晚餐可吃</span>' : ''}
                      </div>
                      <div class="food-dish">必點：${esc(food.signature_dish)}</div>
                      <div class="food-meta">🕒 ${esc(food.open_hours)}｜🧭 ${esc(food.distance_note)}</div>
                      <div class="food-mini-actions three-cols">
                        <a class="mini-btn mini-btn-nav" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer">📍 導航</a>
                        <button
                          type="button"
                          class="mini-btn mini-btn-gcal"
                          data-action="add-dinner-calendar"
                          data-food-id="${esc(food.food_id)}"
                          data-day="${esc(day)}"
                        >📅 加到手機行事曆</button>
                        <button
                          type="button"
                          class="mini-btn mini-btn-remove"
                          data-action="toggle-dinner"
                          data-food-id="${esc(food.food_id)}"
                          data-day="${esc(day)}"
                        >✕ 移除</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
        : '';

    return `
      <section class="itinerary-group">
        <h3 class="group-heading">
          <span class="group-dot"></span>
          ${esc(day)}
          <span class="group-count">(${dayEvents.length} 活動・${dayFoods.length} 晚餐)</span>
        </h3>
        ${eventsHtml}
        ${dinnerHtml}
      </section>
    `;
  }).join('');

  const trackedHtml =
    trackedFests.length > 0
      ? `
        <section class="itinerary-group">
          <h3 class="group-heading">
            <span class="group-dot"></span>
            🎪 已追蹤年度盛事
            <span class="group-count">(${trackedFests.length})</span>
          </h3>
          <div class="card-grid">
            ${trackedFests
              .map((fest) => {
                const theme = getCityTheme(fest.city);
                const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(`${new Date().getFullYear()} ${fest.search_query}`)}`;
                const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fest.map_query)}`;
                return `
                  <article class="event-card is-festival" data-city-theme="${theme}">
                    <div class="festival-period-badge">🎪 檔期：${esc(fest.period_label)}</div>
                    <div class="card-top-meta">
                      <span class="badge badge-loc" data-city-theme="${theme}">${esc(fest.city)}・${esc(fest.district)}</span>
                    </div>
                    <h3 class="card-title">${esc(fest.title)}</h3>
                    <p class="card-summary">${esc(fest.summary)}</p>
                    <div class="card-actions festival-fallback-actions">
                      <a class="action-btn btn-source is-direct" href="${esc(searchUrl)}" target="_blank" rel="noopener noreferrer">🔍 查今年場次</a>
                      <a class="action-btn btn-nav" href="${esc(mapUrl)}" target="_blank" rel="noopener noreferrer">📍 導航會場</a>
                      <button type="button" class="action-btn btn-save saved" data-action="toggle-track-festival" data-festival-id="${esc(fest.festival_id)}">✕ 取消追蹤</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </section>
      `
      : '';

  const expiredInItineraryCount = savedEvents.filter(
    (ev) => getEventLifecycle(ev, Date.now()).status === 'expired'
  ).length;

  container.innerHTML = `
    <div class="itinerary-toolbar">
      <div class="itinerary-summary">
        已排入 <strong>${savedEvents.length}</strong> 場活動・<strong class="orange-num">${totalDinnerCount}</strong> 家晚餐${trackedFests.length > 0 ? `・<strong>${trackedFests.length}</strong> 追蹤盛事` : ''}
      </div>
      <div class="itinerary-toolbar-btns">
        <button type="button" class="primary-btn full-width" data-action="export-itinerary-ics">📅 整套週末行程匯入行事曆（iOS / Google 通用 .ics）</button>
        ${
          expiredInItineraryCount > 0
            ? `<button type="button" class="warn-btn" data-action="clear-expired-itinerary">🧹 一鍵清除已過期項目 (${expiredInItineraryCount})</button>`
            : ''
        }
        <button type="button" class="secondary-btn" data-action="copy-line-itinerary">📋 複製 LINE 行程表</button>
        <button type="button" class="ghost-danger-btn" data-action="clear-itinerary">清空</button>
      </div>
    </div>
    ${groupsHtml}
    ${trackedHtml}
  `;
}

function renderImportPreviews() {
  // 1. 活動預覽
  const evPreviewEl = document.getElementById('import-preview');
  const evMergeBtn = document.getElementById('btn-import-merge');
  const evOverwriteBtn = document.getElementById('btn-import-overwrite');
  const parsedEv = state.parsedEventPreview;

  if (evPreviewEl) {
    if (!parsedEv || parsedEv.events.length === 0) {
      evPreviewEl.hidden = !parsedEv;
      evPreviewEl.innerHTML =
        parsedEv && parsedEv.warnings.length > 0
          ? `<div class="import-warning">${parsedEv.warnings.map(esc).join('<br>')}</div>`
          : '';
      if (evMergeBtn) evMergeBtn.disabled = true;
      if (evOverwriteBtn) evOverwriteBtn.disabled = true;
    } else {
      if (evMergeBtn) evMergeBtn.disabled = false;
      if (evOverwriteBtn) evOverwriteBtn.disabled = false;
      const nowMs = Date.now();
      const validCount = parsedEv.events.filter(
        (ev) => getEventLifecycle(ev, nowMs).status !== 'expired'
      ).length;
      const expiredCount = parsedEv.events.length - validCount;
      const modeLabel = parsedEv.mode === 'json' ? 'JSON 陣列模式' : '純文字智慧轉檔模式';
      const warningsHtml = parsedEv.warnings.length
        ? `<div class="import-warning">${parsedEv.warnings.map(esc).join('<br>')}</div>`
        : '';
      const expiredGuardHtml =
        expiredCount > 0
          ? `
            <div class="import-expired-guard">
              <span>⚠️ 偵測到 <strong>${expiredCount}</strong> 筆已過期活動（預設匯入時自動剔除）</span>
              <label class="keep-expired-check">
                <input id="import-keep-expired-cb" type="checkbox" ${state.importKeepExpired ? 'checked' : ''} />
                <span>強制保留已過期活動</span>
              </label>
            </div>
          `
          : '';
      evPreviewEl.hidden = false;
      evPreviewEl.innerHTML = `
        <div class="preview-header">
          已解析 <strong>${parsedEv.events.length}</strong> 筆（${modeLabel}）：
          <span class="preview-valid-count">有效／進行中 ${validCount} 筆</span>｜
          <span class="preview-expired-count">已過期 ${expiredCount} 筆</span>
        </div>
        ${expiredGuardHtml}
        ${warningsHtml}
        <div class="preview-list">
          ${parsedEv.events
            .map((ev) => {
              const lc = getEventLifecycle(ev, nowMs);
              const isExp = lc.status === 'expired';
              return `
              <div class="preview-item ${isExp ? 'is-expired' : ''}">
                <div class="preview-item-top">
                  <span class="badge badge-loc" data-city-theme="${getCityTheme(ev.city)}">${esc(ev.city)}・${esc(ev.district)}</span>
                  ${
                    isExp
                      ? '<span class="badge badge-expired">已結束（預設剔除）</span>'
                      : lc.status === 'active'
                        ? '<span class="badge badge-active-now">🟢 進行中</span>'
                        : '<span class="badge badge-weekend">即將開始</span>'
                  }
                  ${
                    ev.district_confidence === 'unknown'
                      ? '<span class="badge badge-warn">待確認區</span>'
                      : ev.district_confidence === 'inferred'
                        ? '<span class="badge badge-inferred">地標推論</span>'
                        : ''
                  }
                </div>
                <div class="preview-title">${esc(ev.title)}</div>
                <div class="preview-sub">${esc(ev.day_tags.join('、'))}｜${esc(ev.time_text)}｜${esc(ev.venue)}</div>
                ${
                  ev.url_status === 'invalid_or_list'
                    ? `<div class="preview-url-warn">${
                        ev.url_reason === 'list_page'
                          ? '⚠️ 此網址為總列表／分類頁非單一活動，匯入後將自動轉為「直搜活動詳情」模式'
                          : ev.url_reason === 'homepage'
                            ? '⚠️ 此網址為首頁非內頁，建議替換為單篇網址或留空（自動轉為「直搜活動詳情」）'
                            : 'ℹ️ 未填寫網址：已自動啟用「直搜活動詳情」精準搜尋按鈕（無 404 風險）'
                      }</div>`
                    : `<div class="preview-url-ok">✓ 已核對為單篇活動內頁（將顯示「前往活動原頁」＋「備援搜尋」）</div>`
                }
              </div>
            `;
            })
            .join('')}
        </div>
      `;
    }
  }

  // 2. 小吃預覽
  const foodPreviewEl = document.getElementById('food-import-preview');
  const foodMergeBtn = document.getElementById('btn-food-import-merge');
  const foodOverwriteBtn = document.getElementById('btn-food-import-overwrite');
  const parsedFood = state.parsedFoodPreview;

  if (foodPreviewEl) {
    if (!parsedFood || parsedFood.foods.length === 0) {
      foodPreviewEl.hidden = !parsedFood;
      foodPreviewEl.innerHTML =
        parsedFood && parsedFood.warnings.length > 0
          ? `<div class="import-warning">${parsedFood.warnings.map(esc).join('<br>')}</div>`
          : '';
      if (foodMergeBtn) foodMergeBtn.disabled = true;
      if (foodOverwriteBtn) foodOverwriteBtn.disabled = true;
    } else {
      if (foodMergeBtn) foodMergeBtn.disabled = false;
      if (foodOverwriteBtn) foodOverwriteBtn.disabled = false;
      const warningsHtml = parsedFood.warnings.length
        ? `<div class="import-warning">${parsedFood.warnings.map(esc).join('<br>')}</div>`
        : '';
      foodPreviewEl.hidden = false;
      foodPreviewEl.innerHTML = `
        <div class="preview-header">已解析 <strong class="orange-num">${parsedFood.foods.length}</strong> 家行政區小吃</div>
        ${warningsHtml}
        <div class="preview-list">
          ${parsedFood.foods
            .map(
              (f) => `
              <div class="preview-item">
                <div class="preview-item-top">
                  <span class="badge badge-loc" data-city-theme="${getCityTheme(f.city)}">${esc(f.city)}・${esc(f.district)}</span>
                  <span class="badge badge-food-cat">${esc(f.category)}</span>
                  ${f.dinner_friendly ? '<span class="badge badge-dinner-ok">晚餐可吃</span>' : ''}
                </div>
                <div class="preview-title">${esc(f.name)}</div>
                <div class="preview-sub">必點：${esc(f.signature_dish)}｜${esc(f.open_hours)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      `;
    }
  }
}

function renderImportSubtabs() {
  document.querySelectorAll('.import-subtab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.importTab === state.importModeTab);
  });
  document.querySelectorAll('.import-subpanel').forEach((panel) => {
    panel.hidden = panel.dataset.importPanel !== state.importModeTab;
  });
  if (state.importModeTab === 'reminder') {
    renderReminderPanel();
  }
}

function getReminderDeepLinkConfig() {
  const key = state.reminderTargetKey || '';
  if (!key) {
    return {
      label: '全部區域',
      url: buildDeepLinkUrl(window.location.origin + window.location.pathname, {}),
    };
  }
  const [city, district] = key.split('::');
  const label = district ? `${city}・${district}` : city || '全部區域';
  const url = buildDeepLinkUrl(window.location.origin + window.location.pathname, {
    city,
    district,
  });
  return { label, url };
}

function renderReminderBanner() {
  const banner = document.getElementById('reminder-banner');
  if (!banner) return;

  const next = getNextReminder(state.holidays, state.reminderOverride, new Date(), '17:00');
  banner.hidden = false;

  const mainText = next.skipped
    ? `本週提醒已停發（基準週五 ${next.base_friday}）`
    : `下次提醒：${next.effective_date}（${next.weekday_label}）${next.effective_time}`;

  const shiftBadge =
    next.is_shifted && next.shift_reason
      ? `<span class="reminder-shift-badge">${esc(next.shift_reason)}</span>`
      : '';

  banner.innerHTML = `
    <div class="reminder-banner-content">
      <div class="reminder-banner-main">
        <span class="reminder-icon" aria-hidden="true">⏰</span>
        <span>${esc(mainText)}</span>
      </div>
      ${shiftBadge}
    </div>
    <button type="button" class="reminder-banner-btn" data-action="open-reminder-settings">
      設定 / .ics
    </button>
  `;
}

function renderReminderPanel() {
  const detailEl = document.getElementById('reminder-detail-card');
  const overrideSelect = document.getElementById('reminder-override-select');
  const targetSelect = document.getElementById('reminder-target-select');
  const previewCode = document.getElementById('reminder-deeplink-preview');
  const weekBtn = document.getElementById('btn-download-week-ics');
  const notifStatus = document.getElementById('notif-status-text');

  const next = getNextReminder(state.holidays, state.reminderOverride, new Date(), '17:00');

  if (detailEl) {
    detailEl.innerHTML = `
      <div class="reminder-detail-date">
        ${
          next.skipped
            ? `⏸️ 本週停發（原基準週五 ${esc(next.base_friday)}）`
            : `📅 ${esc(next.effective_date)}（${esc(next.weekday_label)}）${esc(next.effective_time)}`
        }
      </div>
      <div class="reminder-detail-meta">原定每週五 17:00（基準週五：${esc(next.base_friday)}）</div>
      ${
        next.is_shifted && next.shift_reason
          ? `<div class="reminder-shift-badge inline">${esc(next.shift_reason)}</div>`
          : `<div class="reminder-normal-badge">✓ 照常於週五 17:00 提醒（無假日衝突）</div>`
      }
    `;
  }

  if (overrideSelect) {
    const currentMode =
      state.reminderOverride && state.reminderOverride.base_friday === next.base_friday
        ? state.reminderOverride.mode
        : 'auto';
    overrideSelect.value = currentMode;
  }

  if (targetSelect) {
    const options = [{ value: '', label: '全部區域（不限定行政區）' }];
    const seen = new Set();
    for (const pk of state.pinnedKeys) {
      if (seen.has(pk)) continue;
      seen.add(pk);
      const [c, d] = pk.split('::');
      options.push({ value: pk, label: `📌 ${c}・${d}（常用釘選區）` });
    }
    for (const c of CITIES) {
      const k = `${c}::`;
      if (!seen.has(k)) {
        seen.add(k);
        options.push({ value: k, label: `${c}（全區）` });
      }
    }
    targetSelect.innerHTML = options
      .map(
        (opt) =>
          `<option value="${esc(opt.value)}" ${opt.value === state.reminderTargetKey ? 'selected' : ''}>${esc(opt.label)}</option>`
      )
      .join('');
  }

  const deepLinkCfg = getReminderDeepLinkConfig();
  if (previewCode) {
    previewCode.textContent = deepLinkCfg.url;
  }
  if (weekBtn) {
    weekBtn.disabled = Boolean(next.skipped);
  }

  const autoGcalToggle = document.getElementById('gcal-auto-open-toggle');
  if (autoGcalToggle) {
    autoGcalToggle.checked = state.autoOpenGcal;
  }

  if (notifStatus) {
    if (!('Notification' in window)) {
      notifStatus.textContent = state.isIos && !state.isStandalone
        ? 'iPhone 請先「加入主畫面」以 APP 開啟，或直接點上方 .ics 加入 Apple 行事曆'
        : '此瀏覽器不支援 Notification API，建議使用 .ics 行事曆提醒';
    } else if (Notification.permission === 'granted') {
      notifStatus.textContent = '狀態：已授權（可即時測試）';
    } else if (Notification.permission === 'denied') {
      notifStatus.textContent = '狀態：已封鎖（請至瀏覽器網站設定開啟）';
    } else {
      notifStatus.textContent = '狀態：尚未授權（點擊按鈕將請求權限）';
    }
  }
}

function downloadTextFile(content, filename, mimeType) {
  // iOS Safari 針對 .ics 直接以 data URI 開啟可喚起「加入 Apple 行事曆」原生畫面
  if (state.isIos && filename.endsWith('.ics')) {
    const dataUrl = `data:text/calendar;charset=utf-8,${encodeURIComponent(content)}`;
    window.location.href = dataUrl;
    return;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function triggerTestNotification() {
  if (!('Notification' in window)) {
    showToast('目前瀏覽器不支援系統通知，請使用 .ics 行事曆提醒');
    return;
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  renderReminderPanel();

  if (permission !== 'granted') {
    showToast('通知權限未開啟，建議下載 .ics 匯入行事曆確保準時提醒');
    return;
  }

  const next = getNextReminder(state.holidays, state.reminderOverride, new Date(), '17:00');
  const bodyText = next.skipped
    ? '測試成功！本週已設為停發提醒。'
    : `測試成功！下次提醒：${next.effective_date}（${next.weekday_label}）${next.effective_time}`;

  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg && reg.showNotification) {
      await reg.showNotification('南高嘉週末活動美食搜', {
        body: bodyText,
        icon: './icons/icon-192.png',
      });
    } else {
      new Notification('南高嘉週末活動美食搜', {
        body: bodyText,
        icon: './icons/icon-192.png',
      });
    }
    showToast('已發送前台測試通知！');
  } catch {
    showToast('通知發送受限，建議改用 .ics 行事曆提醒');
  }
}

function renderTabs() {
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.hidden = panel.dataset.panel !== state.activeTab;
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const isActive = btn.dataset.tab === state.activeTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-current', isActive ? 'page' : 'false');
  });

  if (state.activeTab === 'itinerary') {
    renderItineraryTab();
  }
  if (state.activeTab === 'import') {
    renderImportSubtabs();
  }
}

function renderAll() {
  renderHeaderStats();
  renderPwaInstallUI();
  renderReminderBanner();
  renderCityPills();
  renderDistrictChips();
  renderTimeAndTypeFilters();
  renderEmptyDistrictBanner();
  renderMonthlyFestivalsBar();
  renderEventList();
  renderTabs();
}

// ===== PWA 安裝引導、Standalone 模式、iOS Safari 與 LINE 內建瀏覽器偵測 =====
function detectPwaEnvironment() {
  const ua = navigator.userAgent || '';
  const standaloneMedia = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  state.isStandalone = Boolean(standaloneMedia || window.navigator.standalone === true);
  state.isLineBrowser = /Line\//i.test(ua);
  state.isIos =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  state.isIosSafari =
    state.isIos && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|Line\/|FBAN|FBAV|Instagram/i.test(ua);
}

function renderPwaInstallUI() {
  const modeBadge = document.getElementById('pwa-mode-badge');
  const banner = document.getElementById('install-banner');

  if (modeBadge) {
    modeBadge.hidden = !state.isStandalone;
  }

  if (!banner) return;

  // 已在獨立 APP 模式開啟或使用者已手動關閉橫幅 -> 隱藏
  if (state.isStandalone || state.installBannerDismissed) {
    banner.hidden = true;
    banner.innerHTML = '';
    return;
  }

  // 1. 偵測到 LINE 內建瀏覽器：區分 iOS 與 Android 引導
  if (state.isLineBrowser) {
    banner.hidden = false;
    banner.className = 'install-banner is-line-warning';
    if (state.isIos) {
      banner.innerHTML = `
        <div class="install-banner-top">
          <div class="install-banner-title">⚠️ 偵測到您正在使用 iPhone LINE 內建瀏覽器</div>
          <button type="button" class="banner-close-btn" data-action="dismiss-install-banner" aria-label="關閉提示">✕</button>
        </div>
        <p class="install-banner-desc">
          請點右下角「<strong>分享／瀏覽器</strong>」圖示選擇「<strong>以 Safari 開啟</strong>」，再按底部「分享 ⬆️」→「加入主畫面」即可安裝成 iPhone APP。
        </p>
        <div class="line-steps-row" aria-hidden="true">
          <span class="line-step-pill">1. 以 Safari 開啟</span>
          <span class="line-step-arrow">→</span>
          <span class="line-step-pill">2. 點底部 ⬆️ 分享</span>
          <span class="line-step-arrow">→</span>
          <span class="line-step-pill">3. 加入主畫面 ＋</span>
        </div>
      `;
    } else {
      banner.innerHTML = `
        <div class="install-banner-top">
          <div class="install-banner-title">⚠️ 偵測到您正在使用 LINE 內建瀏覽器</div>
          <button type="button" class="banner-close-btn" data-action="dismiss-install-banner" aria-label="關閉提示">✕</button>
        </div>
        <p class="install-banner-desc">
          LINE 瀏覽器會阻擋安裝桌面圖示。請點右上角「<strong>⋮</strong>」選擇「<strong>以預設瀏覽器（Chrome）開啟</strong>」即可一鍵安裝到手機桌面。
        </p>
        <div class="line-steps-row" aria-hidden="true">
          <span class="line-step-pill">1. 點右上角 ⋮</span>
          <span class="line-step-arrow">→</span>
          <span class="line-step-pill">2. 以預設瀏覽器開啟</span>
          <span class="line-step-arrow">→</span>
          <span class="line-step-pill">3. 📲 一鍵安裝</span>
        </div>
      `;
    }
    return;
  }

  // 2. Android / Chrome 觸發 beforeinstallprompt：顯示醒目一鍵安裝按鈕
  if (state.deferredInstallPrompt) {
    banner.hidden = false;
    banner.className = 'install-banner is-installable';
    banner.innerHTML = `
      <button type="button" class="install-cta-btn" data-action="trigger-pwa-install">
        📲 安裝成手機 APP（免開瀏覽器・支援離線）
      </button>
      <button type="button" class="banner-close-btn" data-action="dismiss-install-banner" aria-label="關閉安裝提示">✕</button>
    `;
    return;
  }

  // 3. iPhone / iPad（Safari 或 iOS Chrome）：顯示原生「加入主畫面」圖文引導
  if (state.isIos) {
    banner.hidden = false;
    banner.className = 'install-banner is-ios-guide';
    banner.innerHTML = `
      <div class="install-banner-top">
        <div class="install-banner-title">📲 iPhone 安裝成 APP（全螢幕・支援離線）</div>
        <button type="button" class="banner-close-btn" data-action="dismiss-install-banner" aria-label="關閉安裝提示">✕</button>
      </div>
      <p class="install-banner-desc">
        請點瀏覽器下方「<strong>分享 ⬆️</strong>」按鈕，往下滑選擇「<strong>加入主畫面</strong>」即可全螢幕離線使用。
      </p>
      <div class="line-steps-row" aria-hidden="true">
        <span class="line-step-pill ios-pill">1. 點下方「分享 ⬆️」</span>
        <span class="line-step-arrow">→</span>
        <span class="line-step-pill ios-pill">2. 下滑選「加入主畫面」</span>
        <span class="line-step-arrow">→</span>
        <span class="line-step-pill ios-pill">3. 點右上角「新增」</span>
      </div>
    `;
    return;
  }

  banner.hidden = true;
  banner.innerHTML = '';
}

function bindPwaInstallEvents() {
  detectPwaEnvironment();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    renderPwaInstallUI();
  });

  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    state.isStandalone = true;
    renderPwaInstallUI();
    showToast('🎉 已成功安裝「南高嘉週末搜」至手機桌面！');
  });

  const mediaQuery = window.matchMedia && window.matchMedia('(display-mode: standalone)');
  if (mediaQuery && mediaQuery.addEventListener) {
    mediaQuery.addEventListener('change', (e) => {
      state.isStandalone = e.matches;
      renderPwaInstallUI();
    });
  }
}

// ===== Actions =====
function togglePin(city, district) {
  const key = getPinKey(city, district);
  const idx = state.pinnedKeys.indexOf(key);
  if (idx >= 0) {
    state.pinnedKeys.splice(idx, 1);
    showToast(`已取消釘選「${district}」`);
  } else {
    state.pinnedKeys.unshift(key);
    showToast(`已釘選「${city}・${district}」至最前`);
  }
  saveStorageJson(STORAGE_KEYS.PINNED, state.pinnedKeys);
  renderDistrictChips();
}

function openDayPickerForEvent(ev) {
  state.pendingDayPickerEventId = ev.id;
  const modal = document.getElementById('day-picker-modal');
  const nameEl = document.getElementById('day-picker-event-name');
  const optionsEl = document.getElementById('day-picker-options');
  if (!modal || !optionsEl) {
    commitEventToItinerary(ev.id, ev.day_tags[0] || '週六');
    return;
  }

  if (nameEl) {
    nameEl.textContent = `[${ev.city}・${ev.district}] ${ev.title}（${ev.time_text}）`;
  }

  optionsEl.innerHTML = ev.day_tags
    .map((day) => {
      const md = getShortDateLabel(day, new Date(), ev.weekend_range || '');
      return `
        <button
          type="button"
          class="primary-btn full-width"
          data-action="confirm-pick-day"
          data-event-id="${esc(ev.id)}"
          data-day="${esc(day)}"
        >📅 排入${esc(day)}（${esc(md)}）並同步 Google 日曆</button>
      `;
    })
    .join('');

  modal.hidden = false;
}

function closeDayPicker() {
  state.pendingDayPickerEventId = null;
  const modal = document.getElementById('day-picker-modal');
  if (modal) modal.hidden = true;
}

function triggerCalendarAddForEvent(ev, chosenDay) {
  const nearbyFoods = getFoodsForEvent(ev);
  if (state.isIos) {
    const ics = buildSingleEventIcs(ev, chosenDay, nearbyFoods, new Date());
    deliverIcsToDevice(ics, `nkg-event-${ev.id}.ics`, {
      isIos: true,
      isStandalone: state.isStandalone,
    });
    return;
  }
  const gcalUrl = buildEventGoogleCalendarUrl(ev, chosenDay, nearbyFoods);
  window.open(gcalUrl, '_blank', 'noopener,noreferrer');
}

function triggerCalendarAddForDinner(food, day) {
  if (state.isIos) {
    const ics = buildSingleDinnerIcs(food, day, new Date());
    deliverIcsToDevice(ics, `nkg-dinner-${food.food_id}.ics`, {
      isIos: true,
      isStandalone: state.isStandalone,
    });
    return;
  }
  const gcalUrl = buildDinnerGoogleCalendarUrl(food, day);
  window.open(gcalUrl, '_blank', 'noopener,noreferrer');
}

function commitEventToItinerary(id, chosenDay) {
  const ev = state.events.find((e) => e.id === id);
  if (!ev) return;

  if (!state.itineraryIds.includes(id)) {
    state.itineraryIds.push(id);
  }
  state.itineraryDayMap[id] = chosenDay;
  saveStorageJson(STORAGE_KEYS.ITINERARY, state.itineraryIds);
  saveStorageJson(STORAGE_KEYS.ITINERARY_DAY_MAP, state.itineraryDayMap);

  const gcalUrl = buildEventGoogleCalendarUrl(ev, chosenDay, getFoodsForEvent(ev));
  renderHeaderStats();
  renderEventList();
  if (state.activeTab === 'itinerary') {
    renderItineraryTab();
  }

  if (state.isIos) {
    showToast(`✓ 已排入${chosenDay}行程`, {
      actionLabel: '📅 加到手機行事曆（支援 Google / iOS）',
      onAction: () => triggerCalendarAddForEvent(ev, chosenDay),
    });
  } else {
    showToast(`✓ 已排入${chosenDay}行程`, {
      actionLabel: '📅 加到手機行事曆（支援 Google / iOS）',
      actionUrl: gcalUrl,
    });
  }

  if (state.autoOpenGcal) {
    triggerCalendarAddForEvent(ev, chosenDay);
  }
}

function toggleItinerary(id) {
  const idx = state.itineraryIds.indexOf(id);
  if (idx >= 0) {
    state.itineraryIds.splice(idx, 1);
    delete state.itineraryDayMap[id];
    saveStorageJson(STORAGE_KEYS.ITINERARY, state.itineraryIds);
    saveStorageJson(STORAGE_KEYS.ITINERARY_DAY_MAP, state.itineraryDayMap);
    showToast('已從我的週末行程移除活動');
    renderHeaderStats();
    renderEventList();
    if (state.activeTab === 'itinerary') {
      renderItineraryTab();
    }
    return;
  }

  const ev = state.events.find((e) => e.id === id);
  if (!ev) return;

  // 若活動橫跨多天，彈出簡潔日期選擇確保寫入正確的那一天
  if (Array.isArray(ev.day_tags) && ev.day_tags.length > 1) {
    if (state.selectedDay !== '全部時段' && ev.day_tags.includes(state.selectedDay)) {
      commitEventToItinerary(id, state.selectedDay);
    } else {
      openDayPickerForEvent(ev);
    }
  } else {
    commitEventToItinerary(id, ev.day_tags?.[0] || '週六');
  }
}

function toggleDinnerPlan(foodId, day) {
  if (!DAY_ORDER.includes(day)) return;
  const list = state.dinnerPlan[day] || [];
  const idx = list.indexOf(foodId);
  const food = state.foods.find((f) => f.food_id === foodId);
  const foodName = food ? food.name : '小吃';

  if (idx >= 0) {
    list.splice(idx, 1);
    state.dinnerPlan[day] = list;
    saveStorageJson(STORAGE_KEYS.DINNER_PLAN, state.dinnerPlan);
    showToast(`已從${day}晚餐移除「${foodName}」`);
  } else {
    list.push(foodId);
    state.dinnerPlan[day] = list;
    saveStorageJson(STORAGE_KEYS.DINNER_PLAN, state.dinnerPlan);

    const gcalUrl = food ? buildDinnerGoogleCalendarUrl(food, day) : '';
    if (food && state.isIos) {
      showToast(`🍜 已排入${day}晚餐「${foodName}」`, {
        actionLabel: '📅 加到手機行事曆（支援 Google / iOS）',
        onAction: () => triggerCalendarAddForDinner(food, day),
      });
    } else {
      showToast(`🍜 已排入${day}晚餐「${foodName}」`, {
        actionLabel: gcalUrl ? '📅 加到手機行事曆（支援 Google / iOS）' : '',
        actionUrl: gcalUrl,
      });
    }

    if (state.autoOpenGcal && food) {
      triggerCalendarAddForDinner(food, day);
    }
  }

  renderHeaderStats();
  renderEventList();
  if (state.activeTab === 'itinerary') {
    renderItineraryTab();
  }
}

function exportFullItineraryIcs() {
  const savedEvents = state.events.filter((ev) => state.itineraryIds.includes(ev.id));
  const foodById = new Map(state.foods.map((f) => [f.food_id, f]));

  const scheduledEvents = [];
  for (const ev of savedEvents) {
    const picked = state.itineraryDayMap[ev.id];
    const dayTag = picked || ev.day_tags[0] || '週六';
    scheduledEvents.push({ event: ev, dayTag, nearbyFoods: getFoodsForEvent(ev) });
  }

  const scheduledDinners = [];
  for (const day of DAY_ORDER) {
    for (const fid of state.dinnerPlan[day] || []) {
      const food = foodById.get(fid);
      if (food) scheduledDinners.push({ food, dayTag: day });
    }
  }

  const ics = buildBatchItineraryIcs(scheduledEvents, scheduledDinners, new Date());
  if (!ics) {
    showToast('尚未排入任何活動或晚餐，無法匯出 .ics');
    return;
  }

  deliverIcsToDevice(ics, 'nkg-weekend-itinerary.ics', {
    isIos: state.isIos,
    isStandalone: state.isStandalone,
  });
  showToast(
    state.isIos
      ? `正在開啟 Apple 行事曆匯入（${scheduledEvents.length} 活動＋${scheduledDinners.length} 晚餐）`
      : `已匯出整套行程（${scheduledEvents.length} 活動＋${scheduledDinners.length} 晚餐）.ics`
  );
}

function buildLineItineraryText() {
  const savedEvents = state.events.filter((ev) => state.itineraryIds.includes(ev.id));
  const foodById = new Map(state.foods.map((f) => [f.food_id, f]));
  const lines = ['✨【南高嘉週末活動＋晚餐行程表】✨', ''];

  for (const day of DAY_ORDER) {
    const dayEvents = savedEvents.filter((ev) => ev.day_tags.includes(day));
    const dayFoods = (state.dinnerPlan[day] || [])
      .map((fid) => foodById.get(fid))
      .filter(Boolean);

    if (dayEvents.length === 0 && dayFoods.length === 0) continue;

    lines.push(`📅 ${day}`);
    dayEvents.forEach((ev, idx) => {
      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.map_query || ev.venue)}`;
      lines.push(`${idx + 1}. [${ev.city}・${ev.district}] ${ev.title}`);
      lines.push(`   🕒 ${ev.time_text}｜📍 ${ev.venue}`);
      lines.push(`   💡 ${ev.summary}`);
      lines.push(`   🗺️ 活動導航：${mapUrl}`);
    });

    if (dayFoods.length > 0) {
      lines.push(`   🍜 ${day}晚餐／周邊小吃：`);
      dayFoods.forEach((food) => {
        const foodUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(food.map_query || `${food.city}${food.district}${food.name}`)}`;
        lines.push(`   ・${food.name}（${food.signature_dish}）`);
        lines.push(`     🕒 ${food.open_hours}｜🗺️ ${foodUrl}`);
      });
    }
    lines.push('');
  }

  lines.push('— 由「南高嘉週末活動美食搜」整理');
  return lines.join('\n');
}

async function copyLineItinerary() {
  const text = buildLineItineraryText();
  try {
    await navigator.clipboard.writeText(text);
    showToast('已複製完整行程＋晚餐導航連結，可直接貼到 LINE！');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('已複製完整行程＋晚餐導航連結，可直接貼到 LINE！');
  }
}

function applyEventImport(mode) {
  if (!state.parsedEventPreview || state.parsedEventPreview.events.length === 0) return;
  const nowMs = Date.now();
  const rawIncoming = state.parsedEventPreview.events;
  const incoming = state.importKeepExpired
    ? rawIncoming
    : rawIncoming.filter((ev) => getEventLifecycle(ev, nowMs).status !== 'expired');

  if (incoming.length === 0) {
    showToast('解析出的活動皆已過期且未勾選強制保留，已取消匯入。');
    return;
  }

  const droppedCount = rawIncoming.length - incoming.length;

  if (mode === 'overwrite') {
    state.events = incoming;
    state.eventsSourceLabel = '本機覆蓋活動';
  } else {
    const map = new Map(state.events.map((e) => [e.id, e]));
    for (const ev of incoming) {
      map.set(ev.id, ev);
    }
    state.events = Array.from(map.values());
    state.eventsSourceLabel = '預設＋本機合併';
  }

  saveStorageJson(STORAGE_KEYS.EVENTS, state.events);
  localStorage.setItem(STORAGE_KEYS.EVENTS_SOURCE, state.eventsSourceLabel);

  const inputEl = document.getElementById('import-textarea');
  if (inputEl) inputEl.value = '';
  state.parsedEventPreview = null;
  state.importKeepExpired = false;
  renderImportPreviews();

  state.selectedDistrictKeys = [];
  state.emptyDistrictNotice = null;
  state.activeTab = 'explore';
  renderAll();
  const dropNote = droppedCount > 0 ? `（已自動剔除 ${droppedCount} 筆過期）` : '';
  showToast(
    mode === 'overwrite'
      ? `已覆蓋為 ${incoming.length} 筆有效活動${dropNote}！`
      : `已合併新增 ${incoming.length} 筆活動${dropNote}！`
  );
}

function applyFoodImport(mode) {
  if (!state.parsedFoodPreview || state.parsedFoodPreview.foods.length === 0) return;
  const incoming = state.parsedFoodPreview.foods;

  if (mode === 'overwrite') {
    state.foods = incoming;
    state.foodsSourceLabel = '本機覆蓋小吃';
  } else {
    const map = new Map(state.foods.map((f) => [f.food_id, f]));
    for (const f of incoming) {
      map.set(f.food_id, f);
    }
    state.foods = Array.from(map.values());
    state.foodsSourceLabel = '預設＋本機合併';
  }

  saveStorageJson(STORAGE_KEYS.FOODS, state.foods);
  localStorage.setItem(STORAGE_KEYS.FOODS_SOURCE, state.foodsSourceLabel);

  const inputEl = document.getElementById('food-import-textarea');
  if (inputEl) inputEl.value = '';
  state.parsedFoodPreview = null;
  renderImportPreviews();

  state.activeTab = 'explore';
  renderAll();
  showToast(
    mode === 'overwrite'
      ? `已覆蓋為 ${incoming.length} 家行政區小吃！`
      : `已合併新增 ${incoming.length} 家小吃（共 ${state.foods.length} 家）！`
  );
}

function downloadJsonFile(data, filename) {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`已下載 ${filename}`);
}

// ===== Event Listeners =====
function bindEvents() {
  // 縣市快選
  document.getElementById('city-pills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.city-pill');
    if (!btn) return;
    state.selectedCity = btn.dataset.city;
    state.selectedDistrictKeys = [];
    state.activeFestivalId = null;
    state.emptyDistrictNotice = null;
    renderCityPills();
    renderDistrictDropdown();
    renderEmptyDistrictBanner();
    renderMonthlyFestivalsBar();
    renderEventList();
  });

  // 關鍵字搜尋（支援活動、區名、地標、小吃名稱與 台/臺 容錯）
  const searchInput = document.getElementById('search-input');
  const clearSearchBtn = document.getElementById('clear-search-btn');
  searchInput?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    state.activeFestivalId = null;
    if (clearSearchBtn) clearSearchBtn.hidden = !state.searchQuery;
    renderDistrictChips();
    renderMonthlyFestivalsBar();
    renderEventList();
  });
  clearSearchBtn?.addEventListener('click', () => {
    state.searchQuery = '';
    state.activeFestivalId = null;
    if (searchInput) searchInput.value = '';
    clearSearchBtn.hidden = true;
    renderDistrictChips();
    renderMonthlyFestivalsBar();
    renderEventList();
  });

  // 自訂複選行政區下拉選單互動
  document.getElementById('district-dropdown-trigger')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.dropdownOpen = !state.dropdownOpen;
    renderDistrictDropdown();
    if (state.dropdownOpen) {
      const ddInput = document.getElementById('district-dropdown-search');
      if (ddInput) ddInput.value = state.dropdownSearch;
    }
  });

  document.getElementById('district-dropdown-search')?.addEventListener('input', (e) => {
    state.dropdownSearch = e.target.value;
    renderDistrictDropdown();
  });

  document.getElementById('dd-hide-zero-toggle')?.addEventListener('change', (e) => {
    state.dropdownHideZero = e.target.checked;
    renderDistrictDropdown();
  });

  document.getElementById('district-dropdown-wrap')?.addEventListener('click', (e) => {
    const pinBtn = e.target.closest('[data-action="toggle-pin"]');
    if (pinBtn) {
      e.preventDefault();
      e.stopPropagation();
      togglePin(pinBtn.dataset.city, pinBtn.dataset.district);
      return;
    }

    const removeChip = e.target.closest('[data-action="remove-selected-district"]');
    if (removeChip) {
      const key = removeChip.dataset.key;
      state.selectedDistrictKeys = state.selectedDistrictKeys.filter((k) => k !== key);
      state.activeFestivalId = null;
      renderDistrictDropdown();
      renderEventList();
      return;
    }

    if (e.target.closest('[data-action="dd-clear-all"]')) {
      state.selectedDistrictKeys = [];
      state.activeFestivalId = null;
      renderDistrictDropdown();
      renderEventList();
      return;
    }

    if (e.target.closest('[data-action="dd-select-visible"]')) {
      const counts = getDistrictCounts();
      const visible = getDropdownCandidateItems(counts);
      const set = new Set(state.selectedDistrictKeys);
      for (const it of visible) set.add(it.key);
      state.selectedDistrictKeys = Array.from(set);
      state.activeFestivalId = null;
      renderDistrictDropdown();
      renderEventList();
      return;
    }

    if (e.target.closest('[data-action="dd-select-active-only"]')) {
      const counts = getDistrictCounts();
      const visible = getDropdownCandidateItems(counts).filter((it) => it.count > 0);
      state.selectedDistrictKeys = visible.map((it) => it.key);
      state.activeFestivalId = null;
      renderDistrictDropdown();
      renderEventList();
      showToast(`已勾選 ${visible.length} 個有活動的行政區`);
      return;
    }

    if (e.target.closest('[data-action="dd-apply"]')) {
      state.dropdownOpen = false;
      renderDistrictDropdown();
      renderEventList();
    }
  });

  document.getElementById('district-dropdown-list')?.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-action="dd-toggle-item"]');
    if (!cb) return;
    const key = cb.dataset.key;
    if (cb.checked) {
      if (!state.selectedDistrictKeys.includes(key)) {
        state.selectedDistrictKeys.push(key);
      }
    } else {
      state.selectedDistrictKeys = state.selectedDistrictKeys.filter((k) => k !== key);
    }
    state.activeFestivalId = null;
    renderDistrictDropdown();
    renderEventList();
  });

  // 點擊下拉面板外部時自動收合
  document.addEventListener('click', (e) => {
    if (!state.dropdownOpen) return;
    const wrap = document.getElementById('district-dropdown-wrap');
    if (wrap && !wrap.contains(e.target)) {
      state.dropdownOpen = false;
      renderDistrictDropdown();
    }
  });

  // 0 活動區鄰近推薦跳轉
  document.getElementById('empty-district-banner')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-action="close-empty-banner"]')) {
      state.emptyDistrictNotice = null;
      state.selectedDistrictKeys = [];
      renderDistrictDropdown();
      renderEmptyDistrictBanner();
      renderEventList();
      return;
    }
    const jumpBtn = e.target.closest('[data-action="jump-district"]');
    if (jumpBtn) {
      state.selectedCity = jumpBtn.dataset.city;
      state.selectedDistrictKeys = [getPinKey(jumpBtn.dataset.city, jumpBtn.dataset.district)];
      state.emptyDistrictNotice = null;
      renderCityPills();
      renderDistrictDropdown();
      renderEmptyDistrictBanner();
      renderEventList();
    }
  });

  // 時段篩選
  document.getElementById('time-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.time-chip');
    if (!btn) return;
    state.selectedDay = btn.dataset.day;
    state.emptyDistrictNotice = null;
    renderTimeAndTypeFilters();
    renderDistrictChips();
    renderEmptyDistrictBanner();
    renderEventList();
  });

  // 類型篩選晶片
  document.getElementById('type-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.type-chip');
    if (!btn) return;
    state.selectedTypeFilter = btn.dataset.typeFilter;
    state.emptyDistrictNotice = null;
    renderTimeAndTypeFilters();
    renderDistrictChips();
    renderEmptyDistrictBanner();
    renderEventList();
  });

  // 顯示已過期開關（除錯/回顧用）
  document.getElementById('show-expired-toggle')?.addEventListener('change', (e) => {
    state.showExpired = e.target.checked;
    renderDistrictDropdown();
    renderEventList();
  });

  // 匯入器「強制保留已過期活動」勾選切換
  document.body.addEventListener('change', (e) => {
    if (e.target.id === 'import-keep-expired-cb') {
      state.importKeepExpired = e.target.checked;
      return;
    }
    const dinnerOnlyCb = e.target.closest('[data-action="toggle-food-dinner-only"]');
    if (!dinnerOnlyCb) return;
    const eventId = dinnerOnlyCb.dataset.eventId;
    const cur = getFoodDrawerFilter(eventId);
    state.foodDrawerFilters.set(eventId, { ...cur, dinnerOnly: dinnerOnlyCb.checked });
    renderEventList();
  });

  // 全域代理：卡片折疊抽屜、收藏活動、排入晚餐、行程表動作
  document.body.addEventListener('click', (e) => {
    const drawerToggle = e.target.closest('[data-action="toggle-food-drawer"]');
    if (drawerToggle) {
      const eventId = drawerToggle.dataset.eventId;
      if (state.expandedFoodCards.has(eventId)) {
        state.expandedFoodCards.delete(eventId);
      } else {
        state.expandedFoodCards.add(eventId);
      }
      renderEventList();
      return;
    }

    const foodCatBtn = e.target.closest('[data-action="set-food-cat"]');
    if (foodCatBtn) {
      const eventId = foodCatBtn.dataset.eventId;
      const cur = getFoodDrawerFilter(eventId);
      state.foodDrawerFilters.set(eventId, { ...cur, category: foodCatBtn.dataset.cat });
      renderEventList();
      return;
    }

    const dinnerBtn = e.target.closest('[data-action="toggle-dinner"]');
    if (dinnerBtn) {
      toggleDinnerPlan(dinnerBtn.dataset.foodId, dinnerBtn.dataset.day);
      return;
    }

    const festCapsule = e.target.closest('[data-action="select-annual-festival"]');
    if (festCapsule) {
      selectAnnualFestival(festCapsule.dataset.festivalId);
      return;
    }

    const trackBtn = e.target.closest('[data-action="toggle-track-festival"]');
    if (trackBtn) {
      toggleTrackFestival(trackBtn.dataset.festivalId);
      return;
    }

    if (e.target.closest('[data-action="clear-active-festival"]')) {
      state.activeFestivalId = null;
      state.searchQuery = '';
      if (searchInput) searchInput.value = '';
      if (clearSearchBtn) clearSearchBtn.hidden = true;
      renderAll();
      return;
    }

    if (e.target.closest('[data-action="open-annual-modal"]')) {
      state.annualModalOpen = true;
      renderAnnualModal();
      return;
    }

    if (
      e.target.closest('[data-action="close-annual-modal"]') ||
      e.target.id === 'annual-festivals-modal'
    ) {
      state.annualModalOpen = false;
      renderAnnualModal();
      return;
    }

    const modalCityBtn = e.target.closest('[data-action="set-annual-modal-city"]');
    if (modalCityBtn) {
      state.annualModalCity = modalCityBtn.dataset.city;
      renderAnnualModal();
      return;
    }

    if (e.target.closest('[data-action="toast-callback"]')) {
      if (typeof pendingToastCallback === 'function') {
        pendingToastCallback();
      }
      return;
    }

    const addEvtCal = e.target.closest('[data-action="add-event-calendar"]');
    if (addEvtCal) {
      const ev = state.events.find((x) => x.id === addEvtCal.dataset.eventId);
      if (ev) triggerCalendarAddForEvent(ev, addEvtCal.dataset.day);
      return;
    }

    const dlEvtIcs = e.target.closest('[data-action="download-event-ics"]');
    if (dlEvtIcs) {
      const ev = state.events.find((x) => x.id === dlEvtIcs.dataset.eventId);
      if (ev) {
        const ics = buildSingleEventIcs(ev, dlEvtIcs.dataset.day, getFoodsForEvent(ev), new Date());
        deliverIcsToDevice(ics, `nkg-event-${ev.id}.ics`, {
          isIos: state.isIos,
          isStandalone: state.isStandalone,
        });
        showToast(`已下載「${ev.title}」.ics 行事曆檔`);
      }
      return;
    }

    const addDinCal = e.target.closest('[data-action="add-dinner-calendar"]');
    if (addDinCal) {
      const food = state.foods.find((x) => x.food_id === addDinCal.dataset.foodId);
      if (food) triggerCalendarAddForDinner(food, addDinCal.dataset.day);
      return;
    }

    const pickDayBtn = e.target.closest('[data-action="confirm-pick-day"]');
    if (pickDayBtn) {
      const evId = pickDayBtn.dataset.eventId;
      const day = pickDayBtn.dataset.day;
      closeDayPicker();
      commitEventToItinerary(evId, day);
      return;
    }

    if (
      e.target.closest('[data-action="close-day-picker"]') ||
      e.target.id === 'day-picker-modal'
    ) {
      closeDayPicker();
      return;
    }

    if (e.target.closest('[data-action="export-itinerary-ics"]')) {
      exportFullItineraryIcs();
      return;
    }

    const saveBtn = e.target.closest('[data-action="toggle-itinerary"]');
    if (saveBtn) {
      toggleItinerary(saveBtn.dataset.id);
      return;
    }

    if (e.target.closest('[data-action="reset-filters"]')) {
      state.selectedCity = '全部';
      state.selectedDistrictKeys = [];
      state.dropdownOpen = false;
      state.dropdownSearch = '';
      state.searchQuery = '';
      state.selectedDay = '全部時段';
      state.selectedTypeFilter = 'default';
      state.activeFestivalId = null;
      state.emptyDistrictNotice = null;
      if (searchInput) searchInput.value = '';
      if (clearSearchBtn) clearSearchBtn.hidden = true;
      renderAll();
      return;
    }

    if (e.target.closest('[data-action="dismiss-install-banner"]')) {
      state.installBannerDismissed = true;
      renderPwaInstallUI();
      return;
    }

    if (e.target.closest('[data-action="trigger-pwa-install"]')) {
      const promptEvent = state.deferredInstallPrompt;
      if (!promptEvent) return;
      promptEvent.prompt();
      promptEvent.userChoice.then((choice) => {
        if (choice && choice.outcome === 'accepted') {
          state.deferredInstallPrompt = null;
          showToast('正在安裝至手機桌面…');
        }
        renderPwaInstallUI();
      });
      return;
    }

    if (e.target.closest('[data-action="open-reminder-settings"]')) {
      state.activeTab = 'import';
      state.importModeTab = 'reminder';
      renderTabs();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    if (e.target.closest('[data-action="go-explore"]')) {
      state.activeTab = 'explore';
      renderTabs();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    if (e.target.closest('[data-action="copy-line-itinerary"]')) {
      copyLineItinerary();
      return;
    }

    if (e.target.closest('[data-action="clear-expired-itinerary"]')) {
      const nowMs = Date.now();
      const before = state.itineraryIds.length;
      state.itineraryIds = state.itineraryIds.filter((id) => {
        const ev = state.events.find((x) => x.id === id);
        return ev && getEventLifecycle(ev, nowMs).status !== 'expired';
      });
      const removed = before - state.itineraryIds.length;
      saveStorageJson(STORAGE_KEYS.ITINERARY, state.itineraryIds);
      renderHeaderStats();
      renderEventList();
      renderItineraryTab();
      showToast(`已清除 ${removed} 筆已過期的收藏活動`);
      return;
    }

    if (e.target.closest('[data-action="clear-itinerary"]')) {
      if (confirm('確定要清空「我的週末行程」所有活動、晚餐與追蹤盛事嗎？')) {
        state.itineraryIds = [];
        state.itineraryDayMap = {};
        state.trackedFestivalIds = [];
        state.dinnerPlan = { 週五晚: [], 週六: [], 週日: [] };
        saveStorageJson(STORAGE_KEYS.ITINERARY, []);
        saveStorageJson(STORAGE_KEYS.ITINERARY_DAY_MAP, {});
        saveStorageJson(STORAGE_KEYS.TRACKED_FESTIVALS, []);
        saveStorageJson(STORAGE_KEYS.DINNER_PLAN, state.dinnerPlan);
        renderHeaderStats();
        renderEventList();
        renderItineraryTab();
        showToast('已清空我的行程、晚餐與追蹤盛事');
      }
    }
  });

  // 底部導覽列切換
  document.querySelector('.bottom-nav')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-btn');
    if (!btn) return;
    state.activeTab = btn.dataset.tab;
    renderTabs();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  // 更新情報子分頁切換（活動 vs 小吃）
  document.querySelector('.import-subtabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.import-subtab-btn');
    if (!btn) return;
    state.importModeTab = btn.dataset.importTab;
    renderImportSubtabs();
  });

  // ===== 活動匯入／匯出／重置 =====
  document.getElementById('btn-parse-preview')?.addEventListener('click', () => {
    const raw = document.getElementById('import-textarea')?.value || '';
    state.parsedEventPreview = parseImportInput(raw);
    renderImportPreviews();
  });

  document.getElementById('btn-fill-sample')?.addEventListener('click', () => {
    const ta = document.getElementById('import-textarea');
    if (!ta) return;
    ta.value = `奇美博物館週末草地音樂會
時間：週六、週日 15:00 - 19:00
地點：奇美博物館戶外草坪
亮點：免費野餐聽弦樂四重奏與手作咖啡車
https://www.chimeimuseum.org/events/list

---

駁二週末星光市集
時間：週五晚 17:30 - 21:00
地點：駁二大義倉庫
亮點：港邊文創攤位與街頭藝人表演
https://www.accupass.com/event/261225080012345678`;
    state.parsedEventPreview = parseImportInput(ta.value);
    renderImportPreviews();
    showToast('已填入範例（含列表頁攔截與單篇內頁對照）');
  });

  document.getElementById('btn-import-merge')?.addEventListener('click', () => applyEventImport('merge'));
  document.getElementById('btn-import-overwrite')?.addEventListener('click', () => {
    if (confirm('確定要以本次解析結果「覆蓋」目前所有的本週活動資料嗎？')) {
      applyEventImport('overwrite');
    }
  });
  document.getElementById('btn-export-json')?.addEventListener('click', () =>
    downloadJsonFile(state.events, 'weekend-events.json')
  );
  document.getElementById('btn-force-refresh-json')?.addEventListener('click', async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter((k) => k.startsWith('nkg-data-')).map((k) => caches.delete(k))
        );
      }
    } catch (err) {
      console.warn('清理快取失敗:', err);
    }
    localStorage.removeItem(STORAGE_KEYS.EVENTS);
    localStorage.removeItem(STORAGE_KEYS.EVENTS_SOURCE);
    await loadEventsData(true, { bustCache: true });
    state.selectedDistrictKeys = [];
    state.emptyDistrictNotice = null;
    renderAll();
    showToast('已清除過期快取並強制重新載入最新 JSON！');
  });

  document.getElementById('btn-reset-default')?.addEventListener('click', async () => {
    if (!confirm('確定要重置回預設的 weekend-events.json 嗎？')) return;
    await loadEventsData(true, { bustCache: true });
    state.selectedDistrictKeys = [];
    state.emptyDistrictNotice = null;
    renderAll();
    showToast('已重置回預設週末活動資料');
  });

  // ===== 小吃匯入／匯出／重置 =====
  document.getElementById('btn-food-parse-preview')?.addEventListener('click', () => {
    const raw = document.getElementById('food-import-textarea')?.value || '';
    state.parsedFoodPreview = parseFoodImportInput(raw);
    renderImportPreviews();
  });

  document.getElementById('btn-food-fill-sample')?.addEventListener('click', () => {
    const ta = document.getElementById('food-import-textarea');
    if (!ta) return;
    ta.value = JSON.stringify(
      [
        {
          food_id: 'food-tn-shanhua-custom-01',
          name: '善化慈心老店乾意麵',
          city: '台南市',
          district: '善化區',
          category: '正餐主食',
          signature_dish: '豬油拌古早味乾意麵＋滷蛋（約$65）',
          dinner_friendly: true,
          open_hours: '11:00 - 20:00（週日公休）',
          distance_note: '距善化糖廠車程約 6 分鐘',
          map_query: '臺南市善化區中山路意麵',
        },
        {
          food_id: 'food-tn-shanhua-custom-02',
          name: '善化老街手洗愛玉粉圓冰',
          city: '台南市',
          district: '善化區',
          category: '甜品飲料',
          signature_dish: '檸檬愛玉粉圓冰（約$45）',
          dinner_friendly: true,
          open_hours: '12:00 - 21:00',
          distance_note: '距善化糖廠車程約 5 分鐘',
          map_query: '臺南市善化區中山路愛玉冰',
        },
      ],
      null,
      2
    );
    state.parsedFoodPreview = parseFoodImportInput(ta.value);
    renderImportPreviews();
    showToast('已填入 2 筆小吃 JSON 範例（自動將「台南」轉「臺南」）');
  });

  document.getElementById('btn-food-import-merge')?.addEventListener('click', () => applyFoodImport('merge'));
  document.getElementById('btn-food-import-overwrite')?.addEventListener('click', () => {
    if (confirm('確定要以本次解析結果「覆蓋」目前所有的行政區小吃資料嗎？')) {
      applyFoodImport('overwrite');
    }
  });
  document.getElementById('btn-export-foods-json')?.addEventListener('click', () =>
    downloadJsonFile(state.foods, 'district-foods.json')
  );
  document.getElementById('btn-reset-foods-default')?.addEventListener('click', async () => {
    if (!confirm('確定要重置回預設的 district-foods.json 嗎？')) return;
    await loadFoodsData(true);
    renderAll();
    showToast('已重置回預設行政區小吃資料');
  });

  // ===== 週五提醒設定、.ics 匯出與通知測試 =====
  document.getElementById('reminder-override-select')?.addEventListener('change', (e) => {
    const mode = e.target.value;
    const baseNext = getNextReminder(state.holidays, null, new Date(), '17:00');
    if (mode === 'auto') {
      state.reminderOverride = null;
      localStorage.removeItem(STORAGE_KEYS.REMINDER_OVERRIDE);
    } else {
      state.reminderOverride = { base_friday: baseNext.base_friday, mode };
      saveStorageJson(STORAGE_KEYS.REMINDER_OVERRIDE, state.reminderOverride);
    }
    renderReminderBanner();
    renderReminderPanel();
    showToast('已更新本週提醒排程規則');
  });

  document.getElementById('reminder-target-select')?.addEventListener('change', (e) => {
    state.reminderTargetKey = e.target.value;
    localStorage.setItem(STORAGE_KEYS.REMINDER_TARGET, state.reminderTargetKey);
    renderReminderPanel();
  });

  document.getElementById('btn-copy-deeplink')?.addEventListener('click', async () => {
    const { url } = getReminderDeepLinkConfig();
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製快速定位連結！');
    } catch {
      showToast(url);
    }
  });

  document.getElementById('btn-download-week-ics')?.addEventListener('click', () => {
    const next = getNextReminder(state.holidays, state.reminderOverride, new Date(), '17:00');
    if (next.skipped) {
      showToast('本週提醒設為停發，無法匯出本週 .ics');
      return;
    }
    const { label, url } = getReminderDeepLinkConfig();
    const ics = generateSingleWeekIcs(next, url, label);
    downloadTextFile(ics, `nkg-weekend-reminder-${next.effective_date}.ics`, 'text/calendar;charset=utf-8');
    showToast(`已下載本週提醒（${next.effective_date} 17:00）.ics`);
  });

  document.getElementById('btn-download-year-ics')?.addEventListener('click', () => {
    const { label, url } = getReminderDeepLinkConfig();
    const ics = generateAnnualIcs(state.holidays, url, label, new Date(), '17:00');
    downloadTextFile(ics, 'nkg-weekend-friday-reminders-annual.ics', 'text/calendar;charset=utf-8');
    showToast('已匯出全年 52 週五 17:00（含假日自動移位）.ics');
  });

  document.getElementById('btn-test-notification')?.addEventListener('click', triggerTestNotification);

  document.getElementById('gcal-auto-open-toggle')?.addEventListener('change', (e) => {
    state.autoOpenGcal = e.target.checked;
    localStorage.setItem(STORAGE_KEYS.AUTO_OPEN_GCAL, String(state.autoOpenGcal));
    showToast(
      state.autoOpenGcal
        ? '已開啟：排入行程時自動開啟 Google 行事曆'
        : '已關閉自動跳轉（仍可從提示條一鍵寫入 Google 行事曆）'
    );
  });
}

// ===== PWA Service Worker Registration =====
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker 註冊失敗:', err);
      });
    });
  }
}

// ===== Bootstrap =====
async function init() {
  initUserPrefs();
  bindPwaInstallEvents();
  applyDeepLinkFromUrl();
  bindEvents();
  await Promise.all([
    loadEventsData(false),
    loadFoodsData(false),
    loadHolidaysData(),
    loadAnnualFestivalsData(),
  ]);
  renderAll();
  registerServiceWorker();
}

init();
