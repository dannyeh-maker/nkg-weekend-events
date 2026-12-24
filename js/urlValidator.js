/**
 * 來源網址嚴格驗證器（首頁／列表頁黑名單過濾）與 Google 精準直搜產生器
 */

const HOMEPAGE_SEGMENTS = new Set([
  'index.html',
  'index.htm',
  'index.php',
  'index.aspx',
  'default.aspx',
  'default.html',
  'home',
  'main',
  'zh-tw',
  'zh-hant',
  'zh',
  'en',
  'en-us',
]);

// 凡網址路徑以這些列表／目錄關鍵字結尾者，一律判為非單一活動內頁
const LIST_BLACKLIST_ENDINGS = new Set([
  'list',
  'all',
  'category',
  'categories',
  'search',
  'index',
  'events',
  'event',
  'activity',
  'activities',
  'news',
  'exhibitions',
  'programs',
]);

const DEEP_LINK_PARAM_KEYS = [
  'id',
  'n',
  's',
  'p',
  'sno',
  'cond',
  'event',
  'activity',
  'story_fbid',
  'fbid',
  'v',
];

export const SOURCE_NAME_TO_DOMAIN = {
  臺南旅遊網: 'twtainan.net',
  台南旅遊網: 'twtainan.net',
  臺南市政府文化局: 'culture.tainan.gov.tw',
  臺南市安定區公所: 'anding.tainan.gov.tw',
  蕭壠文化園區: 'soulangh.tnc.gov.tw',
  奇美博物館官網: 'chimeimuseum.org',
  奇美博物館: 'chimeimuseum.org',
  駁二藝術特區: 'pier2.org',
  高雄旅遊網: 'khh.travel',
  衛武營官網: 'npac-weiwuying.org',
  衛武營: 'npac-weiwuying.org',
  高雄市立美術館: 'kmfa.gov.tw',
  嘉義市觀光旅遊網: 'travel.chiayi.gov.tw',
  嘉義市政府文化局: 'cabcy.chiayi.gov.tw',
  嘉義縣文化觀光局: 'tbocc.cyhg.gov.tw',
  Accupass: 'accupass.com',
};

/**
 * 嚴格檢核 source_url 是否為「單一活動詳情內頁」
 * @returns {{ status: 'valid_detail' | 'invalid_or_list', reason: string, domain: string }}
 */
export function validateSourceUrl(rawUrl = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { status: 'invalid_or_list', reason: 'missing', domain: '' };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { status: 'invalid_or_list', reason: 'invalid', domain: '' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { status: 'invalid_or_list', reason: 'invalid', domain: '' };
  }

  const domain = parsed.hostname.replace(/^www\./i, '');
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // 1. 檢查最後一個路徑段是否命中列表頁黑名單（/list、/all、/category、/search、/index 等）
  const lastSegRaw = segments.length > 0 ? segments[segments.length - 1].toLowerCase() : '';
  const lastSegBase = lastSegRaw.replace(/\.(html?|php|aspx?)$/i, '');

  // 若無具體詳情參數且結尾命中列表頁／首頁黑名單，一律拒判為直達內頁
  let hasDeepParam = false;
  for (const [k, v] of parsed.searchParams.entries()) {
    if (v && DEEP_LINK_PARAM_KEYS.includes(k.toLowerCase())) {
      hasDeepParam = true;
      break;
    }
  }

  if (segments.length === 0) {
    return { status: 'invalid_or_list', reason: 'homepage', domain };
  }

  if (!hasDeepParam && LIST_BLACKLIST_ENDINGS.has(lastSegBase)) {
    return { status: 'invalid_or_list', reason: 'list_page', domain };
  }

  // 路徑中若為 /list、/all、/category、/search 結尾（即使帶分頁參數也排除）
  if (['list', 'all', 'category', 'search', 'index'].includes(lastSegBase)) {
    return { status: 'invalid_or_list', reason: 'list_page', domain };
  }

  // 2. 帶有明確詳情頁查詢參數（如 News_Content.aspx?n=19621&s=864215）
  if (hasDeepParam && segments.length >= 1) {
    return { status: 'valid_detail', reason: 'deep_link', domain };
  }

  // 3. 過濾語系與首頁檔名後的有效路徑深度
  const meaningfulSegments = segments.filter((seg) => !HOMEPAGE_SEGMENTS.has(seg.toLowerCase()));
  if (meaningfulSegments.length === 0) {
    return { status: 'invalid_or_list', reason: 'homepage', domain };
  }

  // 4. 社群平台檢查：粉專／帳號主頁一律視為非單篇貼文
  if (/facebook\.com$|fb\.com$|instagram\.com$/i.test(domain)) {
    const pathLower = parsed.pathname.toLowerCase();
    const isSinglePost = /\/(posts|events|p|reel|videos|permalink|story)\//.test(pathLower);
    return isSinglePost
      ? { status: 'valid_detail', reason: 'deep_link', domain }
      : { status: 'invalid_or_list', reason: 'homepage', domain };
  }

  // 5. 路徑深度 >= 2，或單層具體子頁檔案（如 /stage.html，非首頁／列表黑名單）才判定為單一活動詳情內頁
  if (meaningfulSegments.length >= 2) {
    return { status: 'valid_detail', reason: 'deep_link', domain };
  }
  if (
    meaningfulSegments.length === 1 &&
    /\.(html?|aspx|php)$/i.test(meaningfulSegments[0]) &&
    !HOMEPAGE_SEGMENTS.has(meaningfulSegments[0].toLowerCase()) &&
    !LIST_BLACKLIST_ENDINGS.has(lastSegBase)
  ) {
    return { status: 'valid_detail', reason: 'deep_link', domain };
  }

  return { status: 'invalid_or_list', reason: 'homepage', domain };
}

/**
 * 情況 B：無網址或網址為首頁／列表頁時，組合高命中率 Google 直搜網址
 * 避免使用過於嚴苛的 site: 與雙引號精確比對（容易查無結果或漏掉獨立活動官網），
 * 改以「去符號活動名稱＋核心場地＋縣市＋活動關鍵字」確保第一頁即命中真實活動頁。
 */
export function buildDirectSearchUrl(ev) {
  const cleanTitle = String(ev.title || '')
    .replace(/[・•／/｜|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawVenue =
    ev.venue && ev.venue !== '依現場公告為準'
      ? String(ev.venue).split(/[・（(]/)[0].trim()
      : '';

  const city = String(ev.city || '').trim();
  const cityShort = city.replace(/市|縣/, '');

  const parts = [cleanTitle];

  // 若場地關鍵字尚未出現在標題中，再補充場地名稱
  if (rawVenue && !cleanTitle.includes(rawVenue)) {
    parts.push(rawVenue);
  }

  // 若縣市尚未出現在標題中，補充縣市（如 臺南、高雄、嘉義）
  if (cityShort && !cleanTitle.includes(cityShort) && !cleanTitle.includes(cityShort.replace('臺', '台'))) {
    parts.push(city);
  }

  // 期間大型節慶加「官網 活動」，一般活動加「活動」提升官方頁面排序
  if (ev.event_type === 'seasonal_festival') {
    parts.push('官網 活動');
  } else if (!cleanTitle.includes('活動') && !cleanTitle.includes('市集') && !cleanTitle.includes('展')) {
    parts.push('活動');
  }

  const query = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

/**
 * 情況 A 輔助按鈕：備援 Google 搜尋 [活動標題] [場地] [縣市]
 */
export function buildBackupSearchUrl(ev) {
  const cleanTitle = String(ev.title || '')
    .replace(/[・•／/｜|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const venue =
    ev.venue && ev.venue !== '依現場公告為準'
      ? String(ev.venue).split(/[・（(]/)[0].trim()
      : ev.district || '';
  const parts = [cleanTitle];
  if (venue && !cleanTitle.includes(venue)) parts.push(venue);
  if (ev.city && !cleanTitle.includes(ev.city.replace(/市|縣/, ''))) parts.push(ev.city);
  const query = parts.filter(Boolean).join(' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}
