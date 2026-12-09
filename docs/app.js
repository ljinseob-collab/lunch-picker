'use strict';

/* ══════════════════════════════════════════════
   오늘 뭐 먹지? — 직장인 점심 결정 앱
   - 메뉴 풀에서 뽑기 + 내 주변 실제 식당(상권정보 API) 매칭
   ══════════════════════════════════════════════ */

/* ── 기본 설정 ─────────────────────────────── */
const DEFAULT_LOCATION = { label: '서울 강남구', lat: 37.4979, lon: 127.0276, source: 'default' };
const METERS_PER_MIN = 80;            // 도보 1분 ≈ 80m
const WALK_OPTIONS = [5, 10, 15];
const API_BASE = 'https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInRadius';
const API_KEY = 'kR6aAWxwJefjce+4AgLkRgiVoYqR6DGGIk1uk4u7iBC0CeXbqBv0LGsigA8RJ2thvH1z8kGHpLynN/YX0OKNFA==';
const RECENT_KEEP_DAYS = 3;
const DAY_MS = 86400000;
const MAX_PAGES = 5;
const PAGE_ROWS = 1000;

const SITUATIONS = [
  { key: 'all',   label: '전체' },
  { key: 'quick', label: '⏱️ 빨리·혼밥' },
  { key: 'light', label: '🥗 가볍게(식곤증↓)' },
  { key: 'soup',  label: '🍲 국물·해장' },
  { key: 'team',  label: '👥 팀 점심(4인+)' },
];
const BUDGETS = [
  { key: 'all', label: '전체' },
  { key: 'u10', label: '~1만 원' },
  { key: 'm15', label: '1-1.5만 원' },
  { key: 'o15', label: '1.5만 원+' },
];
const BUDGET_LABEL = { u10: '~1만 원', m15: '1-1.5만 원', o15: '1.5만 원+' };
const TAG_LABEL = { quick: '⏱️ 빨리·혼밥', light: '🥗 가볍게', soup: '🍲 국물·해장', team: '👥 팀 점심' };

/* 주변 식당 기준: 업종 필터 */
const SECTORS = [
  { key: 'all',      label: '전체' },
  { key: 'korean',   label: '한식' },
  { key: 'japanese', label: '일식' },
  { key: 'chinese',  label: '중식' },
  { key: 'western',  label: '양식' },
  { key: 'snack',    label: '분식·간이' },
];
const SECTOR_LABEL = { korean: '한식', japanese: '일식', chinese: '중식', western: '양식', snack: '분식·간이' };
const SECTOR_EMOJI = { korean: '🍚', japanese: '🍣', chinese: '🥡', western: '🍝', snack: '🍙' };

/* 주변 식당 기준: 시간대 */
const TIME_MODES = [
  { key: 'lunch',  label: '🌞 점심', sub: '점심에 가기 좋은 곳만' },
  { key: 'dinner', label: '🌙 저녁', sub: '저녁·회식까지' },
  { key: 'all',    label: '전체',   sub: '시간대 무관' },
];
const TIME_LABEL = { lunch: '🌞 점심', dinner: '🌙 저녁', all: '전체' };
/* 상권정보 소분류·상호로 저녁 위주 업종을 판별한다(메뉴판이 없어 업종 기준). */
const DINNER_SUB_WORDS = ['구이', '곱창', '막창', '양구이', '대창', '닭발', '족발', '보쌈', '횟집', '생선회', '장어', '주점', '호프', '생맥주', '요리주점', '포장마차', '이자카야', '바(BAR)', '와인바', '칵테일', '치킨', '피자', '전/부침개', '떡/한과', '아이스크림/빙수'];
const DINNER_NAME_WORDS = ['호프', '포차', '이자카야', '와인바', '칵테일', '주점', '막창', '곱창', '양꼬치', '삼겹살', '갈매기살', '회센터', '치킨', '피자', '족발', '보쌈', '닭발', '대창', '부침개', '빙수', '아이스크림', '술집', '사카바'];
/* 점심 친화 업종은 저녁 업종 키워드보다 먼저 점심 포함으로 본다. */
const LUNCH_SUB_WORDS = ['국밥', '백반', '한정식', '찌개', '분식', '돈가스', '돈까스', '라멘', '초밥', '버거', '김밥', '만두', '국수', '냉면', '덮밥', '카레', '토스트', '샌드위치', '샐러드'];
const LUNCH_MCLS_WORDS = ['중식', '구내식당', '뷔페', '동남아시아'];
/* 상호에 이런 말이 있으면 저녁 업종 키워드보다 점심을 우선한다(삼계탕·닭갈비·보쌈정식처럼 명백한 점심 상호). */
const LUNCH_EXCEPTION_NAME_WORDS = ['삼계탕', '닭갈비', '닭칼국수', '닭국수', '보쌈정식', '해장국', '감자탕', '뼈해장국', '순대국', '국밥', '백반', '정식', '김밥', '분식', '국수', '칼국수', '덮밥', '돈가스', '돈까스', '초밥', '라멘', '우동', '버거', '토스트', '샌드위치', '샐러드'];
/* 직장인 점심 인기 업종 가중치(점심 모드에서만 곱한다). */
const LUNCH_POPULAR_TIERS = [
  { mult: 2.5, subs: ['백반/한정식', '국/탕/찌개류', '구내식당'], names: ['국밥'] },
  { mult: 2.0, subs: ['김밥/만두/분식', '국수/칼국수', '일식 카레/돈가스/덮밥', '경양식', '중국집', '토스트/샌드위치/샐러드', '버거', '베트남식 전문'], names: [] },
];

/* 룸·분위기는 공공데이터에 없어 직접 기록한 값만 쓴다. */
const MOODS = [
  { key: 'quiet',  label: '🤫 조용' },
  { key: 'lively', label: '🗣️ 시끌벅적' },
];
const MOOD_LABEL = { all: '분위기 전체', quiet: '🤫 조용', lively: '🗣️ 시끌벅적' };
const RECORD_TAG = {
  fav: '⭐ 단골',
  room: '🚪 룸',
  quiet: '🤫 조용',
  lively: '🗣️ 시끌벅적',
  lunchAlso: '🌞 점심도',
  dinnerOnly: '🌙 저녁만',
};

/* 상권정보 API에는 메뉴판이 없으므로 업종(중분류·소분류)으로 예상 메뉴만 안내한다. */
const MENU_HINT = {
  '한식|백반/한정식': '백반·찌개·정식류',
  '한식|국/탕/찌개류': '찌개·탕·국밥류',
  '한식|국수/칼국수': '칼국수·잔치국수·비빔국수류',
  '한식|돼지고기 구이/찜': '제육·삼겹살·보쌈류',
  '한식|소고기 구이/찜': '소고기 구이·갈비·찜류',
  '한식|닭/오리고기 구이/찜': '닭갈비·오리·백숙류',
  '한식|해산물 구이/찜': '생선구이·해물찜류',
  '한식|횟집': '회·물회·해산물류',
  '한식|곱창 전골/구이': '곱창·막창·전골류',
  '한식|족발/보쌈': '족발·보쌈·냉채류',
  '한식|전/부침개': '전·부침개류',
  '한식|복 요리 전문': '복 요리·탕류',
  '한식|기타 한식 음식점': '한식 정식·찌개류',
  '일식|일식 회/초밥': '초밥·회·사시미류',
  '일식|일식 카레/돈가스/덮밥': '돈가스·카레·덮밥류',
  '일식|일식 면 요리': '라멘·우동·소바류',
  '중식|중국집': '짜장·짬뽕·요리류',
  '중식|마라탕/훠궈': '마라탕·훠궈류',
  '서양식|경양식': '돈가스·함박·오므라이스류',
  '서양식|파스타/스테이크': '파스타·스테이크·리조또류',
  '서양식|기타 서양식 음식점': '양식 정식·스테이크류',
  '기타 간이|김밥/만두/분식': '김밥·떡볶이·만두·라면류',
  '기타 간이|빵/도넛': '빵·샌드위치·도넛류',
  '기타 간이|피자': '피자·파스타류',
  '기타 간이|치킨': '치킨·닭강정류',
  '기타 간이|버거': '버거·세트류',
  '기타 간이|토스트/샌드위치/샐러드': '토스트·샌드위치·샐러드류',
  '기타 간이|떡/한과': '떡·한과·간식류',
  '기타 간이|아이스크림/빙수': '디저트·빙수류',
  '기타 간이|그 외 기타 간이 음식점': '분식·간이식',
  '동남아시아|베트남식 전문': '쌀국수·반미·분짜류',
  '동남아시아|기타 동남아식 전문': '동남아 음식류',
  '구내식당·뷔페|구내식당': '구내식당 백반·일품류',
  '구내식당·뷔페|뷔페': '뷔페·정식류',
};
const MENU_HINT_BY_MCLS = {
  '한식': '한식 정식·찌개류',
  '일식': '일식 정식류',
  '중식': '중식 요리류',
  '서양식': '양식 요리류',
  '기타 간이': '분식·간이식',
  '동남아시아': '동남아 음식류',
  '구내식당·뷔페': '구내식당·뷔페식',
};

/* 기본 메뉴 풀: match는 상권정보 업종명(중분류/소분류/상호명)에 걸리는 키워드 */
const BASE_MENUS = [
  { name: '김치찌개', emoji: '🥘', cat: '한식', tags: ['soup', 'team'], budget: 'u10', price: '약 8,500원', match: ['국/탕/찌개류', '찌개', '김치찌개'] },
  { name: '된장찌개', emoji: '🍲', cat: '한식', tags: ['soup', 'team'], budget: 'u10', price: '약 8,000원', match: ['국/탕/찌개류', '찌개', '된장'] },
  { name: '순두부찌개', emoji: '🍲', cat: '한식', tags: ['soup'], budget: 'u10', price: '약 8,500원', match: ['국/탕/찌개류', '순두부'] },
  { name: '부대찌개', emoji: '🍲', cat: '한식', tags: ['soup', 'team'], budget: 'm15', price: '약 11,000원', match: ['국/탕/찌개류', '부대찌개'] },
  { name: '국밥', emoji: '🥣', cat: '한식', tags: ['soup', 'quick'], budget: 'u10', price: '약 9,000원', match: ['국/탕/찌개류', '국밥', '순대국', '돼지국밥'] },
  { name: '설렁탕', emoji: '🍲', cat: '한식', tags: ['soup'], budget: 'm15', price: '약 12,000원', match: ['국/탕/찌개류', '설렁탕', '곰탕'] },
  { name: '갈비탕', emoji: '🍲', cat: '한식', tags: ['soup', 'team'], budget: 'o15', price: '약 16,000원', match: ['국/탕/찌개류', '갈비탕'] },
  { name: '감자탕', emoji: '🍲', cat: '한식', tags: ['soup', 'team'], budget: 'o15', price: '약 17,000원', match: ['국/탕/찌개류', '감자탕', '뼈해장국'] },
  { name: '샤브샤브', emoji: '🍲', cat: '한식', tags: ['soup', 'team'], budget: 'o15', price: '약 18,000원', match: ['국/탕/찌개류', '샤브샤브'] },
  { name: '칼국수', emoji: '🍜', cat: '한식', tags: ['soup', 'quick'], budget: 'u10', price: '약 8,000원', match: ['국수/칼국수', '칼국수'] },
  { name: '잔치국수', emoji: '🍜', cat: '한식', tags: ['quick', 'light'], budget: 'u10', price: '약 7,000원', match: ['국수/칼국수', '국수'] },
  { name: '냉면', emoji: '🍜', cat: '한식', tags: ['light', 'quick'], budget: 'u10', price: '약 9,500원', match: ['냉면/밀면', '냉면'] },
  { name: '백반·가정식', emoji: '🍱', cat: '한식', tags: ['team'], budget: 'u10', price: '약 8,000원', match: ['백반/한정식', '백반', '한정식', '가정식'] },
  { name: '제육볶음', emoji: '🥩', cat: '한식', tags: ['team'], budget: 'u10', price: '약 9,000원', match: ['백반/한정식', '돼지고기 구이/찜', '제육'] },
  { name: '비빔밥', emoji: '🥗', cat: '한식', tags: ['light'], budget: 'u10', price: '약 9,000원', match: ['백반/한정식', '비빔밥'] },
  { name: '삼겹살·구이', emoji: '🥓', cat: '한식', tags: ['team'], budget: 'o15', price: '약 18,000원', match: ['돼지고기 구이/찜', '소고기 구이/찜', '삼겹살', '갈비'] },
  { name: '김밥', emoji: '🍙', cat: '분식', tags: ['quick', 'light'], budget: 'u10', price: '약 4,500원', match: ['김밥/만두/분식', '김밥'] },
  { name: '분식(떡볶이·라면)', emoji: '🍢', cat: '분식', tags: ['quick'], budget: 'u10', price: '약 6,000원', match: ['김밥/만두/분식', '분식', '떡볶이', '라면'] },
  { name: '만두', emoji: '🥟', cat: '분식', tags: ['quick', 'light'], budget: 'u10', price: '약 7,000원', match: ['김밥/만두/분식', '만두'] },
  { name: '초밥', emoji: '🍣', cat: '일식', tags: ['light', 'team'], budget: 'm15', price: '약 13,000원', match: ['일식 회/초밥', '초밥', '스시'] },
  { name: '회·사시미', emoji: '🐟', cat: '일식', tags: ['team', 'light'], budget: 'o15', price: '약 22,000원', match: ['일식 회/초밥', '횟집', '회'] },
  { name: '돈가스', emoji: '🐖', cat: '일식', tags: ['quick'], budget: 'm15', price: '약 11,000원', match: ['일식 카레/돈가스/덮밥', '경양식', '돈가스', '돈카츠'] },
  { name: '덮밥(규동)', emoji: '🍚', cat: '일식', tags: ['quick'], budget: 'm15', price: '약 11,000원', match: ['일식 카레/돈가스/덮밥', '덮밥', '규동'] },
  { name: '라멘', emoji: '🍜', cat: '일식', tags: ['soup', 'quick'], budget: 'm15', price: '약 11,000원', match: ['일식 면 요리', '라멘'] },
  { name: '우동', emoji: '🍜', cat: '일식', tags: ['soup', 'light'], budget: 'u10', price: '약 8,500원', match: ['일식 면 요리', '우동'] },
  { name: '짜장면', emoji: '🥡', cat: '중식', tags: ['quick'], budget: 'u10', price: '약 7,500원', match: ['중국집', '짜장'] },
  { name: '짬뽕', emoji: '🌶️', cat: '중식', tags: ['soup'], budget: 'm15', price: '약 10,000원', match: ['중국집', '짬뽕'] },
  { name: '마라탕', emoji: '🍲', cat: '중식', tags: ['soup'], budget: 'm15', price: '약 12,000원', match: ['마라탕/훠궈', '마라'] },
  { name: '쌀국수', emoji: '🍜', cat: '아시안', tags: ['light', 'soup'], budget: 'm15', price: '약 11,000원', match: ['베트남식 전문', '쌀국수', '국수'] },
  { name: '파스타', emoji: '🍝', cat: '양식', tags: ['team'], budget: 'm15', price: '약 14,000원', match: ['파스타/스테이크', '파스타'] },
  { name: '스테이크·양식', emoji: '🥩', cat: '양식', tags: ['team'], budget: 'o15', price: '약 25,000원', match: ['파스타/스테이크', '경양식', '기타 서양식 음식점', '스테이크'] },
  { name: '버거', emoji: '🍔', cat: '양식', tags: ['quick'], budget: 'u10', price: '약 8,000원', match: ['버거', '수제버거'] },
  { name: '샌드위치', emoji: '🥪', cat: '양식', tags: ['quick', 'light'], budget: 'u10', price: '약 7,000원', match: ['토스트/샌드위치/샐러드', '샌드위치', '토스트'] },
  { name: '샐러드·포케', emoji: '🥗', cat: '양식', tags: ['light', 'quick'], budget: 'm15', price: '약 12,000원', match: ['토스트/샌드위치/샐러드', '샐러드', '포케'] },
  { name: '스테이크 샐러드', emoji: '🥗', cat: '양식', tags: ['light', 'quick'], budget: 'o15', price: '약 18,000원', match: ['토스트/샌드위치/샐러드', '샐러드'] },
  { name: '치킨', emoji: '🍗', cat: '기타', tags: ['team'], budget: 'm15', price: '약 15,000원', match: ['치킨', '닭'] },
  { name: '피자', emoji: '🍕', cat: '양식', tags: ['team'], budget: 'o15', price: '약 18,000원', match: ['피자'] },
  { name: '족발·보쌈', emoji: '🍖', cat: '한식', tags: ['team'], budget: 'o15', price: '약 20,000원', match: ['족발/보쌈', '족발', '보쌈'] },
  { name: '곱창·막창', emoji: '🔥', cat: '한식', tags: ['team'], budget: 'o15', price: '약 20,000원', match: ['곱창 전골/구이', '곱창', '막창'] },
  { name: '닭갈비', emoji: '🍗', cat: '한식', tags: ['team'], budget: 'm15', price: '약 13,000원', match: ['닭/오리고기 구이/찜', '닭갈비'] },
  { name: '구내식당', emoji: '🏢', cat: '기타', tags: ['quick', 'team'], budget: 'u10', price: '약 6,000원', match: ['구내식당'] },
  { name: '뷔페', emoji: '🍽️', cat: '기타', tags: ['team'], budget: 'o15', price: '약 20,000원', match: ['뷔페'] },
  { name: '장어덮밥', emoji: '🐍', cat: '일식', tags: ['quick'], budget: 'o15', price: '약 25,000원', match: ['일식 카레/돈가스/덮밥', '장어', '덮밥'] },
];

/* ── 저장소 ────────────────────────────────── */
const LS = {
  settings: 'lunch.v1.settings',
  recent: 'lunch.v1.recent',
  custom: 'lunch.v1.custom',
  hidden: 'lunch.v1.hidden',
  stores: 'lunch.v1.stores',
  recentStores: 'lunch.v1.recentStores',
  sikdae: 'lunch.v1.sikdae',
  favorites: 'lunch.v1.favorites',
  timeOverride: 'lunch.v1.timeOverride',
  meta: 'lunch.v1.meta',
};
function lsGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) { return fallback; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 실패는 조용히 */ }
}

/* ── 상태 ──────────────────────────────────── */
const state = {
  location: { ...DEFAULT_LOCATION },
  walk: 10,
  radius: 800,
  source: 'menu',       // menu | store (뽑기 기준)
  pickCount: 1,         // 1 | 3 (방금 고른 뽑기 수)
  situation: 'all',
  budget: 'all',
  skipRecent: false,
  vetoed: new Set(),
  picks: [],
  mode: 'intro',
  drawNote: '',
  sector: 'all',
  time: 'lunch',        // lunch | dinner | all (시간대)
  roomOnly: false,      // 🚪 룸 있음으로 기록한 식당만
  mood: 'all',          // all | quiet | lively (직접 기록한 분위기)
  skipRecentStores: false,
  sikdaeOnly: false,    // 식권대장 가맹점만 뽑기
  sikdae: [],           // [{ name, at }] 등록한 식권대장 가맹점 이름
  favorites: {},        // { [key]: { name, at } } ⭐ 단골
  timeOverride: {},     // { [key]: 'lunchAlso' | 'dinnerOnly' } 시간대 예외
  meta: {},             // { [key]: { name, room, mood, at } } 직접 기록한 룸·분위기
  vetoedStores: new Set(),
  storePicks: [],
  storePending: 0,
  storeLastEmpty: '',
  recentStores: [],
  customMenus: [],
  hiddenMenus: [],
  recent: [],
  stores: [],
  foodStores: [],
  cafeStores: [],
  storesStatus: 'idle',   // idle | loading | ready | error
  storePartial: false,
  storeKey: '',
  storeError: '',
  loadedCount: 0,
  cafeOpen: false,
  regionResults: [],
};
let storeToken = 0;
const storeCache = new Map();
const placeCache = new Map();

/* ── 작은 도구 ─────────────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function won(n) { return Math.round(n).toLocaleString('ko-KR') + '원'; }
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
/* 가중치 랜덤 비복원 추출: 한 번 뽑힌 항목은 다음 차례에서 빠진다. */
function weightedPick(list, count, weightFn) {
  const pool = list.map(item => ({ item, w: Math.max(0, Number(weightFn(item)) || 0) }));
  const out = [];
  const n = Math.min(count, pool.length);
  for (let k = 0; k < n; k += 1) {
    const total = pool.reduce((sum, x) => sum + x.w, 0);
    if (total <= 0) break;
    let r = Math.random() * total;
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      r -= pool[i].w;
      if (r <= 0) { idx = i; break; }
    }
    out.push(pool[idx].item);
    pool.splice(idx, 1);
  }
  return out;
}
function walkMin(meters) { return Math.max(1, Math.round(meters / METERS_PER_MIN)); }
function fmtDist(meters) {
  if (meters < 1000) return Math.round(meters) + 'm';
  return (meters / 1000).toFixed(1) + 'km';
}
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
function statusEl(sel, text, kind) {
  const el = $(sel);
  if (!el) return;
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}

/* ── 메뉴 풀 ───────────────────────────────── */
function allMenus() {
  const base = BASE_MENUS
    .filter(m => !state.hiddenMenus.includes(m.name))
    .map(m => ({ ...m, custom: false }));
  return base.concat(state.customMenus.map(m => ({ ...m, custom: true })));
}
function buildPool() {
  let list = allMenus();
  if (state.situation !== 'all') list = list.filter(m => (m.tags || []).includes(state.situation));
  if (state.budget !== 'all') list = list.filter(m => m.budget === state.budget);
  return list;
}
function recentNameSet(days) {
  const from = Date.now() - days * DAY_MS;
  return new Set(state.recent.filter(r => r.at >= from).map(r => r.name));
}
function recordEaten(menu) {
  state.recent = [{ name: menu.name, at: Date.now() }]
    .concat(state.recent.filter(r => r.name !== menu.name))
    .slice(0, 40);
  lsSet(LS.recent, state.recent);
}

/* ── 화면: 조건 ─────────────────────────────── */
function renderChips() {
  $('#situationChips').innerHTML = SITUATIONS.map(s =>
    `<button type="button" class="chip" data-key="${s.key}" aria-pressed="${state.situation === s.key}">${esc(s.label)}</button>`
  ).join('');
  $('#budgetChips').innerHTML = BUDGETS.map(b =>
    `<button type="button" class="chip" data-key="${b.key}" aria-pressed="${state.budget === b.key}">${esc(b.label)}</button>`
  ).join('');
}
function updatePoolCount() {
  const base = buildPool();
  const left = base.filter(m => !state.vetoed.has(m.name)).length;
  $('#poolCount').textContent = `메뉴 후보 ${left}개` + (state.vetoed.size ? ` · 이번에 ${state.vetoed.size}개 제외` : '');
}

/* ── 화면: 업종 필터 (주변 식당 기준) ─────────── */
function renderSectorChips() {
  $('#sectorChips').innerHTML = SECTORS.map(s =>
    `<button type="button" class="chip" data-sector="${s.key}" aria-pressed="${state.sector === s.key}">${esc(s.label)}</button>`
  ).join('');
}
function renderTimeChips() {
  const el = $('#timeChips');
  if (!el) return;
  el.innerHTML = TIME_MODES.map(t =>
    `<button type="button" class="chip" data-time="${t.key}" aria-pressed="${state.time === t.key}" title="${esc(t.sub)}">${esc(t.label)}</button>`
  ).join('');
}
function renderRoomMoodChips() {
  const el = $('#roomMoodChips');
  if (!el) return;
  const ready = state.storesStatus === 'ready';
  const roomCount = ready
    ? uniqueFoodStores().filter(s => storePassesTime(s) && (metaOf(s) || {}).room).length
    : 0;
  const out = [];
  out.push(`<button type="button" class="chip" data-room="1" aria-pressed="${state.roomOnly}" title="🚪 룸 있음으로 직접 기록한 식당만">`
    + `<span aria-hidden="true">🚪</span> 룸만`
    + (ready ? ` <span class="chip-count${roomCount ? '' : ' zero'}">${roomCount}</span>` : '')
    + '</button>');
  out.push('<span class="chip-sep" aria-hidden="true"></span>');
  out.push(`<button type="button" class="chip" data-mood="all" aria-pressed="${state.mood === 'all'}" aria-label="분위기 전체">전체</button>`);
  MOODS.forEach(m => {
    out.push(`<button type="button" class="chip" data-mood="${m.key}" aria-pressed="${state.mood === m.key}" title="${esc(m.label)}로 직접 기록한 식당만">${esc(m.label)}</button>`);
  });
  el.innerHTML = out.join('');
}
function updateStorePoolCount() {
  const el = $('#storePoolCount');
  if (!el) return;
  if (state.storesStatus === 'loading') {
    el.textContent = '주변 식당 불러오는 중…' + (state.loadedCount ? ` ${state.loadedCount.toLocaleString('ko-KR')}곳 확인` : '');
    return;
  }
  if (state.storesStatus === 'error') { el.textContent = '주변 식당을 못 불러왔어요'; return; }
  if (state.storesStatus !== 'ready') { el.textContent = '위치 확인 중…'; return; }

  const base = storePool();
  const left = base.filter(s => !state.vetoedStores.has(storeKeyOf(s))).length;
  const stats = storeTimeStats();
  const parts = [];
  if (state.sikdaeOnly) {
    const manual = state.sector === 'all' ? sikdaeManualStores().length : 0;
    parts.push(`🎫 식권대장 ${left}곳 · 등록 ${state.sikdae.length}개`);
    if (manual) parts.push(`직접 등록 ${manual}곳 포함`);
  } else {
    parts.push(`${TIME_LABEL[state.time]} 후보 ${left}곳`);
  }
  if (state.time === 'lunch' && stats.excluded) parts.push(`🌙 저녁 위주 ${stats.excluded}곳 제외`);
  if (state.roomOnly) parts.push(`🚪 룸 ${stats.room}곳`);
  if (state.mood !== 'all') parts.push(`${MOOD_LABEL[state.mood]} ${stats.mood}곳`);
  if (stats.favs) parts.push(`⭐ 단골 ${stats.favs}곳`);
  if (state.vetoedStores.size) parts.push(`이번에 ${state.vetoedStores.size}곳 제외`);
  el.textContent = parts.join(' · ');
}
function renderFilters() {
  const isStore = state.source === 'store';
  $('#menuFilters').hidden = isStore;
  $('#storeFilters').hidden = !isStore;
  if (isStore) {
    renderTimeChips();
    renderSectorChips();
    renderRoomMoodChips();
    updateSikdaeUI();
    updateStorePoolCount();
  }
  else { updatePoolCount(); }
}
function syncModeButtons() {
  $$('.mode-btn').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.source === state.source));
  });
  syncPickButtons();
}
function syncPickButtons() {
  const unit = state.source === 'store' ? '곳' : '개';
  $('#pickOne').innerHTML = `<span class="btn-emoji" aria-hidden="true">🎲</span> 1${unit} 바로 뽑기`;
  $('#pickThree').innerHTML = `<span class="btn-emoji" aria-hidden="true">✨</span> 3${unit} 후보 뽑기`;
  $('#pickOne').setAttribute('aria-pressed', String(state.pickCount === 1));
  $('#pickThree').setAttribute('aria-pressed', String(state.pickCount === 3));
}
function setSource(src) {
  if (state.source === src) return;
  state.source = src;
  state.picks = [];
  state.storePicks = [];
  state.storePending = 0;
  state.mode = 'intro';
  state.drawNote = '';
  closeCafes();
  syncModeButtons();
  renderFilters();
  renderIntro();
  if (src === 'store') ensureStores();
}

/* 필터를 바꾸면 지금 뽑힌 카드는 새 조건과 안 맞을 수 있어 뽑기 안내로 돌아간다. */
function resetStoreDraw() {
  state.storePicks = [];
  state.storePending = 0;
  state.storeLastEmpty = '';
  if (state.source === 'store') renderStoreIntro();
}
function setTime(key) {
  if (!TIME_MODES.some(t => t.key === key) || state.time === key) return;
  state.time = key;
  saveSettings();
  renderTimeChips();
  resetStoreDraw();
  updateStorePoolCount();
  toast(`${TIME_LABEL[key]} 기준으로 바꿨어요`);
}
function setRoomOnly(on) {
  state.roomOnly = !!on;
  saveSettings();
  renderRoomMoodChips();
  resetStoreDraw();
  updateStorePoolCount();
}
function setMood(mood) {
  state.mood = MOODS.some(m => m.key === mood) ? mood : 'all';
  saveSettings();
  renderRoomMoodChips();
  resetStoreDraw();
  updateStorePoolCount();
}
function resetMetaFilter() {
  state.roomOnly = false;
  state.mood = 'all';
  saveSettings();
  renderRoomMoodChips();
  resetStoreDraw();
  updateStorePoolCount();
}

/* ── 화면: 결과 ─────────────────────────────── */
function renderIntro() {
  cancelGacha();
  state.mode = 'intro';
  state.picks = [];
  state.storePicks = [];
  if (state.source === 'store') { renderStoreIntro(); return; }
  $('#result').innerHTML = `
    <div class="empty-card">
      <div class="empty-emoji">🍽️</div>
      <h2>점심 고민, 3초면 끝</h2>
      <p>상황과 예산만 고르고 버튼 한 번 누르면<br>메뉴랑 내 주변 실제 식당까지 같이 찾아드려요.</p>
      <ol class="steps">
        <li><b>1</b>조건 고르기</li>
        <li><b>2</b>뽑기</li>
        <li><b>3</b>지도로 바로 가기</li>
      </ol>
    </div>`;
  refreshMiniMap();
}

function menuCardHtml(menu, index) {
  const tags = (menu.tags || []).map(t => `<span class="tag">${esc(TAG_LABEL[t] || t)}</span>`).join('');
  const places = placesBlockHtml(menu);
  const choose = state.mode === 'one'
    ? '<div class="recorded-note">✓ 오늘 먹은 메뉴로 기록했어요</div>'
    : `<button type="button" class="card-choose" data-act="choose" data-index="${index}">✔ 이걸로 결정</button>`;
  return `
    <article class="menu-card" data-menu="${esc(menu.name)}">
      <div class="menu-head">
        <span class="menu-emoji" aria-hidden="true">${esc(menu.emoji || '🍽️')}</span>
        <div>
          <h2 class="menu-name">${esc(menu.name)}</h2>
          <p class="menu-meta">${esc(menu.cat || '메뉴')} · ${esc(menu.price || '')} <span class="price-tag">${esc(BUDGET_LABEL[menu.budget] || '')}</span></p>
        </div>
      </div>
      ${tags ? `<div class="tag-row">${tags}</div>` : ''}
      ${places}
      ${choose}
    </article>`;
}

function placesBlockHtml(menu) {
  const head = `
    <div class="places-head">
      <span class="places-title">📍 내 주변 실제 식당</span>
      <span class="places-radius">도보 ${state.walk}분 · ${state.radius}m</span>
    </div>`;

  if (state.storesStatus === 'loading') {
    return head + `
      <div class="store-status" data-loading="1">주변 식당 불러오는 중… ${state.loadedCount ? state.loadedCount.toLocaleString('ko-KR') + '곳 확인' : ''}</div>
      <div class="places">${[0, 1, 2].map(() => `
        <div class="skeleton-row"><div class="sk-block">
          <div class="sk-line w1"></div><div class="sk-line w2"></div><div class="sk-line w3"></div>
        </div></div>`).join('')}</div>`;
  }
  if (state.storesStatus === 'error') {
    return head + `<div class="store-status error">주변 식당을 못 불러왔어요. <button type="button" class="text-btn" data-act="retry-stores">다시 시도</button></div>`;
  }
  if (state.storesStatus !== 'ready') {
    return head + `<div class="store-status">위치를 확인하면 주변 식당을 찾아드려요.</div>`;
  }

  const { items, filled } = placesForMenu(menu);
  if (!items.length) {
    return head + `<div class="places-empty">반경 안에서 음식점을 찾지 못했어요. 도보 시간을 늘려 보세요.</div>`;
  }
  const rows = items.map(placeRowHtml).join('');
  const note = filled > 0
    ? `<div class="places-note">‘${esc(menu.name)}’ 업종 매칭이 적어 가까운 음식점으로 채웠어요.</div>`
    : '';
  const partial = state.storePartial
    ? `<div class="places-note">일부 식당 정보만 불러왔어요. <button type="button" class="text-btn" data-act="retry-stores">다시 시도</button></div>`
    : '';
  return head + `<ul class="places">${rows}</ul>` + note + partial;
}

function placeRowHtml(store) {
  const name = storeDisplayName(store);
  return `
    <li class="place" data-place-key="${esc(storeKeyOf(store))}">
      <div class="place-main">
        <div class="place-top">
          <span class="place-name">${esc(name)}</span>
          <span class="place-cat">${esc(store.mcls)}${store.sub ? ' · ' + esc(store.sub) : ''}</span>
        </div>
        <div class="place-meta">
          <span class="place-dist">${fmtDist(store.dist)} · 도보 ${walkMin(store.dist)}분</span>
          ${store.addr ? `<span class="place-addr">${esc(store.addr)}</span>` : ''}
        </div>
      </div>
      <div class="place-links">
        <a class="map-link kakao" href="${kakaoUrl(store)}" target="_blank" rel="noopener noreferrer">카카오맵</a>
        <a class="map-link naver" href="${naverUrl(store)}" target="_blank" rel="noopener noreferrer">네이버</a>
      </div>
    </li>`;
}

function renderResult() {
  if (gachaActive) return;
  if (state.source === 'store') { renderStoreResult(); return; }
  if (!state.picks.length) { renderIntro(); return; }
  const cards = state.picks.map((m, i) => menuCardHtml(m, i)).join('');
  const vetoCount = state.vetoed.size;
  const head = `
    <div class="result-head">
      <h2 class="result-title">${state.mode === 'one' ? '오늘의 점심' : '점심 후보 ' + state.picks.length + '개'}</h2>
      ${state.drawNote ? `<span class="result-note">${esc(state.drawNote)}</span>` : ''}
    </div>`;
  const actions = `
    <div class="result-actions">
      <button type="button" class="chip-btn" data-act="veto">🚫 이 메뉴 빼고 다시</button>
      <button type="button" class="chip-btn" data-act="share">📋 단톡방 공유 복사</button>
      <button type="button" class="chip-btn" data-act="cafe">☕ 식후 카페 찾기</button>
      ${vetoCount ? `<span class="veto-note">이번에 뺀 메뉴 ${vetoCount}개 · <button type="button" data-act="reset-veto">초기화</button></span>` : ''}
    </div>`;

  if (state.mode === 'one') {
    $('#result').innerHTML = `<div class="single-wrap">${head}<div class="cards one">${cards}</div>${actions}</div>`;
  } else {
    $('#result').innerHTML = `${head}<div class="cards three">${cards}</div>${actions}`;
  }
  updatePoolCount();
  refreshMiniMap();
}

function renderEmptyPool(reason) {
  cancelGacha();
  const isVeto = reason === 'veto';
  state.picks = [];
  state.mode = 'intro';
  state.drawNote = '';
  $('#result').innerHTML = `
    <div class="empty-card">
      <div class="empty-emoji">${isVeto ? '🙅' : '🤷'}</div>
      <h2>${isVeto ? '뺀 메뉴가 너무 많아요' : '조건에 맞는 메뉴가 없어요'}</h2>
      <p>${isVeto ? '이번에 제외한 메뉴를 되돌리면 다시 뽑을 수 있어요.' : '상황이나 예산을 조금 넓혀 보세요.'}</p>
      <button type="button" class="btn small" data-act="${isVeto ? 'reset-veto' : 'reset-filters'}">${isVeto ? '제외 초기화' : '조건 초기화'}</button>
    </div>`;
  refreshMiniMap();
}

/* ── 화면: 주변 식당 결과 ───────────────────── */
function storeSectorOf(store) {
  const m = store.mcls || '';
  if (m.includes('한식')) return 'korean';
  if (m.includes('일식')) return 'japanese';
  if (m.includes('중식')) return 'chinese';
  if (m.includes('서양식') || m.includes('양식')) return 'western';
  if (m.includes('간이') || m.includes('분식')) return 'snack';
  return '';
}
function storeHintOf(store) {
  const key = (store.mcls || '') + '|' + (store.sub || '');
  return MENU_HINT[key] || MENU_HINT_BY_MCLS[store.mcls] || '업종 대표 메뉴';
}
function storeKeyOf(store) {
  return store.id || storeDisplayName(store).replace(/\s+/g, '');
}

/* ── 시간대: 저녁 위주 업종 판별 ────────────── */
/* 상권정보 API에는 메뉴판이 없으므로 중분류·소분류와 상호 키워드로만 판별한다. */
function isDinnerLikelyStore(store) {
  if (!store) return false;
  const mcls = store.mcls || '';
  const sub = store.sub || '';
  const name = storeDisplayName(store);
  if (LUNCH_EXCEPTION_NAME_WORDS.some(w => name.includes(w))) return false;
  if (DINNER_NAME_WORDS.some(w => name.includes(w))) return true;
  if (LUNCH_MCLS_WORDS.some(w => mcls.includes(w))) return false;
  if (LUNCH_SUB_WORDS.some(w => sub.includes(w))) return false;
  if (DINNER_SUB_WORDS.some(w => sub.includes(w))) return true;
  return false;
}
/* 직장인 점심 인기 업종이면 뽑기 가중치를 높인다(점심 모드 전용, 그 외에는 1배). */
function lunchPopularWeight(store) {
  if (state.time !== 'lunch' || !store) return 1;
  const sub = store.sub || '';
  const name = storeDisplayName(store);
  for (const tier of LUNCH_POPULAR_TIERS) {
    if (tier.subs.some(w => sub.includes(w))) return tier.mult;
    if (tier.names.some(w => name.includes(w))) return tier.mult;
  }
  return 1;
}

/* ── 내 식당 기록: 단골 · 룸 · 분위기 · 시간대 예외 ── */
function favoriteOf(store) { return state.favorites[storeKeyOf(store)] || null; }
function isFavorite(store) { return !!favoriteOf(store); }
function metaOf(store) { return state.meta[storeKeyOf(store)] || null; }
function timeOverrideOf(store) { return state.timeOverride[storeKeyOf(store)] || ''; }
function saveFavorites() { lsSet(LS.favorites, state.favorites); }
function saveTimeOverride() { lsSet(LS.timeOverride, state.timeOverride); }
function saveMeta() { lsSet(LS.meta, state.meta); }

function toggleFavorite(store) {
  const key = storeKeyOf(store);
  if (state.favorites[key]) delete state.favorites[key];
  else state.favorites[key] = { name: storeDisplayName(store), at: Date.now() };
  saveFavorites();
  return isFavorite(store);
}
function setTimeOverride(store, mode) {
  const key = storeKeyOf(store);
  const next = mode === 'lunchAlso' || mode === 'dinnerOnly' ? mode : '';
  if (!next || state.timeOverride[key] === next) delete state.timeOverride[key];
  else state.timeOverride[key] = next;
  saveTimeOverride();
  return state.timeOverride[key] || '';
}
function updateMeta(store, patch) {
  const key = storeKeyOf(store);
  const cur = state.meta[key] || { name: storeDisplayName(store), at: Date.now() };
  Object.assign(cur, patch);
  cur.name = cur.name || storeDisplayName(store);
  cur.at = Date.now();
  if (!cur.room && !cur.mood) delete state.meta[key];
  else state.meta[key] = cur;
  saveMeta();
  return state.meta[key] || null;
}
function toggleRoom(store) {
  const cur = metaOf(store) || {};
  return updateMeta(store, { room: cur.room ? undefined : true, mood: cur.mood });
}
function toggleMood(store, mood) {
  const cur = metaOf(store) || {};
  return updateMeta(store, { mood: cur.mood === mood ? undefined : mood, room: cur.room });
}
function removeRecordTag(key, tag) {
  if (tag === 'fav') { delete state.favorites[key]; saveFavorites(); return; }
  if (tag === 'lunchAlso' || tag === 'dinnerOnly') { delete state.timeOverride[key]; saveTimeOverride(); return; }
  const cur = state.meta[key];
  if (!cur) return;
  if (tag === 'room') delete cur.room;
  else if (tag === 'quiet' || tag === 'lively') delete cur.mood;
  if (!cur.room && !cur.mood) delete state.meta[key];
  else state.meta[key] = cur;
  saveMeta();
}

/* ‘전체’는 시간대 무관, ‘점심’만 저녁 위주 업종과 🌙 저녁만 예외를 건다. */
function storePassesTime(store) {
  const ov = timeOverrideOf(store);
  if (state.time === 'all') return true;
  if (state.time === 'dinner') return true;
  if (ov === 'dinnerOnly') return false;
  if (ov === 'lunchAlso') return true;
  return !isDinnerLikelyStore(store);
}
function storePassesMeta(store) {
  const m = metaOf(store) || {};
  if (state.roomOnly && !m.room) return false;
  if (state.mood !== 'all' && m.mood !== state.mood) return false;
  return true;
}

/* 같은 상호가 층·호만 다르게 중복 등록된 경우 가장 가까운 한 곳만 쓴다. */
function uniqueFoodStores() {
  const map = new Map();
  for (const store of state.foodStores) {
    const key = storeDisplayName(store).replace(/\s+/g, '');
    const prev = map.get(key);
    if (!prev || store.dist < prev.dist) map.set(key, store);
  }
  return Array.from(map.values());
}
/* 업종·식권 조건만 걸린 기본 후보(시간대·룸·분위기 필터 전) */
function storeBasePool() {
  let list = uniqueFoodStores();
  if (state.sector !== 'all') list = list.filter(s => storeSectorOf(s) === state.sector);
  if (state.sikdaeOnly) {
    list = list.filter(storeIsSikdae);
    // 상권정보 API에 안 잡히는 가맹점만 등록한 경우에도 빈 화면이 되지 않도록 직접 등록 후보를 더한다.
    if (state.sector === 'all') list = list.concat(sikdaeManualStores());
  }
  return list;
}
function storePool() {
  return storeBasePool().filter(s => storePassesTime(s) && storePassesMeta(s));
}
/* 필터 하단 요약용: 시간대 제외·룸·분위기·단골 현황 */
function storeTimeStats() {
  const base = storeBasePool();
  const timeKept = base.filter(storePassesTime);
  const kept = timeKept.filter(storePassesMeta);
  return {
    total: base.length,
    excluded: base.length - timeKept.length,
    room: timeKept.filter(s => (metaOf(s) || {}).room).length,
    mood: timeKept.filter(s => (metaOf(s) || {}).mood === state.mood).length,
    kept: kept.length,
    favs: kept.filter(isFavorite).length,
  };
}
function renderStoreIntro() {
  cancelGacha();
  state.storeLastEmpty = '';
  const status = state.storesStatus;
  if (status === 'loading') {
    $('#result').innerHTML = `
      <div class="empty-card">
        <div class="empty-emoji">🏪</div>
        <h2>주변 식당 불러오는 중…</h2>
        <p>${state.loadedCount ? state.loadedCount.toLocaleString('ko-KR') + '곳 확인했어요' : '잠시만 기다려 주세요'}</p>
      </div>`;
    return;
  }
  if (status === 'error') {
    $('#result').innerHTML = `
      <div class="empty-card">
        <div class="empty-emoji">😵</div>
        <h2>주변 식당을 못 불러왔어요</h2>
        <p>잠시 뒤 다시 시도하거나 도보 시간을 넓혀 보세요.</p>
        <button type="button" class="btn small" data-act="retry-stores">다시 시도</button>
      </div>`;
    return;
  }
  $('#result').innerHTML = `
    <div class="empty-card">
      <div class="empty-emoji">🏪</div>
      <h2>${esc(state.location.label)}, 여기서 뭐 먹지?</h2>
      <p>도보 ${state.walk}분(${state.radius}m) 안 실제 음식점 중에서<br>업종·거리까지 같이 뽑아드려요.</p>
      <ol class="steps">
        <li><b>1</b>업종 고르기</li>
        <li><b>2</b>뽑기</li>
        <li><b>3</b>지도로 바로 가기</li>
      </ol>
    </div>`;
  refreshMiniMap();
}

function storeBadgesHtml(store) {
  const m = metaOf(store) || {};
  const out = [];
  if (isFavorite(store)) out.push('<span class="badge-fav" title="내가 단골로 표시한 식당">⭐ 단골</span>');
  if (m.room) out.push('<span class="badge-room" title="내가 직접 기록한 정보(공공데이터 아님)">🚪 룸 있음</span>');
  if (m.mood === 'quiet') out.push('<span class="badge-mood quiet" title="내가 직접 기록한 정보(공공데이터 아님)">🤫 조용</span>');
  if (m.mood === 'lively') out.push('<span class="badge-mood lively" title="내가 직접 기록한 정보(공공데이터 아님)">🗣️ 시끌벅적</span>');
  const ov = timeOverrideOf(store);
  if (ov === 'lunchAlso') out.push('<span class="badge-time" title="점심 후보에 넣은 식당">🌞 점심도</span>');
  if (ov === 'dinnerOnly') out.push('<span class="badge-time dinner" title="점심 후보에서 뺀 식당">🌙 저녁만</span>');
  return out.join('');
}
function timeToggleHtml(store, index) {
  const ov = timeOverrideOf(store);
  if (state.time === 'lunch') {
    return `<button type="button" class="time-toggle" data-act="time-dinner-only" data-index="${index}" aria-pressed="${ov === 'dinnerOnly'}" title="점심 후보에서 빼고 저녁에만 보여요">🌙 저녁만</button>`;
  }
  if (ov === 'lunchAlso') {
    return `<button type="button" class="time-toggle" data-act="time-lunch-also" data-index="${index}" aria-pressed="true" title="다시 누르면 🌞 점심 포함 예외를 해제해요">🌞 점심도 해요 ✓</button>`;
  }
  if (isDinnerLikelyStore(store)) {
    return `<button type="button" class="time-toggle" data-act="time-lunch-also" data-index="${index}" aria-pressed="false" title="저녁 위주 업종이지만 점심에도 가는 곳이면 표시해 주세요">🌞 점심도 해요</button>`;
  }
  return '';
}
/* 카드 하단: 한 줄짜리 컴팩트 알약 그룹 */
function storePillsHtml(store, index) {
  const fav = isFavorite(store);
  const sik = storeIsSikdae(store);
  const m = metaOf(store) || {};
  return `
      <div class="store-pill-row">
        <button type="button" class="sikdae-toggle-mini" data-act="toggle-sikdae" data-index="${index}" aria-pressed="${sik}">🎫 식권대장${sik ? ' ✓' : ''}</button>
        <button type="button" class="fav-toggle" data-act="toggle-fav" data-index="${index}" aria-pressed="${fav}" title="단골로 표시하면 뽑기 가중치가 5배">⭐ 단골${fav ? ' ✓' : ''}</button>
        <button type="button" class="room-toggle" data-act="toggle-room" data-index="${index}" aria-pressed="${!!m.room}" title="룸이 있는지 직접 기록(공공데이터 아님)">🚪 룸${m.room ? ' ✓' : ''}</button>
        <button type="button" class="mood-toggle" data-act="toggle-mood" data-mood="quiet" data-index="${index}" aria-pressed="${m.mood === 'quiet'}" title="조용한 분위기로 직접 기록(눌러서 해제)">🤫 조용</button>
        <button type="button" class="mood-toggle" data-act="toggle-mood" data-mood="lively" data-index="${index}" aria-pressed="${m.mood === 'lively'}" title="시끌벅적한 분위기로 직접 기록(눌러서 해제)">🗣️ 시끌</button>
      </div>
      <div class="store-pill-row">
        ${timeToggleHtml(store, index)}
        <button type="button" class="card-choose" data-act="record-store" data-index="${index}">✓ 오늘 간 식당으로 기록</button>
      </div>`;
}
function storeCardHtml(store, index) {
  if (store.manual) return manualStoreCardHtml(store, index);
  const sector = storeSectorOf(store);
  const emoji = SECTOR_EMOJI[sector] || '🏪';
  const cat = [store.mcls, store.sub].filter(Boolean).join(' · ');
  const hint = storeHintOf(store);
  const sik = storeIsSikdae(store);
  return `
    <article class="store-card" data-store="${esc(storeKeyOf(store))}">
      <div class="store-head">
        <span class="store-emoji" aria-hidden="true">${emoji}</span>
        <div>
          <h2 class="store-name">${esc(storeDisplayName(store))}</h2>
          <p class="store-cat">${esc(cat || '음식점')}</p>
        </div>
      </div>
      <div class="store-line">
        <span class="store-dist">${Math.round(store.dist)}m · 도보 ${walkMin(store.dist)}분</span>
        ${sector ? `<span class="store-sect">${esc(SECTOR_LABEL[sector])}</span>` : ''}
        ${sik ? '<span class="badge-sikdae">🎫 식권대장</span>' : ''}
        ${storeBadgesHtml(store)}
      </div>
      <p class="store-hint"><b>예상 메뉴</b> ${esc(hint)} 추정 <span>· 공공데이터 업종 기준이라 실제 메뉴와 다를 수 있어요</span></p>
      ${store.addr ? `<p class="store-addr">📍 ${esc(store.addr)}</p>` : ''}
      <div class="store-links">
        <a class="map-link kakao" href="${kakaoUrl(store)}" target="_blank" rel="noopener noreferrer">카카오맵</a>
        <a class="map-link naver" href="${naverUrl(store)}" target="_blank" rel="noopener noreferrer">네이버지도</a>
      </div>
      <div class="store-card-foot">${storePillsHtml(store, index)}
      </div>
    </article>`;
}

/* 상권정보에 안 잡혀 이름만 등록된 가맹점 카드 */
function manualStoreCardHtml(store, index) {
  const name = storeDisplayName(store);
  return `
    <article class="store-card manual" data-store="${esc(storeKeyOf(store))}">
      <div class="store-head">
        <span class="store-emoji" aria-hidden="true">🎫</span>
        <div>
          <h2 class="store-name">${esc(name)}</h2>
          <p class="store-cat">직접 등록한 가맹점 · 주변 상권정보에 없음</p>
        </div>
      </div>
      <div class="store-line">
        <span class="store-dist store-dist-unknown">거리 미확인</span>
        <span class="badge-sikdae">🎫 식권대장</span>
        ${storeBadgesHtml(store)}
      </div>
      <p class="store-hint"><b>예상 메뉴</b> 업종 정보가 없어 메뉴는 알 수 없어요 <span>· 가맹점 이름만 등록된 곳이라 지도에서 한 번 확인해 주세요</span></p>
      <div class="store-links">
        <a class="map-link kakao" href="${kakaoUrl(store)}" target="_blank" rel="noopener noreferrer">카카오맵</a>
        <a class="map-link naver" href="${naverUrl(store)}" target="_blank" rel="noopener noreferrer">네이버지도</a>
      </div>
      <div class="store-card-foot">${storePillsHtml(store, index)}
      </div>
    </article>`;
}

function renderStoreResult() {
  if (gachaActive) return;
  state.storeLastEmpty = '';
  if (!state.storePicks.length) { renderStoreIntro(); return; }
  const cards = state.storePicks.map((s, i) => storeCardHtml(s, i)).join('');
  const filterNote = [
    TIME_LABEL[state.time] + ' 기준',
    '업종 기준 추정',
    state.sikdaeOnly ? '🎫 식권대장만' : '',
    state.roomOnly ? '🚪 룸만' : '',
    state.mood !== 'all' ? MOOD_LABEL[state.mood] : '',
  ].filter(Boolean).join(' · ');
  const timeWord = state.time === 'lunch' ? '점심' : state.time === 'dinner' ? '저녁' : '';
  const title = state.mode === 'one'
    ? (timeWord ? `오늘의 ${timeWord} 식당` : '오늘의 식당')
    : `주변 식당 후보 ${state.storePicks.length}곳`;
  const head = `
    <div class="result-head">
      <h2 class="result-title">${title}</h2>
      <span class="result-note">${esc(state.location.label)} · 도보 ${state.walk}분 · ${esc(filterNote)}</span>
    </div>`;
  const vetoCount = state.vetoedStores.size;
  const actions = `
    <div class="result-actions">
      <button type="button" class="chip-btn" data-act="veto-store">🚫 이 식당 빼고 다시</button>
      <button type="button" class="chip-btn" data-act="share">📋 단톡방 공유 복사</button>
      <button type="button" class="chip-btn" data-act="cafe">☕ 식후 카페 찾기</button>
      ${vetoCount ? `<span class="veto-note">이번에 뺀 식당 ${vetoCount}곳 · <button type="button" data-act="reset-store-veto">초기화</button></span>` : ''}
    </div>`;

  if (state.mode === 'one') {
    $('#result').innerHTML = `<div class="single-wrap">${head}<div class="cards one">${cards}</div>${actions}</div>`;
  } else {
    $('#result').innerHTML = `${head}<div class="cards three">${cards}</div>${actions}`;
  }
  updateStorePoolCount();
  refreshMiniMap();
}

/* ══════════════════════════════════════════════
   ✨ 뽑기 가챠 연출
   ══════════════════════════════════════════════ */
function reduceMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
let gachaToken = 0;
let gachaTimers = [];
let gachaActive = false;

function clearGachaTimers() {
  gachaTimers.forEach(t => clearTimeout(t));
  gachaTimers = [];
}
/* 연타·필터 변경 시 진행 중인 연출을 깔끔히 정리한다. */
function cancelGacha() {
  gachaToken += 1;
  clearGachaTimers();
  gachaActive = false;
}
function afterGachaTimer(token, ms, fn) {
  gachaTimers.push(setTimeout(() => {
    if (token !== gachaToken) return;
    fn();
  }, ms));
}
function gachaBallsHtml() {
  const colors = ['#ff6b35', '#60a5fa', '#fbbf24', '#34d399', '#fb7185', '#c084fc', '#38bdf8', '#f59e0b', '#a78bfa', '#34d399'];
  const spots = [
    [12, 96, -18], [38, 112, 12], [34, 82, -6], [64, 102, 22], [68, 72, -12],
    [92, 90, 8], [92, 60, -22], [118, 82, 16], [116, 110, -8], [54, 48, 10],
  ];
  return spots.map(([x, y, r], i) =>
    `<span class="gz-ball" style="--x:${x}px;--y:${y}px;--c:${colors[i % colors.length]};--r:${r}deg"></span>`).join('');
}
function gachaStageHtml(count) {
  const three = count >= 3;
  const sparks = [[-58, -46], [56, -50], [-66, 8], [64, 4], [-32, 56], [36, 60]]
    .map(([dx, dy]) => `<span class="gz-spark" style="--dx:${dx}px;--dy:${dy}px"></span>`).join('');
  return `
    <div class="gacha-stage" id="gachaStage" aria-hidden="true">
      <div class="gz-machine">
        <div class="gz-dome">${gachaBallsHtml()}</div>
        <div class="gz-collar"></div>
        <div class="gz-base">
          <span class="gz-slot">뽑 기</span>
          <span class="gz-knob"></span>
          <span class="gz-coin"></span>
          <span class="gz-tray"></span>
        </div>
        <div class="gz-legs"><i></i><i></i></div>
      </div>
      <div class="gz-drop">
        <div class="gz-burst"></div>
        <div class="gz-capsule"><span class="gz-half top"></span><span class="gz-half bottom"></span></div>
        ${sparks}
      </div>
      <p class="gz-caption" id="gachaCaption">${three ? '캡슐 3개를 뽑는 중' : '캡슐을 뽑는 중'}<b>…</b></p>
    </div>`;
}
function revealFx() {
  const result = $('#result');
  if (!result) return;
  result.classList.add('reveal-in');
  const glow = document.createElement('div');
  glow.className = 'reveal-glow';
  glow.setAttribute('aria-hidden', 'true');
  result.prepend(glow);
  setTimeout(() => { glow.remove(); }, 1300);
  setTimeout(() => result.classList.remove('reveal-in'), 1000);
}
/* 뽑기 결과를 캡슐 연출 뒤에 보여준다. 연타·모션 최소화 환경을 모두 고려. */
function revealWithGacha(count, renderFn) {
  cancelGacha();
  const token = gachaToken;
  if (reduceMotion()) {
    gachaActive = false;
    renderFn();
    return;
  }
  gachaActive = true;
  const result = $('#result');
  if (!result) { gachaActive = false; renderFn(); return; }
  const mapCard = $('#miniMapCard');
  if (mapCard) mapCard.hidden = true;   // 연출 중에는 이전 지도를 감춘다
  result.innerHTML = gachaStageHtml(count);
  const stage = $('#gachaStage');
  const cap = $('#gachaCaption');
  const setStage = (cls) => {
    if (!stage) return;
    stage.classList.remove('st-shake', 'st-drop', 'st-burst');
    if (cls) stage.classList.add(cls);
  };
  afterGachaTimer(token, 30, () => {
    setStage('st-shake');
    if (cap) cap.innerHTML = `${count >= 3 ? '캡슐 3개를' : '캡슐을'} 흔드는 중<b>…</b>`;
  });
  afterGachaTimer(token, 400, () => {
    setStage('st-drop');
    if (cap) cap.innerHTML = '캡슐이 나왔어요<b>!</b>';
  });
  afterGachaTimer(token, 800, () => {
    setStage('st-burst');
    if (cap) cap.innerHTML = '짠<b>!</b>';
  });
  afterGachaTimer(token, 1080, () => {
    if (token !== gachaToken) return;
    gachaActive = false;
    renderFn();
    revealFx();
  });
}

/* ══════════════════════════════════════════════
   🗺️ 미니 지도 — OpenFreeMap Positron + MapLibre GL (키·가입 없음)
   ══════════════════════════════════════════════ */
const MAPLIBRE_URL = 'https://unpkg.com/maplibre-gl@4.7.1/dist/';
const miniMap = {
  map: null,
  ready: false,
  loading: null,
  failed: false,
  markers: [],
  me: null,
  lib: null,
};

function loadMapLib() {
  if (window.maplibregl) return Promise.resolve();
  if (miniMap.lib) return miniMap.lib;
  miniMap.lib = new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-maplibre]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = MAPLIBRE_URL + 'maplibre-gl.css';
      link.dataset.maplibre = '1';
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = MAPLIBRE_URL + 'maplibre-gl.js';
    script.async = true;
    script.onload = () => (window.maplibregl ? resolve() : reject(new Error('maplibregl unavailable')));
    script.onerror = () => reject(new Error('maplibregl load failed'));
    document.head.appendChild(script);
  }).catch((err) => {
    miniMap.failed = true;
    console.warn('미니 지도를 불러오지 못했어요:', err && err.message ? err.message : err);
    throw err;
  });
  return miniMap.lib;
}

/* 반경 원 GeoJSON */
function circleGeo(center, radius, steps = 72) {
  const [lng, lat] = center;
  const R = 6378137, d = radius / R, lat0 = lat * Math.PI / 180;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const b = -Math.PI + 2 * Math.PI * i / steps;
    const la = Math.asin(Math.sin(lat0) * Math.cos(d) + Math.cos(lat0) * Math.sin(d) * Math.cos(b));
    const lo = lng * Math.PI / 180 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat0),
      Math.cos(d) - Math.sin(lat0) * Math.sin(la));
    pts.push([lo * 180 / Math.PI, la * 180 / Math.PI]);
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] } };
}

function mapPointOfStore(store, index, opts = {}) {
  const sector = storeSectorOf(store);
  return {
    key: storeKeyOf(store),
    name: storeDisplayName(store),
    short: store.name || storeDisplayName(store),
    lat: store.lat,
    lon: store.lon,
    dist: store.dist,
    cat: [store.mcls, store.sub].filter(Boolean).join(' · ') || '음식점',
    emoji: SECTOR_EMOJI[sector] || '🏪',
    rank: index + 1,
    win: index === 0,
    note: opts.menu ? `‘${opts.menu}’ 추천` : '',
  };
}

/* 지도에 올릴 좌표: 주변 식당 기준은 뽑힌 식당, 메뉴 기준은 그 메뉴의 주변 식당. */
function mapPointsForResult() {
  if (state.source === 'store') {
    if (!state.storePicks.length) return [];
    return state.storePicks
      .filter(s => s && isFinite(s.lat) && isFinite(s.lon))
      .map((s, i) => mapPointOfStore(s, i));
  }
  if (!state.picks.length || state.storesStatus !== 'ready') return [];
  const limit = state.picks.length === 1 ? 3 : 1;
  const out = [];
  const seen = new Set();
  state.picks.forEach((menu) => {
    const { items } = placesForMenu(menu, limit);
    items.forEach((s) => {
      if (!isFinite(s.lat) || !isFinite(s.lon)) return;
      const key = storeKeyOf(s);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(mapPointOfStore(s, out.length, { menu: state.picks.length > 1 ? menu.name : '' }));
    });
  });
  return out.slice(0, 3);
}

function updateMiniMapChips(points) {
  const chip = $('#mmChip');
  if (chip) chip.textContent = `📍 ${state.location.label} · 도보 ${state.walk}분 · ${points.length}곳`;
  const legend = $('#mmLegend');
  if (legend) legend.textContent = `도보 ${state.walk}분 · ${state.radius}m`;
}

function ensureMiniMap() {
  if (miniMap.map && miniMap.ready) return Promise.resolve();
  if (miniMap.failed) return Promise.reject(new Error('mini map unavailable'));
  return loadMapLib().then(() => new Promise((resolve, reject) => {
    const map = miniMap.map;
    if (map) {
      if (miniMap.ready) { resolve(); return; }
      map.once('load', () => resolve());
      return;
    }
    try {
      miniMap.map = new maplibregl.Map({
        container: 'miniMap',
        style: 'https://tiles.openfreemap.org/styles/positron',
        center: [state.location.lon, state.location.lat],
        zoom: 15,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchZoomRotate: false,
      });
    } catch (err) {
      miniMap.failed = true;
      reject(err);
      return;
    }
    const map2 = miniMap.map;
    map2.scrollZoom.disable();
    map2.on('load', () => {
      miniMap.ready = true;
      map2.addSource('mm-radius', { type: 'geojson', data: circleGeo([state.location.lon, state.location.lat], state.radius) });
      map2.addLayer({
        id: 'mm-radius-fill', type: 'fill', source: 'mm-radius',
        paint: { 'fill-color': '#7cb6ff', 'fill-opacity': 0.06 },
      });
      map2.addLayer({
        id: 'mm-radius-line', type: 'line', source: 'mm-radius',
        paint: { 'line-color': '#7cb6ff', 'line-width': 1.6, 'line-opacity': 0.9, 'line-dasharray': [2, 2] },
      });
      resolve();
    });
    map2.on('moveend', () => layoutMiniMapPins());
  }));
}

function fitMiniMap(center, points) {
  const map = miniMap.map;
  if (!map) return;
  /* 내 위치·도보 반경 원·뽑힌 식당이 모두 들어오도록 맞춘다. */
  let west = center[0], east = center[0], south = center[1], north = center[1];
  circleGeo(center, state.radius).geometry.coordinates[0].forEach(([lo, la]) => {
    west = Math.min(west, lo); east = Math.max(east, lo);
    south = Math.min(south, la); north = Math.max(north, la);
  });
  points.forEach((p) => {
    west = Math.min(west, p.lon); east = Math.max(east, p.lon);
    south = Math.min(south, p.lat); north = Math.max(north, p.lat);
  });
  const bounds = new maplibregl.LngLatBounds([west, south], [east, north]);
  const run = () => {
    map.fitBounds(bounds, {
      padding: { top: 56, bottom: 40, left: 30, right: 30 },
      maxZoom: 16.2,
      duration: reduceMotion() ? 0 : 520,
      essential: true,
    });
  };
  if (miniMap.ready) run();
  else map.once('load', run);
}

function drawMiniMapPoints(points) {
  const map = miniMap.map;
  if (!map || !miniMap.ready) return;
  miniMap.markers.forEach(m => m.marker.remove());
  miniMap.markers = [];
  if (miniMap.me) { miniMap.me.remove(); miniMap.me = null; }

  const center = [state.location.lon, state.location.lat];
  const ring = map.getSource('mm-radius');
  if (ring) ring.setData(circleGeo(center, state.radius));

  const meEl = document.createElement('div');
  meEl.className = 'mm-me';
  meEl.style.zIndex = '2';
  meEl.innerHTML = '<span class="mm-pulse"></span><span class="mm-dot"></span>';
  miniMap.me = new maplibregl.Marker({ element: meEl, anchor: 'center' }).setLngLat(center).addTo(map);

  points.forEach((p, i) => {
    const el = document.createElement('div');
    el.className = 'mm-pin-el';
    el.style.zIndex = String(5 - i);
    el.innerHTML = `<button type="button" class="mm-pin${p.win ? ' win' : ''}" aria-label="${esc(p.name)} 지도에서 보기">
        <span class="mm-pe">${p.emoji}</span><span class="mm-pname">${esc(p.short || p.name)}</span><span class="mm-rank">${p.rank}</span>
      </button>`;
    const popupHtml = `<div class="mm-pop-name">${p.emoji} ${esc(p.name)}</div>
      <div class="mm-pop-sub">${esc(p.cat)}<br>${fmtDist(p.dist)} · 도보 ${walkMin(p.dist)}분${p.note ? '<br>' + esc(p.note) : ''}</div>`;
    const popup = new maplibregl.Popup({
      offset: 65, closeButton: false, closeOnClick: false, maxWidth: '230px',
    }).setHTML(popupHtml);
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([p.lon, p.lat]).setPopup(popup).addTo(map);
    miniMap.markers.push({ key: p.key, lat: p.lat, lon: p.lon, marker, el, popup });
  });

  fitMiniMap(center, points);
  layoutMiniMapPins();
}

/* 핀 라벨이 서로 겹치지 않도록 화면 좌표 기준으로 위·아래에 배치한다. */
function layoutMiniMapPins() {
  const map = miniMap.map;
  if (!map || !miniMap.ready || !miniMap.markers.length) return;
  const chh = map.getContainer().clientHeight;
  const me = map.project([state.location.lon, state.location.lat]);
  const placed = [{ x0: me.x - 10, x1: me.x + 10, y0: me.y - 10, y1: me.y + 10 }];
  const H = 30;
  const cands = [-41, 11, -78, 48, -115, 82, -152, 119];
  const overlapArea = (a, b) => {
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 2;
    const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 2;
    return Math.max(0, w) * Math.max(0, h);
  };
  miniMap.markers.forEach((m) => {
    const label = m.el.querySelector('.mm-pin');
    if (!label) return;
    const w = Math.min(170, label.offsetWidth || 120);
    const pt = map.project([m.lon, m.lat]);
    let off = cands[0];
    let bestScore = Infinity;
    for (const c of cands) {
      const box = { x0: pt.x - w / 2, x1: pt.x + w / 2, y0: pt.y + c, y1: pt.y + c + H };
      let score = placed.reduce((sum, r) => sum + overlapArea(box, r), 0);
      if (box.y0 < 46) score += (46 - box.y0) * w;
      if (box.y1 > chh - 36) score += (box.y1 - (chh - 36)) * w;
      if (score < bestScore) { bestScore = score; off = c; }
      if (score === 0) break;
    }
    const box = { x0: pt.x - w / 2, x1: pt.x + w / 2, y0: pt.y + off, y1: pt.y + off + H };
    placed.push(box);
    label.style.bottom = 'auto';
    label.style.top = off + 'px';
    m.el.classList.toggle('below', off > 0);
    m.el.classList.toggle('far', Math.abs(off) >= 70);
    m.el.style.setProperty('--lead', Math.max(12, Math.abs(off) - H + 11) + 'px');
    m.popup.setOffset(off < 0 ? Math.abs(off) + 24 : -(Math.abs(off) + 24));
  });
}

/* 결과가 바뀔 때마다 미니 지도를 갱신한다. 좌표가 없으면 숨긴다. */
function refreshMiniMap() {
  if (gachaActive) return;
  const card = $('#miniMapCard');
  if (!card) return;
  const points = mapPointsForResult();
  if (!points.length) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  updateMiniMapChips(points);
  ensureMiniMap()
    .then(() => {
      if (miniMap.map) miniMap.map.resize();
      drawMiniMapPoints(points);
    })
    .catch((err) => {
      console.warn('미니 지도를 그리지 못했어요:', err && err.message ? err.message : err);
      card.hidden = true;
    });
}

function focusStoreOnMap(key) {
  const map = miniMap.map;
  if (!map || !miniMap.ready) return;
  const hit = miniMap.markers.find(m => m.key === key);
  if (!hit) return;
  const targetZoom = Math.max(map.getZoom(), 16);
  if (reduceMotion()) map.jumpTo({ center: [hit.lon, hit.lat], zoom: targetZoom });
  else map.easeTo({ center: [hit.lon, hit.lat], zoom: targetZoom, duration: 450 });
  hit.marker.togglePopup();
  const card = $('#miniMapCard');
  if (card && !card.hidden) {
    const rect = card.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' });
    }
  }
}

function toggleMiniMapSize() {
  const card = $('#miniMapCard');
  if (!card) return;
  card.classList.toggle('expanded');
  const on = card.classList.contains('expanded');
  const btn = $('#mmExpand');
  if (btn) {
    btn.textContent = on ? '접기 ↘' : '크게 보기 ↗';
    btn.setAttribute('aria-pressed', String(on));
  }
  setTimeout(() => { if (miniMap.map) miniMap.map.resize(); }, 300);
}

/* ── 뽑기 ─────────────────────────────────── */
function draw(count) {
  state.pickCount = count;
  syncPickButtons();
  const base = buildPool();
  if (!base.length) { renderEmptyPool('filters'); return; }

  let list = base.filter(m => !state.vetoed.has(m.name));
  if (!list.length) { renderEmptyPool('veto'); return; }

  let note = '';
  if (state.skipRecent) {
    const recent = recentNameSet(RECENT_KEEP_DAYS);
    const fresh = list.filter(m => !recent.has(m.name));
    if (fresh.length) list = fresh;
    else note = '최근 먹은 메뉴까지 포함했어요';
  }

  const picked = shuffle(list.slice()).slice(0, Math.min(count, list.length));
  if (picked.length < count) note = `조건에 맞는 메뉴가 ${picked.length}개뿐이에요`;

  state.picks = picked;
  state.mode = count === 1 ? 'one' : 'three';
  state.drawNote = note;
  if (count === 1) recordEaten(picked[0]);

  revealWithGacha(count, () => { renderResult(); });
  ensureStores();
}

function vetoAndRedraw() {
  if (!state.picks.length) return;
  state.picks.forEach(m => state.vetoed.add(m.name));
  draw(state.mode === 'three' ? 3 : 1);
}

/* ── 뽑기: 주변 식당 ───────────────────────── */
function recentStoreKeySet(days) {
  const from = Date.now() - days * DAY_MS;
  return new Set(state.recentStores.filter(r => r.at >= from).map(r => r.id));
}
function recordStorePicks(stores) {
  const now = Date.now();
  const keys = new Set(stores.map(storeKeyOf));
  state.recentStores = stores.map(s => ({ id: storeKeyOf(s), name: storeDisplayName(s), at: now }))
    .concat(state.recentStores.filter(r => !keys.has(r.id)))
    .slice(0, 40);
  lsSet(LS.recentStores, state.recentStores);
}
function renderEmptyStorePool(kind) {
  const conf = {
    veto: {
      emoji: '🙅',
      title: '뺀 식당이 너무 많아요',
      desc: '이번에 제외한 식당을 되돌리면 다시 뽑을 수 있어요.',
      act: 'reset-store-veto',
      label: '제외 초기화',
    },
    none: {
      emoji: '🏪',
      title: '반경 안에서 음식점을 찾지 못했어요',
      desc: '도보 시간을 늘리거나 위치를 바꿔 보세요.',
      act: 'retry-stores',
      label: '다시 시도',
    },
    sector: {
      emoji: '🏪',
      title: '이 업종 식당이 반경 안에 없어요',
      desc: '업종을 전체로 바꾸거나 도보 시간을 늘려 보세요.',
      act: 'reset-sector',
      label: '업종 전체로',
    },
    sikdae: {
      emoji: '🎫',
      title: '이 업종엔 식권대장 가맹점이 없어요',
      desc: '업종을 전체로 바꾸거나, 🎫 관리에서 가맹점을 더 등록해 보세요.',
      act: 'reset-sector',
      label: '업종 전체로',
    },
    sikdaeNone: {
      emoji: '🎫',
      title: '아직 등록한 식권대장 가맹점이 없어요',
      desc: '주변 식당을 원터치로 체크하거나 가맹점 목록을 통째로 붙여넣으면 ‘식권대장만’으로 뽑을 수 있어요.',
      act: 'open-sikdae',
      label: '🎫 가맹점 등록하기',
    },
    time: {
      emoji: '🌙',
      title: '지금 시간대에 뽑을 식당이 없어요',
      desc: '🌞 점심에는 저녁 위주 업종(구이·곱창·횟집 등)이 기본으로 빠져요. 🌙 저녁·전체로 바꾸거나 카드에서 🌞 점심도 해요로 예외를 두면 나와요.',
      act: 'reset-time',
      label: '시간대 전체로',
    },
    meta: {
      emoji: '🚪',
      title: '조건에 맞는 기록이 아직 없어요',
      desc: state.roomOnly && state.mood === 'all'
        ? '아직 🚪 룸 있음으로 체크한 식당이 없어요. 카드에서 먼저 체크해 보세요.'
        : state.mood === 'quiet'
          ? '아직 🤫 조용으로 기록한 식당이 없어요. 카드에서 먼저 🤫 조용을 눌러 기록해 보세요.'
          : state.mood === 'lively'
            ? '아직 🗣️ 시끌벅적으로 기록한 식당이 없어요. 카드에서 먼저 🗣️ 시끌을 눌러 기록해 보세요.'
            : '아직 🚪 룸·분위기를 기록한 식당이 없어요. 카드에서 먼저 체크해 보세요.',
      act: 'reset-meta',
      label: '조건 해제',
    },
  }[kind] || {};
  state.storePicks = [];
  state.mode = 'intro';
  state.storeLastEmpty = kind;
  $('#result').innerHTML = `
    <div class="empty-card">
      <div class="empty-emoji">${conf.emoji || '🏪'}</div>
      <h2>${esc(conf.title || '뽑을 식당이 없어요')}</h2>
      <p>${esc(conf.desc || '')}</p>
      <button type="button" class="btn small" data-act="${conf.act || 'retry-stores'}">${esc(conf.label || '다시 시도')}</button>
    </div>`;
  updateStorePoolCount();
  refreshMiniMap();
}
/* ⭐ 단골 5배 · 300m 이내 1.5배 · 500m 이내 1.2배 · 🎫 식권대장(필터 OFF) 1.3배 */
function storeDistanceWeight(store) {
  if (store.dist == null || !isFinite(store.dist)) return 1;
  if (store.dist <= 300) return 1.5;
  if (store.dist <= 500) return 1.2;
  return 1;
}
function storeWeight(store) {
  let w = storeDistanceWeight(store);
  if (isFavorite(store)) w *= 5;
  if (!state.sikdaeOnly && storeIsSikdae(store)) w *= 1.3;
  w *= lunchPopularWeight(store);
  return w;
}
/* 뽑은 카드가 지금 필터(시간대·룸·분위기)에서 빠지면 결과에서도 걷어낸다. */
function pruneStorePicks() {
  if (!state.storePicks.length) { updateStorePoolCount(); return; }
  const keys = new Set(storePool().map(storeKeyOf));
  const kept = state.storePicks.filter(s => keys.has(storeKeyOf(s)));
  if (!kept.length) {
    state.storePicks = [];
    state.mode = 'intro';
    renderStoreIntro();
    updateStorePoolCount();
    return;
  }
  state.storePicks = kept;
  state.mode = kept.length === 1 ? 'one' : 'three';
  renderStoreResult();
}
function afterRecordChange() {
  updateStorePoolCount();
  renderRoomMoodChips();
  pruneStorePicks();
  const dlg = $('#sikdaeDialog');
  if (dlg && dlg.open) { renderSikdaeSummary(); renderRecordList(); }
}

function drawStores(count) {
  state.pickCount = count;
  syncPickButtons();

  if (state.storesStatus !== 'ready') {
    state.storePending = count;
    state.storePicks = [];
    state.mode = 'intro';
    renderStoreIntro();
    if (state.storesStatus !== 'error') ensureStores();
    return;
  }
  state.storePending = 0;

  if (state.sikdaeOnly && !state.sikdae.length) { renderEmptyStorePool('sikdaeNone'); return; }

  const base = storePool();
  if (!base.length) {
    if (state.sikdaeOnly && !state.sikdae.length) { renderEmptyStorePool('sikdaeNone'); return; }
    const pre = storeBasePool();
    if (!pre.length) {
      renderEmptyStorePool(state.sikdaeOnly ? 'sikdae' : (state.foodStores.length ? 'sector' : 'none'));
      return;
    }
    renderEmptyStorePool(pre.some(storePassesTime) ? 'meta' : 'time');
    return;
  }

  let list = base.filter(s => !state.vetoedStores.has(storeKeyOf(s)));
  if (!list.length) { renderEmptyStorePool('veto'); return; }

  let note = '';
  if (state.skipRecentStores) {
    const recent = recentStoreKeySet(RECENT_KEEP_DAYS);
    const fresh = list.filter(s => !recent.has(storeKeyOf(s)));
    if (fresh.length) list = fresh;
    else note = '최근 뽑힌 식당까지 포함했어요';
  }

  const picked = weightedPick(list, count, storeWeight);
  if (picked.length < count) note = `조건에 맞는 식당이 ${picked.length}곳뿐이에요`;

  state.storePicks = picked;
  state.mode = count === 1 ? 'one' : 'three';
  state.drawNote = note;
  recordStorePicks(picked);
  revealWithGacha(count, () => { renderStoreResult(); });
}
function vetoStoresAndRedraw() {
  if (!state.storePicks.length) return;
  state.storePicks.forEach(s => state.vetoedStores.add(storeKeyOf(s)));
  drawStores(state.mode === 'three' ? 3 : 1);
}

/* ── 식권대장 가맹점 ───────────────────────── */
function sikNorm(str) {
  return String(str == null ? '' : str).toLowerCase().replace(/[\s\u00a0]+/g, '');
}
/* 공백·대소문자를 무시하고 부분일치로 같은 가게인지 본다. */
function sikNameMatch(a, b) {
  const na = sikNorm(a);
  const nb = sikNorm(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}
function findSikEntry(name) {
  const key = sikNorm(name);
  return state.sikdae.find(e => sikNorm(e.name) === key) || null;
}
function isSikdaeName(name) {
  const norm = sikNorm(name);
  if (!norm) return false;
  return state.sikdae.some(e => (e.strict ? sikNorm(e.name) === norm : sikNameMatch(e.name, name)));
}
/* 등록 항목과 상권정보 식당이 같은 곳인지. 직접 체크한 항목은 상호가 정확히 같아야 한다. */
function sikEntryMatchesStore(entry, store) {
  const storeName = storeDisplayName(store);
  if (entry.strict) return sikNorm(entry.name) === sikNorm(storeName);
  return sikNameMatch(entry.name, storeName);
}
function storeIsSikdae(store) {
  return !!store && isSikdaeName(storeDisplayName(store));
}
function saveSikdae() { lsSet(LS.sikdae, state.sikdae); }
function addSikdaeNames(names, strict = false) {
  const added = [];
  let dup = 0;
  for (const raw of names) {
    const name = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!name) continue;
    if (findSikEntry(name)) {
      dup++;
      const existing = findSikEntry(name);
      if (strict && existing && !existing.strict) { existing.strict = true; saveSikdae(); }
      continue;
    }
    state.sikdae.push(strict ? { name, at: Date.now(), strict: true } : { name, at: Date.now() });
    added.push(name);
  }
  if (added.length) saveSikdae();
  return { added, dup };
}
/* 상호가 정확히 같은 항목을 먼저 지우고, 없으면 부분일치로 지운다. */
function removeSikdaeMatching(name) {
  const before = state.sikdae.length;
  const key = sikNorm(name);
  let next = state.sikdae.filter(e => sikNorm(e.name) !== key);
  if (next.length === before) next = state.sikdae.filter(e => !sikNameMatch(e.name, name));
  state.sikdae = next;
  if (state.sikdae.length !== before) saveSikdae();
  return before - state.sikdae.length;
}
/* 상권정보 API에 안 잡혀 이름만 등록된 가맹점은 뽑기 후보로 따로 만든다. */
function sikdaeManualStores() {
  const nearby = uniqueFoodStores();
  const out = [];
  const seen = new Set();
  for (const entry of state.sikdae) {
    if (nearby.some(s => sikEntryMatchesStore(entry, s))) continue;
    const key = sikNorm(entry.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: 'sikdae:' + key, name: entry.name, branch: '',
      mcls: '', sub: '', addr: '',
      lat: null, lon: null, dist: null, manual: true,
    });
  }
  return out;
}
function sikdaeMatchCount() {
  return uniqueFoodStores().filter(storeIsSikdae).length;
}
function updateSikdaeUI() {
  const chip = $('#sikdaeToggle');
  if (!chip) return;
  chip.setAttribute('aria-pressed', String(state.sikdaeOnly));
  const badge = $('#sikdaeCount');
  if (!badge) return;
  let text = `등록 ${state.sikdae.length}`;
  let matched = 0;
  let zero = false;
  if (state.storesStatus === 'loading') {
    text = '매칭 …';
  } else if (state.storesStatus === 'ready') {
    matched = sikdaeMatchCount();
    text = `매칭 ${matched}`;
    zero = matched === 0;
  }
  badge.textContent = text;
  badge.classList.toggle('zero', zero);
  chip.title = `등록 ${state.sikdae.length}개 · 주변 매칭 ${state.storesStatus === 'ready' ? matched + '곳' : '확인 중'}`;
}
function refreshSikdaeUI(options = {}) {
  updateSikdaeUI();
  updateStorePoolCount();
  // ‘가맹점 없음’ 안내를 보던 중에 등록되면 바로 뽑기 안내로 바꿔 준다.
  if (state.source === 'store' && state.storeLastEmpty === 'sikdaeNone' && state.sikdae.length) {
    renderStoreIntro();
  }
  const dialog = $('#sikdaeDialog');
  if (dialog && dialog.open) {
    renderSikdaeSummary();
    if (!options.keepStoreList) renderSikdaeStoreList();
    renderSikdaeList();
    renderRecordList();
  }
}
function setSikdaeOnly(on) {
  state.sikdaeOnly = !!on;
  state.vetoedStores.clear();
  saveSettings();
  updateSikdaeUI();
  updateStorePoolCount();
  if (state.source !== 'store') return;
  state.storePicks = [];
  state.storePending = 0;
  state.mode = 'intro';
  if (state.sikdaeOnly && !state.sikdae.length) {
    renderEmptyStorePool('sikdaeNone');
    toast('먼저 식권대장 가맹점을 등록해 주세요');
    return;
  }
  if (state.sikdaeOnly && state.storesStatus !== 'ready') {
    renderStoreIntro();
    if (state.storesStatus !== 'error') ensureStores();
    return;
  }
  renderStoreIntro();
}
function renderSikdaeSummary() {
  const total = $('#sikdaeTotal');
  if (total) total.textContent = state.sikdae.length;
  const fav = $('#favTotal');
  if (fav) fav.textContent = Object.keys(state.favorites).length;
  const rec = $('#recSummary');
  if (rec) {
    const rooms = Object.values(state.meta).filter(m => m && m.room).length;
    const exceptions = Object.values(state.timeOverride).filter(v => v === 'lunchAlso' || v === 'dinnerOnly').length;
    rec.textContent = `🏷️ 룸·분위기 ${Object.keys(state.meta).length} · 🕒 예외 ${exceptions}`;
    rec.title = `🚪 룸 있음 ${rooms}곳 · 🕒 시간대 예외 ${exceptions}곳`;
  }
  const sub = $('#sikdaeMatchSummary');
  if (!sub) return;
  if (state.storesStatus === 'ready') {
    const matched = sikdaeMatchCount();
    const manual = sikdaeManualStores().length;
    sub.textContent = `주변 매칭 ${matched}곳` + (manual ? ` · 주변에 없는 등록 ${manual}곳` : '');
  } else if (state.storesStatus === 'loading') {
    sub.textContent = '주변 식당 불러오는 중…';
  } else if (state.storesStatus === 'error') {
    sub.textContent = '주변 식당 정보를 못 불러왔어요';
  } else {
    sub.textContent = '주변 식당 정보 없음';
  }
}
function renderSikdaeStoreList() {
  const wrap = $('#sikdaeStoreList');
  if (!wrap) return;
  if (state.storesStatus === 'loading') {
    wrap.innerHTML = `<p class="store-status">주변 식당 불러오는 중… ${state.loadedCount ? state.loadedCount.toLocaleString('ko-KR') + '곳 확인' : ''}</p>`;
    return;
  }
  if (state.storesStatus === 'error') {
    wrap.innerHTML = '<p class="store-status error">주변 식당을 못 불러왔어요. <button type="button" class="text-btn" data-sik-act="retry">다시 시도</button></p>';
    return;
  }
  if (state.storesStatus !== 'ready') {
    wrap.innerHTML = '<p class="store-status">주변 식당 정보를 기다리는 중이에요.</p>';
    return;
  }

  const input = $('#sikdaeSearch');
  const q = sikNorm(input ? input.value : '');
  let list = uniqueFoodStores().slice();
  list.sort((a, b) => {
    const ra = storeIsSikdae(a) ? 0 : 1;
    const rb = storeIsSikdae(b) ? 0 : 1;
    return ra - rb || a.dist - b.dist;
  });
  if (q) {
    list = list.filter(s =>
      sikNorm(storeDisplayName(s)).includes(q) || sikNorm([s.mcls, s.sub].join(' ')).includes(q));
  }
  if (!list.length) {
    wrap.classList.remove('is-scrollable');
    wrap.innerHTML = `<p class="search-empty">${q ? '검색 결과가 없어요. 다른 이름으로 찾아보세요.' : '반경 안에 주변 식당이 없어요.'}</p>`;
    return;
  }
  const LIMIT = 120;
  const rows = list.slice(0, LIMIT).map((s) => {
    const name = storeDisplayName(s);
    const on = storeIsSikdae(s);
    const meta = [SECTOR_LABEL[storeSectorOf(s)] || s.mcls, s.sub, `${Math.round(s.dist)}m`]
      .filter(Boolean).join(' · ');
    return `<label class="sikdae-row">
      <span class="sikdae-row-main">
        <span class="sikdae-row-name">${esc(name)}</span>
        <span class="sikdae-row-meta">${esc(meta)}</span>
      </span>
      <span class="switch">
        <input type="checkbox" data-sik-name="${esc(name)}" ${on ? 'checked' : ''}>
        <span class="switch-track" aria-hidden="true"></span>
      </span>
    </label>`;
  }).join('');
  const more = list.length > LIMIT
    ? `<p class="search-empty">${list.length.toLocaleString('ko-KR')}곳 중 ${LIMIT}곳만 보여요. 검색으로 좁혀 보세요.</p>`
    : '';
  wrap.innerHTML = rows + more;
  wrap.classList.toggle('is-scrollable', wrap.scrollHeight > wrap.clientHeight + 2);
}
function renderSikdaeList() {
  const ul = $('#sikdaeList');
  if (!ul) return;
  const count = $('#sikdaeListCount');
  if (count) count.textContent = state.sikdae.length;
  if (!state.sikdae.length) {
    ul.innerHTML = '<li><span class="mi-meta">아직 등록한 가맹점이 없어요. 주변 식당을 체크하거나 목록을 붙여넣어 보세요.</span></li>';
    return;
  }
  const nearby = state.storesStatus === 'ready' ? uniqueFoodStores() : [];
  ul.innerHTML = state.sikdae.map((entry) => {
    let meta = '직접 등록';
    if (nearby.length) {
      const hit = nearby.filter(s => sikEntryMatchesStore(entry, s)).length;
      meta = hit ? `주변 매칭 ${hit}곳` : '주변에 없음 · 직접 후보';
    }
    return `<li>
      <span class="mi-main">${esc(entry.name)} <span class="mi-meta">${esc(meta)}</span></span>
      <button type="button" class="mi-btn" data-sik-del="${esc(entry.name)}">삭제</button>
    </li>`;
  }).join('');
}
/* ── 내 기록 탭: 단골 · 룸 · 분위기 · 시간대 예외 ── */
function recordNameOf(key) {
  const hit = state.foodStores.find(s => storeKeyOf(s) === key);
  if (hit) return storeDisplayName(hit);
  const recent = state.recentStores.find(r => r.id === key);
  return recent ? recent.name : '';
}
function recordEntries() {
  const map = new Map();
  const touch = (key, name) => {
    if (!map.has(key)) {
      const resolved = (name && String(name).trim()) || recordNameOf(key) || key;
      map.set(key, { key, name: resolved, tags: [] });
    }
    return map.get(key);
  };
  Object.keys(state.favorites).forEach((key) => {
    const v = state.favorites[key] || {};
    touch(key, v.name).tags.push('fav');
  });
  Object.keys(state.meta).forEach((key) => {
    const v = state.meta[key] || {};
    const entry = touch(key, v.name);
    if (v.room) entry.tags.push('room');
    if (v.mood === 'quiet' || v.mood === 'lively') entry.tags.push(v.mood);
  });
  Object.keys(state.timeOverride).forEach((key) => {
    const mode = state.timeOverride[key];
    if (mode === 'lunchAlso' || mode === 'dinnerOnly') touch(key, '').tags.push(mode);
  });
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
function renderRecordList() {
  const wrap = $('#recordList');
  if (!wrap) return;
  const input = $('#recordSearch');
  const q = sikNorm(input ? input.value : '');
  const entries = recordEntries().filter(e => !q || sikNorm(e.name).includes(q));
  if (!entries.length) {
    wrap.classList.remove('is-scrollable');
    wrap.innerHTML = `<p class="search-empty">${q
      ? '검색 결과가 없어요. 다른 이름으로 찾아보세요.'
      : '아직 기록한 식당이 없어요. 뽑힌 카드에서 ⭐ 단골·🚪 룸·🤫 조용·🗣️ 시끌을 눌러 남겨 보세요.'}</p>`;
    return;
  }
  const nearby = state.storesStatus === 'ready' ? uniqueFoodStores() : [];
  wrap.innerHTML = entries.map((entry) => {
    const hit = nearby.find(s => storeKeyOf(s) === entry.key);
    const meta = hit
      ? `${Math.round(hit.dist)}m · ${[hit.mcls, hit.sub].filter(Boolean).join(' · ') || '음식점'}`
      : (state.storesStatus === 'ready' ? '지금 반경 밖' : '주변 반경 확인 중');
    const tags = entry.tags.map(tag =>
      `<button type="button" class="rec-tag" data-rec-key="${esc(entry.key)}" data-rec-tag="${esc(tag)}" title="눌러서 해제">${esc(RECORD_TAG[tag] || tag)} ✕</button>`
    ).join('');
    return `<div class="rec-row">
      <div class="rec-main">
        <span class="rec-name">${esc(entry.name)}</span>
        <span class="rec-meta">${esc(meta)}</span>
      </div>
      <div class="rec-tags">${tags}</div>
    </div>`;
  }).join('');
  wrap.classList.toggle('is-scrollable', wrap.scrollHeight > wrap.clientHeight + 2);
}
function renderSikdaeDialog() {
  renderSikdaeSummary();
  renderSikdaeStoreList();
  renderSikdaeList();
  renderRecordList();
}
function setSikdaeTab(name) {
  $$('#sikdaeDialog .tab').forEach((t) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  $$('#sikdaeDialog .tab-pane').forEach((p) => { p.hidden = p.dataset.pane !== name; });
  if (name === 'onetouch') renderSikdaeStoreList();
  if (name === 'list') renderSikdaeList();
  if (name === 'records') renderRecordList();
}
function openSikdaeDialog(tab) {
  setSikdaeTab(tab || 'onetouch');
  renderSikdaeSummary();
  renderSikdaeStoreList();
  renderSikdaeList();
  renderRecordList();
  openDialog($('#sikdaeDialog'));
  if (state.storesStatus !== 'ready' && state.storesStatus !== 'loading') ensureStores();
}
function applySikdaePaste() {
  const ta = $('#sikdaePaste');
  const raw = ta ? ta.value : '';
  const names = raw.split(/[\n,]+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!names.length) {
    statusEl('#sikdaePasteStatus', '붙여넣은 이름이 없어요. 줄바꿈이나 쉼표로 구분해 주세요.', 'err');
    return;
  }
  const { added, dup } = addSikdaeNames(names);
  let unmatched = 0;
  if (state.storesStatus === 'ready') {
    const nearby = uniqueFoodStores();
    unmatched = added.filter(n => !nearby.some(s => sikNameMatch(n, storeDisplayName(s)))).length;
  }
  const parts = [added.length ? `${added.length}개 추가` : '새로 추가된 이름이 없어요'];
  if (dup) parts.push(`중복 ${dup}개 건너뜀`);
  if (unmatched) parts.push(`주변에 없는 ${unmatched}개는 직접 후보로 뽑혀요`);
  statusEl('#sikdaePasteStatus', parts.join(' · '), added.length ? 'ok' : 'err');
  if (ta) ta.value = '';
  refreshSikdaeUI();
  toast(added.length ? `식권대장 가맹점 ${added.length}개를 추가했어요` : '이미 등록된 이름이에요');
}
let sikClearTimer = null;
function bindSikdaeEvents() {
  $('#sikdaeToggle').addEventListener('click', () => setSikdaeOnly(!state.sikdaeOnly));
  $('#sikdaeManageBtn').addEventListener('click', () => openSikdaeDialog('onetouch'));

  const dialog = $('#sikdaeDialog');
  dialog.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) { setSikdaeTab(tab.dataset.tab); return; }
    const del = e.target.closest('[data-sik-del]');
    if (del) {
      const name = del.dataset.sikDel;
      removeSikdaeMatching(name);
      refreshSikdaeUI();
      if (state.source === 'store' && state.storePicks.length) renderStoreResult();
      toast(`‘${name}’ 등록을 지웠어요`);
      return;
    }
    const act = e.target.closest('[data-sik-act]');
    if (act && act.dataset.sikAct === 'retry') {
      state.storeKey = '';
      state.storesStatus = 'idle';
      state.storePartial = false;
      ensureStores();
      renderSikdaeDialog();
    }
  });

  $('#sikdaeStoreList').addEventListener('change', (e) => {
    const input = e.target.closest('input[data-sik-name]');
    if (!input) return;
    const name = input.dataset.sikName;
    if (input.checked) {
      addSikdaeNames([name], true);
      toast(`‘${name}’ 가맹점으로 등록했어요`);
    } else {
      const removed = removeSikdaeMatching(name);
      if (removed) toast(`‘${name}’ 등록을 해제했어요`);
    }
    refreshSikdaeUI({ keepStoreList: true });
  });
  $('#sikdaeSearch').addEventListener('input', renderSikdaeStoreList);
  $('#recordSearch').addEventListener('input', renderRecordList);
  $('#recordList').addEventListener('click', (e) => {
    const tag = e.target.closest('[data-rec-tag]');
    if (!tag) return;
    removeRecordTag(tag.dataset.recKey, tag.dataset.recTag);
    renderSikdaeSummary();
    renderRecordList();
    afterRecordChange();
    toast('기록을 해제했어요');
  });
  $('#sikdaePasteApply').addEventListener('click', applySikdaePaste);
  $('#sikdaePaste').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); applySikdaePaste(); }
  });
  $('#sikdaeCopy').addEventListener('click', async () => {
    if (!state.sikdae.length) { toast('복사할 가맹점이 없어요'); return; }
    const ok = await copyText(state.sikdae.map(en => en.name).join('\n'));
    toast(ok ? '가맹점 목록을 복사했어요' : '복사가 안 됐어요. 화면에서 직접 확인해 주세요');
  });
  $('#sikdaeClear').addEventListener('click', () => {
    const btn = $('#sikdaeClear');
    if (btn.dataset.armed === '1') {
      clearTimeout(sikClearTimer);
      btn.dataset.armed = '';
      btn.textContent = '전체 초기화';
      state.sikdae = [];
      state.sikdaeOnly = false;
      saveSikdae();
      saveSettings();
      refreshSikdaeUI();
      if (state.source === 'store') {
        state.storePicks = [];
        state.storePending = 0;
        renderStoreIntro();
      }
      toast('식권대장 목록을 모두 지웠어요');
      return;
    }
    btn.dataset.armed = '1';
    btn.textContent = '한 번 더 누르면 초기화';
    clearTimeout(sikClearTimer);
    sikClearTimer = setTimeout(() => {
      btn.dataset.armed = '';
      btn.textContent = '전체 초기화';
    }, 5000);
  });
}

/* ── 주변 식당 API ─────────────────────────── */
function normalizeItems(items) {
  if (!items) return [];
  if (Array.isArray(items)) return items;
  if (Array.isArray(items.item)) return items.item;
  if (items.item) return [items.item];
  return [];
}
const CAFE_WORDS = ['카페', '커피', '음료', '찻집'];
function isCafe(store) {
  const text = store.mcls + ' ' + store.sub;
  return CAFE_WORDS.some(w => text.includes(w));
}
function shapeStore(raw, lat, lon) {
  const sLat = parseFloat(raw.lat);
  const sLon = parseFloat(raw.lon);
  if (!isFinite(sLat) || !isFinite(sLon)) return null;
  const mcls = (raw.indsMclsNm || '음식점').trim();
  const sub = (raw.indsSclsNm || '').trim();
  if (mcls === '주점') return null; // 술집은 점심 추천에서 제외
  const dist = Math.round(haversine(lat, lon, sLat, sLon));
  return {
    id: raw.bizesId || '',
    name: (raw.bizesNm || '').trim(),
    branch: (raw.brchNm || '').trim(),
    mcls, sub,
    addr: (raw.rdnmAdr || raw.lnoAdr || '').trim(),
    lat: sLat, lon: sLon, dist,
  };
}
function storeDisplayName(store) {
  if (!store.branch) return store.name;
  if (store.name.includes(store.branch)) return store.name;
  return store.name + ' ' + store.branch;
}
function kakaoUrl(store) {
  const q = storeDisplayName(store) + (store.addr ? ' ' + store.addr : '');
  return 'https://map.kakao.com/?q=' + encodeURIComponent(q);
}
function naverUrl(store) {
  const q = storeDisplayName(store) + (store.addr ? ' ' + store.addr : '');
  return 'https://map.naver.com/v5/search/' + encodeURIComponent(q);
}

async function fetchPage(page, lat, lon, radius) {
  const url = `${API_BASE}?serviceKey=${encodeURIComponent(API_KEY)}&radius=${radius}` +
    `&cx=${lon}&cy=${lat}&indsLclsCd=I2&type=json&numOfRows=${PAGE_ROWS}&pageNo=${page}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const body = (data && data.body) || {};
    return {
      items: normalizeItems(body.items),
      total: Number(body.totalCount || 0),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStores(lat, lon, radius, onProgress) {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)},${radius}`;
  const hit = storeCache.get(key);
  if (hit) {
    onProgress(hit.list.length);
    return hit;
  }
  const out = [];
  const collect = (items) => {
    for (const raw of items) {
      const store = shapeStore(raw, lat, lon);
      if (store) out.push(store);
    }
    onProgress(out.length);
  };

  // 1페이지로 전체 건수를 확인한 뒤, 나머지 페이지는 동시에 받아 대기 시간을 줄인다.
  const first = await fetchPage(1, lat, lon, radius);
  collect(first.items);

  const pageCount = Math.min(MAX_PAGES, Math.max(1, Math.ceil((first.total || first.items.length) / PAGE_ROWS)));
  let partial = false;
  if (pageCount > 1) {
    const rest = [];
    for (let p = 2; p <= pageCount; p++) rest.push(fetchPage(p, lat, lon, radius));
    const results = await Promise.allSettled(rest);
    for (const r of results) {
      if (r.status === 'fulfilled') collect(r.value.items);
      else partial = true;
    }
  }

  if (!out.length) throw new Error('empty');
  if (!partial) storeCache.set(key, { list: out, partial: false });
  return { list: out, partial };
}

function ensureStores() {
  const lat = state.location.lat;
  const lon = state.location.lon;
  const radius = state.radius;
  const key = `${lat.toFixed(4)},${lon.toFixed(4)},${radius}`;

  if (state.storeKey === key && (state.storesStatus === 'ready' || state.storesStatus === 'loading')) return;

  state.storeKey = key;
  state.stores = [];
  state.foodStores = [];
  state.cafeStores = [];
  state.loadedCount = 0;
  const token = ++storeToken;   // 진행 중이던 다른 위치 요청은 무효로 만든다.

  // 같은 위치를 최근에 불러왔으면 저장된 목록을 먼저 쓴다(상가정보는 월 단위 갱신).
  const cached = loadStoreCache(key);
  if (cached) { applyStores(cached); return; }

  state.storesStatus = 'loading';

  renderResultIfAny();

  // 오래 걸릴 때 안내 문구만 바꿔 준다(카드를 다시 그리지 않음).
  setTimeout(() => {
    if (token !== storeToken || state.storesStatus !== 'loading') return;
    $$('.store-status[data-loading]').forEach(el => {
      el.textContent = '주변 식당이 많아 조금 걸리고 있어요…';
    });
  }, 6000);

  fetchStores(lat, lon, radius, (count) => {
    if (token !== storeToken) return;
    state.loadedCount = count;
    // 페이지가 올 때마다 카드를 다시 그리면 깜박이므로, 진행 숫자만 갱신한다.
    $$('.store-status[data-loading]').forEach(el => {
      el.textContent = `주변 식당 불러오는 중… ${count.toLocaleString('ko-KR')}곳 확인`;
    });
    if (state.source === 'store') updateStorePoolCount();
  }).then((result) => {
    if (token !== storeToken) return;
    if (!result.partial) saveStoreCache(key, result.list);
    applyStores(result.list, result.partial);
  }).catch((err) => {
    if (token !== storeToken) return;
    console.error('주변 식당을 불러오지 못했습니다:', err);
    state.storesStatus = 'error';
    state.storePartial = false;
    state.storeError = err && err.message;
    renderResultIfAny();
    if (state.cafeOpen) renderCafes();
  });
}

function applyStores(list, partial) {
  state.stores = list;
  state.foodStores = list.filter(s => !isCafe(s));
  state.cafeStores = list.filter(isCafe);
  state.storesStatus = 'ready';
  state.storePartial = !!partial;
  state.loadedCount = list.length;
  placeCache.clear();
  updateSikdaeUI();
  if (state.source === 'store') { renderRoomMoodChips(); updateStorePoolCount(); }
  const sikDialog = $('#sikdaeDialog');
  if (sikDialog && sikDialog.open) renderSikdaeDialog();
  renderResultIfAny();
  if (state.cafeOpen) renderCafes();
}

/* 상가정보는 월 단위로 갱신되므로, 같은 위치 목록을 7일간 저장해 다시 쓴다. */
function loadStoreCache(key) {
  try {
    const raw = localStorage.getItem(LS.stores);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || obj.key !== key || !Array.isArray(obj.list) || !obj.list.length) return null;
    if (Date.now() - Number(obj.at || 0) > 7 * DAY_MS) return null;
    return obj.list.map(x => ({
      id: x.i || '', name: x.n || '', branch: x.b || '',
      mcls: x.m || '음식점', sub: x.s || '', addr: x.a || '',
      lat: Number(x.la), lon: Number(x.lo), dist: Number(x.d) || 0,
    })).filter(s => isFinite(s.lat) && isFinite(s.lon));
  } catch (e) { return null; }
}
function saveStoreCache(key, list) {
  try {
    const slim = list.map(s => ({
      i: s.id, n: s.name, b: s.branch, m: s.mcls, s: s.sub, a: s.addr,
      la: Math.round(s.lat * 100000) / 100000, lo: Math.round(s.lon * 100000) / 100000, d: s.dist,
    }));
    localStorage.setItem(LS.stores, JSON.stringify({ key, at: Date.now(), list: slim }));
  } catch (e) { /* 용량 초과 등은 무시하고 다음에 다시 받는다 */ }
}

function matchScore(store, menu) {
  const name = storeDisplayName(store);
  let score = 0;
  const terms = menu.match || [];
  for (const raw of terms) {
    const term = String(raw || '').trim();
    if (!term) continue;
    if (store.sub.includes(term)) score += 5;
    else if (store.mcls.includes(term)) score += 2;
    if (name.includes(term)) score += 6;
  }
  return score;
}

function placesForMenu(menu, limit = 3) {
  const cacheKey = state.storeKey + '|' + menu.name + '|' + limit;
  if (placeCache.has(cacheKey)) return placeCache.get(cacheKey);

  const scored = state.foodStores.map(store => ({ store, score: matchScore(store, menu) }));
  scored.sort((a, b) => (b.score - a.score) || (a.store.dist - b.store.dist));

  // 같은 상호가 중복 등록된 경우(층·호 차이) 가장 가까운 한 곳만 남긴다.
  const seen = new Set();
  const unique = [];
  for (const item of scored) {
    const key = storeDisplayName(item.store).replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  const picked = unique.filter(x => x.score > 0).slice(0, limit);
  let filled = 0;
  if (picked.length < limit) {
    const rest = unique.filter(x => x.score <= 0).sort((a, b) => a.store.dist - b.store.dist);
    for (const item of rest) {
      if (picked.length >= limit) break;
      picked.push(item);
      filled++;
    }
  }
  const result = { items: picked.map(x => x.store), filled };
  placeCache.set(cacheKey, result);
  return result;
}

/* ── 식후 카페 ─────────────────────────────── */
function renderCafes() {
  const panel = $('#cafePanel');
  panel.hidden = false;
  state.cafeOpen = true;

  if (state.storesStatus === 'loading') {
    panel.innerHTML = `<div class="cafe-head"><h2 class="cafe-title">☕ 식후 카페</h2><button type="button" class="icon-btn" data-cafe="close" aria-label="닫기">✕</button></div>
      <div class="store-status">카페 목록 불러오는 중…</div>`;
    return;
  }
  if (state.storesStatus === 'error') {
    panel.innerHTML = `<div class="cafe-head"><h2 class="cafe-title">☕ 식후 카페</h2><button type="button" class="icon-btn" data-cafe="close" aria-label="닫기">✕</button></div>
      <div class="store-status error">주변 정보를 못 불러왔어요. <button type="button" class="text-btn" data-cafe="retry">다시 시도</button></div>`;
    return;
  }
  if (state.storesStatus !== 'ready') {
    panel.innerHTML = `<div class="cafe-head"><h2 class="cafe-title">☕ 식후 카페</h2><button type="button" class="icon-btn" data-cafe="close" aria-label="닫기">✕</button></div>
      <div class="store-status">위치를 확인하면 가까운 카페를 찾아드려요.</div>`;
    ensureStores();
    return;
  }

  const cafes = state.cafeStores.slice().sort((a, b) => a.dist - b.dist).slice(0, 5);
  const body = cafes.length
    ? `<ul class="places">${cafes.map(placeRowHtml).join('')}</ul>`
    : `<div class="places-empty">반경 ${state.radius}m 안에 카페가 없어요. 도보 시간을 늘려 보세요.</div>`;

  panel.innerHTML = `
    <div class="cafe-head">
      <div>
        <h2 class="cafe-title">☕ 식후 카페</h2>
        <span class="cafe-sub">${esc(state.location.label)} · 도보 ${state.walk}분 안 ${cafes.length}곳 (기본 추천에서는 빠져 있어요)</span>
      </div>
      <button type="button" class="icon-btn" data-cafe="close" aria-label="닫기">✕</button>
    </div>
    ${body}`;
}

function closeCafes() {
  state.cafeOpen = false;
  $('#cafePanel').hidden = true;
  $('#cafePanel').innerHTML = '';
}

/* ── 공유 문구 ─────────────────────────────── */
function topPlaceOf(menu) {
  if (state.storesStatus !== 'ready') return null;
  const res = placesForMenu(menu, 1);
  return res.items[0] || null;
}
function buildShareText() {
  if (state.source === 'store') return buildStoreShareText();
  const picks = state.picks;
  if (!picks.length) return '';
  const lines = [];
  if (picks.length === 1) {
    const m = picks[0];
    lines.push(`[오늘 점심] ${m.emoji || '🍽️'} ${m.name} · ${BUDGET_LABEL[m.budget] || ''}`);
    lines.push(`📍 ${state.location.label} · 도보 ${state.walk}분`);
    const place = topPlaceOf(m);
    if (place) {
      lines.push(`🏃 ${storeDisplayName(place)} · 도보 ${walkMin(place.dist)}분`);
      lines.push(kakaoUrl(place));
    }
    return lines.join('\n');
  }

  lines.push(`[점심 후보 ${picks.length}개] 다수결로 골라줘 🙏`);
  lines.push(`📍 ${state.location.label} · 도보 ${state.walk}분`);
  picks.forEach((m, i) => {
    const place = topPlaceOf(m);
    if (place) {
      lines.push(`${i + 1}. ${m.name} (${BUDGET_LABEL[m.budget] || ''}) — ${storeDisplayName(place)}, 도보 ${walkMin(place.dist)}분`);
      lines.push(`   ${kakaoUrl(place)}`);
    } else {
      lines.push(`${i + 1}. ${m.name} (${BUDGET_LABEL[m.budget] || ''})`);
    }
  });
  return lines.join('\n');
}
function buildStoreShareText() {
  const picks = state.storePicks;
  if (!picks.length) return '';
  const lines = [];
  if (picks.length === 1) {
    const s = picks[0];
    lines.push(`[오늘 점심] 🏪 ${storeDisplayName(s)}${storeIsSikdae(s) ? ' 🎫' : ''}`);
    lines.push(`📍 ${state.location.label} · 도보 ${state.walk}분`);
    if (s.manual) {
      lines.push('🎫 식권대장 가맹점 · 직접 등록(주변 상권정보에 없음)');
    } else {
      lines.push(`🏃 ${[s.mcls, s.sub].filter(Boolean).join(' · ')} · ${Math.round(s.dist)}m(도보 ${walkMin(s.dist)}분)`);
      lines.push(`🍽️ ${storeHintOf(s)} 추정`);
    }
    lines.push(kakaoUrl(s));
    return lines.join('\n');
  }

  lines.push(`[점심 후보 ${picks.length}곳] 다수결로 골라줘 🙏`);
  lines.push(`📍 ${state.location.label} · 도보 ${state.walk}분`);
  picks.forEach((s, i) => {
    const cat = [s.mcls, s.sub].filter(Boolean).join(' · ');
    const where = s.manual ? '직접 등록 · 거리 미확인' : `${cat}, ${Math.round(s.dist)}m(도보 ${walkMin(s.dist)}분)`;
    lines.push(`${i + 1}. ${storeDisplayName(s)}${storeIsSikdae(s) ? ' 🎫' : ''} — ${where}`);
    lines.push(`   ${kakaoUrl(s)}`);
  });
  return lines.join('\n');
}
async function copyText(text) {
  if (!text) { toast('복사할 내용이 없어요'); return false; }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e2) { return false; }
  }
}

/* ── 1/N 정산기 ────────────────────────────── */
function calcDutch() {
  const total = Math.max(0, Math.round(Number($('#dutchTotal').value) || 0));
  const people = Math.max(1, Math.floor(Number($('#dutchPeople').value) || 1));
  const support = Math.max(0, Math.round(Number($('#dutchSupport').value) || 0));
  const covered = Math.min(total, support * people);
  const remain = Math.max(0, total - covered);
  const per = Math.ceil(remain / people / 10) * 10;
  const leftover = Math.max(0, per * people - remain);

  const rows = [];
  rows.push(`<div class="calc-line"><span>총 금액</span><strong>${won(total)}</strong></div>`);
  if (support > 0) {
    rows.push(`<div class="calc-line"><span>식권 지원 차감</span><strong>${won(support)} × ${people}명 = ${won(covered)}</strong></div>`);
    rows.push(`<div class="calc-line"><span>남은 금액</span><strong>${won(remain)}</strong></div>`);
  }
  rows.push(`<div class="calc-per"><span>1인당</span><strong>${won(per)}</strong></div>`);
  rows.push(`<p class="calc-note">${support > 0
    ? `식권 지원금을 빼고 계산했어요.`
    : `식권 지원금이 있으면 위 칸에 넣어 보세요.`}${leftover > 0 ? ` 10원 단위로 올려서 남는 ${won(leftover)}은 총무 커피값 😄` : ''}</p>`);
  $('#dutchResult').innerHTML = rows.join('');

  const msgLines = [`[점심 정산] 총 ${won(total)} / ${people}명`, `1인당 ${won(per)}`];
  if (support > 0) msgLines.push(`식권 지원 ${won(support)}×${people}명 반영`);
  $('#dutchMsg').textContent = msgLines.join('\n');
}

/* ── 메뉴 관리 ─────────────────────────────── */
function menuMetaText(menu) {
  const tags = (menu.tags || []).map(t => TAG_LABEL[t] || t).join(' · ');
  return [menu.cat || (menu.custom ? '내 메뉴' : ''), tags, BUDGET_LABEL[menu.budget] || '']
    .filter(Boolean).join(' / ');
}
function renderManage() {
  $('#customCount').textContent = state.customMenus.length;
  $('#customList').innerHTML = state.customMenus.length
    ? state.customMenus.map(m => `
        <li>
          <span class="mi-main">${esc(m.name)} <span class="mi-meta">${esc(menuMetaText(m))}</span></span>
          <button type="button" class="mi-btn" data-del-custom="${esc(m.name)}">삭제</button>
        </li>`).join('')
    : '<li><span class="mi-meta">아직 추가한 메뉴가 없어요.</span></li>';

  const visibleBase = BASE_MENUS.filter(m => !state.hiddenMenus.includes(m.name));
  $('#baseCount').textContent = visibleBase.length;
  $('#baseList').innerHTML = visibleBase.map(m => `
    <li>
      <span class="mi-main">${esc(m.emoji)} ${esc(m.name)} <span class="mi-meta">${esc(menuMetaText(m))}</span></span>
      <button type="button" class="mi-btn" data-hide-base="${esc(m.name)}">숨기기</button>
    </li>`).join('');

  const hidden = state.hiddenMenus;
  $('#hiddenBox').hidden = hidden.length === 0;
  $('#hiddenList').innerHTML = hidden.map(name => `
    <li><span class="mi-main">${esc(name)}</span>
    <button type="button" class="mi-btn" data-restore-base="${esc(name)}">되돌리기</button></li>`).join('');

  $('#recentList').innerHTML = state.recent.length
    ? state.recent.slice(0, 12).map(r => {
        const d = new Date(r.at);
        const time = `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return `<li><span>${esc(r.name)}</span><time datetime="${esc(d.toISOString())}">${esc(time)}</time></li>`;
      }).join('')
    : '<li><span class="mi-meta">기록이 없어요.</span></li>';

  updatePoolCount();
}
function addCustomMenu() {
  const name = $('#newMenuName').value.trim();
  if (!name) { statusEl('#addMenuStatus', '메뉴 이름을 적어 주세요.', 'err'); return; }
  if (allMenus().some(m => m.name === name)) {
    statusEl('#addMenuStatus', '이미 같은 이름의 메뉴가 있어요.', 'err');
    return;
  }
  const tags = $$('#newMenuTags input:checked').map(input => input.value);
  const budget = $('#newMenuBudget').value;
  const keywords = $('#newMenuKeywords').value.split(',').map(s => s.trim()).filter(Boolean);
  const menu = {
    name,
    emoji: '🍽️',
    cat: '내 메뉴',
    tags: tags,
    budget,
    price: '내 메뉴',
    match: [name].concat(keywords),
    custom: true,
  };
  state.customMenus.push(menu);
  lsSet(LS.custom, state.customMenus);
  $('#newMenuName').value = '';
  $('#newMenuKeywords').value = '';
  $$('#newMenuTags input').forEach(i => { i.checked = false; });
  statusEl('#addMenuStatus', `‘${name}’을(를) 추가했어요.`, 'ok');
  renderManage();
}

/* ── 위치 ─────────────────────────────────── */
const QUICK_REGIONS = [
  { label: '서울 강남구', lat: 37.4979, lon: 127.0276 },
  { label: '서울 강남구 역삼동', lat: 37.5006, lon: 127.0364 },
  { label: '서울 강남구 삼성동', lat: 37.5088, lon: 127.0631 },
  { label: '서울 종로구 광화문', lat: 37.5716, lon: 126.9768 },
  { label: '서울 영등포구 여의도', lat: 37.5219, lon: 126.9245 },
  { label: '경기 성남시 판교', lat: 37.3948, lon: 127.1112 },
];
function updateHeader() {
  $('#locLabel').textContent = state.location.label;
  $('#walkLabel').textContent = `도보 ${state.walk}분`;
  $('#dlgLocLabel').textContent = state.location.label;
  $('#dlgLocCoord').textContent = `${state.location.lat.toFixed(4)}, ${state.location.lon.toFixed(4)}`;
}
function renderWalkChips() {
  $('#walkChips').innerHTML = WALK_OPTIONS.map(min => {
    const meters = min * METERS_PER_MIN;
    return `<button type="button" class="chip" data-walk="${min}" aria-pressed="${state.walk === min}">${min}분 · ${meters}m</button>`;
  }).join('');
}
function setWalk(min) {
  state.walk = min;
  state.radius = min * METERS_PER_MIN;
  state.storesStatus = 'idle';
  state.storeKey = '';
  state.storePicks = [];
  state.storePending = 0;
  saveSettings();
  updateHeader();
  renderWalkChips();
  renderResultIfAny();
  if (state.source === 'store') ensureStores();
  statusEl('#locStatus', `도보 ${min}분(${state.radius}m)으로 설정했어요.`, 'ok');
}
function setLocation(loc, options = {}) {
  state.location = { label: loc.label, lat: loc.lat, lon: loc.lon, source: loc.source || 'search' };
  state.storesStatus = 'idle';
  state.storeKey = '';
  state.loadedCount = 0;
  placeCache.clear();
  saveSettings();
  updateHeader();
  if (options.close !== false) closeDialog($('#locDialog'));
  state.storePicks = [];
  state.storePending = 0;
  state.vetoedStores.clear();
  renderResultIfAny();
  toast(`${loc.label} 기준으로 찾을게요`);
  if (state.picks.length || state.cafeOpen || state.source === 'store') ensureStores();
}
function saveSettings() {
  lsSet(LS.settings, {
    walk: state.walk,
    skipRecent: state.skipRecent,
    location: state.location.source === 'default' ? null : state.location,
    sikdaeOnly: state.sikdaeOnly,
    time: state.time,
    roomOnly: state.roomOnly,
    mood: state.mood,
  });
}
function renderResultIfAny() {
  if (state.source === 'store') {
    if (state.storePending && state.storesStatus === 'ready') { drawStores(state.storePending); return; }
    renderStoreResult();
    return;
  }
  if (state.picks.length) renderResult();
}

/* 지역 검색 (OpenStreetMap Nominatim) */
function regionLabelOf(item) {
  const a = item.address || {};
  const city = String(a.city || a.province || a.state || '').replace('특별시', '').replace('광역시', '').trim();
  const district = a.borough || a.city_district || a.county || a.gu || '';
  const dong = a.suburb || a.quarter || a.neighbourhood || a.village || a.town || '';
  const label = [city, district, dong].filter(Boolean).join(' ').trim();
  return label || (item.name || String(item.display_name || '').split(',')[0]).trim();
}
async function searchRegion() {
  const q = $('#regionInput').value.trim();
  const list = $('#regionResults');
  if (!q) { list.innerHTML = '<li class="search-empty">지역 이름을 입력해 주세요.</li>'; return; }
  list.innerHTML = '<li class="search-empty">검색 중…</li>';
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=ko' +
      '&countrycodes=kr&addressdetails=1&q=' + encodeURIComponent(q);
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    state.regionResults = Array.isArray(data) ? data : [];
    if (!state.regionResults.length) {
      list.innerHTML = '<li class="search-empty">검색 결과가 없어요. 다른 이름으로 찾아보세요.</li>';
      return;
    }
    list.innerHTML = state.regionResults.map((item, i) => `
      <li><button type="button" class="search-item" data-region="${i}">
        <strong>${esc(regionLabelOf(item))}</strong>
        <span>${esc(item.display_name || '')}</span>
      </button></li>`).join('');
  } catch (err) {
    console.error(err);
    list.innerHTML = '<li class="search-empty">검색을 못 했어요. 아래 빠른 지역을 눌러 보세요.</li>';
  }
}
async function reverseLabel(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&accept-language=ko&zoom=16&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    const data = await res.json();
    return regionLabelOf(data) || '';
  } catch (e) { return ''; }
}
function requestGPS() {
  if (!('geolocation' in navigator)) {
    statusEl('#locStatus', '이 브라우저는 위치 기능을 지원하지 않아요. 아래에서 지역을 검색해 주세요.', 'err');
    return;
  }
  statusEl('#locStatus', '현재 위치 확인 중…');
  $('#gpsBtn').disabled = true;
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const lat = pos.coords.latitude;
    const lon = pos.coords.longitude;
    let label = await reverseLabel(lat, lon);
    if (!label) label = '현재 위치';
    $('#gpsBtn').disabled = false;
    setLocation({ label, lat, lon, source: 'gps' });
    statusEl('#locStatus', '현재 위치로 설정했어요.', 'ok');
  }, (err) => {
    console.warn('geolocation 실패:', err && err.code);
    $('#gpsBtn').disabled = false;
    statusEl('#locStatus', '위치를 못 찾았어요. 아래에서 지역 이름으로 검색해 주세요.', 'err');
  }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
}

/* ── 다이얼로그 ────────────────────────────── */
function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}
function closeDialog(dialog) {
  if (!dialog || !dialog.open) return;
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}

/* ── 이벤트 연결 ───────────────────────────── */
function bindEvents() {
  // 칩 선택
  $('#situationChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.situation = chip.dataset.key;
    renderChips();
    updatePoolCount();
  });
  $('#budgetChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.budget = chip.dataset.key;
    renderChips();
    updatePoolCount();
  });

  // 뽑기 기준 전환 (메뉴 / 주변 식당)
  $('.mode-toggle').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-source]');
    if (!btn) return;
    setSource(btn.dataset.source);
  });

  // 시간대 · 공간·분위기 필터
  $('#timeChips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-time]');
    if (!chip) return;
    setTime(chip.dataset.time);
  });
  $('#roomMoodChips').addEventListener('click', (e) => {
    const room = e.target.closest('[data-room]');
    if (room) { setRoomOnly(!state.roomOnly); return; }
    const mood = e.target.closest('[data-mood]');
    if (mood) setMood(mood.dataset.mood);
  });

  // 업종 필터
  $('#sectorChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.sector = chip.dataset.sector;
    renderSectorChips();
    updateStorePoolCount();
  });
  $('#skipRecentStores').addEventListener('change', (e) => {
    state.skipRecentStores = e.target.checked;
    updateStorePoolCount();
  });

  bindSikdaeEvents();

  // 최근 메뉴 빼기
  $('#skipRecent').addEventListener('change', (e) => {
    state.skipRecent = e.target.checked;
    saveSettings();
    updatePoolCount();
  });

  // 뽑기
  $('#pickOne').addEventListener('click', () => (state.source === 'store' ? drawStores(1) : draw(1)));
  $('#pickThree').addEventListener('click', () => (state.source === 'store' ? drawStores(3) : draw(3)));

  // 결과 카드 액션
  $('#result').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;

    if (act === 'veto') { vetoAndRedraw(); return; }
    if (act === 'veto-store') { vetoStoresAndRedraw(); return; }
    if (act === 'reset-store-veto') {
      state.vetoedStores.clear();
      updateStorePoolCount();
      if (state.storePicks.length) renderStoreResult(); else renderStoreIntro();
      toast('제외한 식당을 되돌렸어요');
      return;
    }
    if (act === 'reset-sector') {
      state.sector = 'all';
      state.vetoedStores.clear();
      renderSectorChips();
      updateStorePoolCount();
      renderStoreIntro();
      return;
    }
    if (act === 'toggle-sikdae') {
      const idx = Number(btn.dataset.index || 0);
      const store = state.storePicks[idx];
      if (!store) return;
      const name = storeDisplayName(store);
      const on = !storeIsSikdae(store);
      if (on) {
        addSikdaeNames([name], true);
        toast(`‘${name}’ 식권대장 가맹점으로 등록했어요`);
      } else {
        const removed = removeSikdaeMatching(name);
        toast(removed ? `‘${name}’ 등록을 해제했어요` : '해제할 등록이 없어요');
      }
      refreshSikdaeUI();
      if (!on && store.manual) {
        state.storePicks = state.storePicks.filter(s => s !== store);
        if (state.storePicks.length) renderStoreResult();
        else if (state.sikdaeOnly) renderEmptyStorePool('sikdaeNone');
        else renderStoreIntro();
      } else {
        renderStoreResult();
      }
      return;
    }
    if (act === 'open-sikdae') { openSikdaeDialog('onetouch'); return; }
    if (act === 'toggle-fav') {
      const store = state.storePicks[Number(btn.dataset.index || 0)];
      if (!store) return;
      const on = toggleFavorite(store);
      afterRecordChange();
      toast(on
        ? `‘${storeDisplayName(store)}’ ⭐ 단골로 표시했어요 · 뽑힐 확률이 높아져요`
        : `‘${storeDisplayName(store)}’ ⭐ 단골을 해제했어요`);
      return;
    }
    if (act === 'toggle-room') {
      const store = state.storePicks[Number(btn.dataset.index || 0)];
      if (!store) return;
      const m = toggleRoom(store);
      afterRecordChange();
      toast(m && m.room
        ? `‘${storeDisplayName(store)}’ 🚪 룸 있음으로 기록했어요`
        : `‘${storeDisplayName(store)}’ 룸 기록을 지웠어요`);
      return;
    }
    if (act === 'toggle-mood') {
      const store = state.storePicks[Number(btn.dataset.index || 0)];
      if (!store) return;
      const mood = btn.dataset.mood;
      const m = toggleMood(store, mood);
      afterRecordChange();
      toast(m && m.mood
        ? `‘${storeDisplayName(store)}’ ${MOOD_LABEL[m.mood]}으로 기록했어요`
        : `‘${storeDisplayName(store)}’ 분위기 기록을 지웠어요`);
      return;
    }
    if (act === 'time-dinner-only') {
      const store = state.storePicks[Number(btn.dataset.index || 0)];
      if (!store) return;
      const name = storeDisplayName(store);
      setTimeOverride(store, 'dinnerOnly');
      afterRecordChange();
      if (state.source === 'store' && !state.storePicks.length) renderStoreIntro();
      toast(`‘${name}’은 🌙 저녁 전용으로 표시했어요 · 점심 후보에서 빠져요`);
      return;
    }
    if (act === 'time-lunch-also') {
      const store = state.storePicks[Number(btn.dataset.index || 0)];
      if (!store) return;
      const name = storeDisplayName(store);
      const mode = setTimeOverride(store, 'lunchAlso');
      afterRecordChange();
      toast(mode === 'lunchAlso'
        ? `‘${name}’을 🌞 점심에도 넣었어요`
        : `‘${name}’ 🌞 점심 포함 예외를 해제했어요`);
      return;
    }
    if (act === 'reset-time') { setTime('all'); return; }
    if (act === 'reset-meta') { resetMetaFilter(); return; }
    if (act === 'record-store') {
      const idx = Number(btn.dataset.index || 0);
      const store = state.storePicks[idx];
      if (!store) return;
      btn.classList.add('done');
      btn.textContent = '✓ 오늘 간 식당으로 기록됨';
      btn.disabled = true;
      toast(`‘${storeDisplayName(store)}’ 오늘 간 식당으로 기록했어요`);
      return;
    }
    if (act === 'reset-veto') {
      state.vetoed.clear();
      updatePoolCount();
      if (state.picks.length) renderResult(); else renderIntro();
      toast('제외한 메뉴를 되돌렸어요');
      return;
    }
    if (act === 'reset-filters') {
      state.situation = 'all'; state.budget = 'all'; state.vetoed.clear();
      renderChips(); updatePoolCount(); renderIntro(); return;
    }
    if (act === 'cafe') {
      if (state.cafeOpen) { closeCafes(); } else { renderCafes(); ensureStores(); }
      return;
    }
    if (act === 'retry-stores') {
      state.storeKey = ''; state.storesStatus = 'idle'; state.storePartial = false;
      try { localStorage.removeItem(LS.stores); } catch (e) {}
      ensureStores(); return;
    }
    if (act === 'share') {
      const ok = await copyText(buildShareText());
      toast(ok ? '단톡방에 붙여넣을 문구를 복사했어요' : '복사가 안 됐어요. 화면에서 직접 확인해 주세요');
      return;
    }
    if (act === 'choose') {
      const idx = Number(btn.dataset.index || 0);
      const menu = state.picks[idx];
      if (!menu) return;
      recordEaten(menu);
      btn.classList.add('done');
      btn.textContent = '✔ 이걸로 결정됨';
      btn.disabled = true;
      toast(`‘${menu.name}’ 오늘 메뉴로 기록했어요`);
      renderManage();
      return;
    }
  });

  // 카드·주변 식당 행을 누르면 미니 지도가 그 식당으로 이동한다.
  $('#result').addEventListener('click', (e) => {
    if (e.target.closest('button,a,input,label,summary')) return;
    const card = e.target.closest('.store-card[data-store]');
    if (card) { focusStoreOnMap(card.dataset.store); return; }
    const row = e.target.closest('.place[data-place-key]');
    if (row) focusStoreOnMap(row.dataset.placeKey);
  });

  // 미니 지도
  const mapExpand = $('#mmExpand');
  if (mapExpand) mapExpand.addEventListener('click', toggleMiniMapSize);
  let mapResizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(mapResizeTimer);
    mapResizeTimer = setTimeout(() => { if (miniMap.map) miniMap.map.resize(); }, 200);
  });

  // 카페 패널
  $('#cafePanel').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cafe]');
    if (!btn) return;
    if (btn.dataset.cafe === 'close') closeCafes();
    if (btn.dataset.cafe === 'retry') { state.storeKey = ''; state.storesStatus = 'idle'; ensureStores(); renderCafes(); }
  });

  // 위치 다이얼로그
  $('#locBtn').addEventListener('click', () => {
    statusEl('#locStatus', '위치 권한 팝업은 아래 버튼을 눌렀을 때만 떠요.');
    $('#regionResults').innerHTML = '';
    renderWalkChips();
    openDialog($('#locDialog'));
  });
  $('#gpsBtn').addEventListener('click', requestGPS);
  $('#walkChips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-walk]');
    if (!chip) return;
    setWalk(Number(chip.dataset.walk));
  });
  $('#regionSearchBtn').addEventListener('click', searchRegion);
  $('#regionInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); searchRegion(); }
  });
  $('#regionResults').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    const item = state.regionResults[Number(btn.dataset.region)];
    if (!item) return;
    setLocation({ label: regionLabelOf(item), lat: parseFloat(item.lat), lon: parseFloat(item.lon), source: 'search' });
  });
  $('#quickRegions').innerHTML = QUICK_REGIONS.map((r, i) =>
    `<button type="button" class="quick-region" data-quick="${i}">${esc(r.label)}</button>`).join('');
  $('#quickRegions').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick]');
    if (!btn) return;
    const r = QUICK_REGIONS[Number(btn.dataset.quick)];
    if (r) setLocation({ ...r, source: 'quick' });
  });

  // 메뉴 관리
  const openManage = () => { renderManage(); openDialog($('#manageDialog')); };
  $('#manageBtn').addEventListener('click', openManage);
  $('#manageBtn2').addEventListener('click', openManage);
  $('#addMenuBtn').addEventListener('click', addCustomMenu);
  $('#newMenuName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomMenu(); } });

  $('#customList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del-custom]');
    if (!btn) return;
    const name = btn.dataset.delCustom;
    state.customMenus = state.customMenus.filter(m => m.name !== name);
    lsSet(LS.custom, state.customMenus);
    renderManage();
  });
  $('#baseList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hide-base]');
    if (!btn) return;
    const name = btn.dataset.hideBase;
    if (!state.hiddenMenus.includes(name)) state.hiddenMenus.push(name);
    lsSet(LS.hidden, state.hiddenMenus);
    renderManage();
  });
  $('#hiddenList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-restore-base]');
    if (!btn) return;
    state.hiddenMenus = state.hiddenMenus.filter(n => n !== btn.dataset.restoreBase);
    lsSet(LS.hidden, state.hiddenMenus);
    renderManage();
  });
  $('#clearRecent').addEventListener('click', () => {
    state.recent = [];
    lsSet(LS.recent, state.recent);
    renderManage();
    toast('최근 기록을 지웠어요');
  });

  // 정산기
  $('#dutchBtn').addEventListener('click', () => {
    calcDutch();
    openDialog($('#dutchDialog'));
  });
  ['dutchTotal', 'dutchPeople', 'dutchSupport'].forEach(id => {
    $('#' + id).addEventListener('input', calcDutch);
    $('#' + id).addEventListener('change', calcDutch);
  });
  $('#dutchCopy').addEventListener('click', async () => {
    const ok = await copyText($('#dutchMsg').textContent);
    const btn = $('#dutchCopy');
    btn.textContent = ok ? '복사됨 ✓' : '복사 실패';
    setTimeout(() => { btn.textContent = '복사'; }, 1600);
  });

  // 다이얼로그 밖 클릭 닫기
  $$('dialog.modal').forEach(dialog => {
    dialog.addEventListener('click', (e) => {
      const rect = dialog.getBoundingClientRect();
      const inside = e.clientX >= rect.left && e.clientX <= rect.right &&
        e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (!inside) dialog.close();
    });
  });
}

/* ── 시작 ─────────────────────────────────── */
function sanitizeFavorites(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((key) => {
    if (!key) return;
    const v = raw[key];
    if (v && typeof v === 'object') out[key] = { name: String(v.name || ''), at: Number(v.at) || 0 };
    else out[key] = { name: '', at: 0 };
  });
  return out;
}
function sanitizeTimeOverride(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((key) => {
    const v = raw[key];
    if (key && (v === 'lunchAlso' || v === 'dinnerOnly')) out[key] = v;
  });
  return out;
}
function sanitizeMeta(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  Object.keys(raw).forEach((key) => {
    const v = raw[key];
    if (!key || !v || typeof v !== 'object') return;
    const entry = { name: String(v.name || ''), at: Number(v.at) || 0 };
    if (v.room) entry.room = true;
    if (v.mood === 'quiet' || v.mood === 'lively') entry.mood = v.mood;
    if (entry.room || entry.mood) out[key] = entry;
  });
  return out;
}
function boot() {
  const settings = lsGet(LS.settings, {}) || {};
  if (settings.location && isFinite(settings.location.lat) && isFinite(settings.location.lon)) {
    state.location = { ...settings.location, source: settings.location.source || 'saved' };
  }
  if (WALK_OPTIONS.includes(Number(settings.walk))) state.walk = Number(settings.walk);
  state.radius = state.walk * METERS_PER_MIN;
  state.skipRecent = !!settings.skipRecent;

  state.customMenus = (lsGet(LS.custom, []) || []).filter(m => m && m.name);
  state.hiddenMenus = (lsGet(LS.hidden, []) || []).filter(n => typeof n === 'string');
  state.recent = (lsGet(LS.recent, []) || []).filter(r => r && r.name && r.at);
  state.recentStores = (lsGet(LS.recentStores, []) || []).filter(r => r && r.id && r.at);
  state.sikdae = (lsGet(LS.sikdae, []) || [])
    .filter(e => e && typeof e.name === 'string' && e.name.trim())
    .map(e => ({ name: e.name.replace(/\s+/g, ' ').trim(), at: Number(e.at) || Date.now(), ...(e.strict ? { strict: true } : {}) }));
  state.sikdaeOnly = !!settings.sikdaeOnly;
  state.time = TIME_MODES.some(t => t.key === settings.time) ? settings.time : 'lunch';
  state.roomOnly = !!settings.roomOnly;
  state.mood = settings.mood === 'quiet' || settings.mood === 'lively' ? settings.mood : 'all';
  state.favorites = sanitizeFavorites(lsGet(LS.favorites, {}));
  state.timeOverride = sanitizeTimeOverride(lsGet(LS.timeOverride, {}));
  state.meta = sanitizeMeta(lsGet(LS.meta, {}));

  $('#skipRecent').checked = state.skipRecent;
  renderChips();
  renderWalkChips();
  updateHeader();
  updatePoolCount();
  syncModeButtons();
  renderFilters();
  renderIntro();
  bindEvents();

  // 첫 로드에는 위치 권한 팝업도, alert도 띄우지 않는다.
  // 화면이 준비된 뒤 조용히 주변 식당만 미리 불러온다.
  setTimeout(() => {
    const conn = navigator.connection || {};
    if (document.visibilityState === 'visible' && !conn.saveData && conn.effectiveType !== '2g') ensureStores();
  }, 400);
}

document.addEventListener('DOMContentLoaded', boot);
