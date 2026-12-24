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

  // 5. 路徑深度 >= 2 才判定為單一活動詳情內頁
  if (meaningfulSegments.length >= 2) {
    return { status: 'valid_detail', reason: 'deep_link', domain };
  }

  return { status: 'invalid_or_list', reason: 'homepage', domain };
}

/**
 * 情況 B：無網址或網址為首頁／列表頁時，組合高精準度 Google 直搜網址
 * 若 source_name 對應已知官方網域，自動帶入 site:該網域 "活動名稱"
 */
export function buildDirectSearchUrl(ev) {
  const checked = validateSourceUrl(ev.source_url);
  const mappedDomain = SOURCE_NAME_TO_DOMAIN[String(ev.source_name || '').trim()] || checked.domain || '';
  const title = String(ev.title || '').trim();
  const venue =
    ev.venue && ev.venue !== '依現場公告為準'
      ? String(ev.venue).split('・')[0].trim()
      : '';
  const cityShort = String(ev.city || '').replace(/市|縣/, '');

  let query = '';
  if (mappedDomain) {
    query = `site:${mappedDomain} "${title}"`;
  } else if (venue) {
    query = `"${title}" "${venue}" ${cityShort}`.trim();
  } else {
    query = `"${title}" ${ev.city || ''} ${ev.district || ''}`.trim();
  }

  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

/**
 * 情況 A 輔助按鈕：備援 Google 搜尋 [活動標題] [場地] [縣市]
 */
export function buildBackupSearchUrl(ev) {
  const title = String(ev.title || '').trim();
  const venue =
    ev.venue && ev.venue !== '依現場公告為準'
      ? String(ev.venue).split('・')[0].trim()
      : ev.district || '';
  const query = [title, venue, ev.city || ''].filter(Boolean).join(' ').trim();
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}
