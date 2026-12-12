import { getSetting, setSetting } from './db.js';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let memCache = null;

function parseBlock(html, imgFile) {
  const idx = html.indexOf(imgFile);
  if (idx === -1) return null;
  const slice = html.slice(idx, idx + 1500);
  const matches = [...slice.matchAll(/<span class="ar">\s*([0-9]+(?:[.,][0-9]+)?)\s*<\/span>/gi)];
  if (matches.length < 2) return null;
  const nums = matches.map((m) => Number(m[1].replace(',', '.'))).filter((n) => Number.isFinite(n) && n > 100 && n < 2000);
  if (nums.length < 2) return null;
  return {
    min: nums[0],
    avg: nums[1],
    max: nums[2] ?? nums[1]
  };
}

export async function getCurrentFuelPrices({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && memCache && now - memCache.ts < CACHE_TTL_MS) {
    return memCache.data;
  }

  if (!forceRefresh) {
    try {
      const saved = getSetting('fuel_prices_cache', '');
      if (saved) {
        const parsed = JSON.parse(saved);
        const age = now - Date.parse(parsed.fetchedAt || '');
        if (parsed?.prices?.benzin95?.avg && Number.isFinite(age) && age < CACHE_TTL_MS) {
          memCache = { ts: Date.parse(parsed.fetchedAt), data: parsed };
          return parsed;
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://holtankoljak.hu/', {
      signal: controller.signal,
      headers: { 'User-Agent': 'SzervizNaplo/1.0 (+https://github.com/destiezk/szerviznaplo)' }
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();

    const benzin95 = parseBlock(html, '95-benzin-e10.png');
    const gazolaj = parseBlock(html, 'gazolaj.png');
    const benzin100 = parseBlock(html, '100-benzin-e5.png');

    if (!benzin95 && !gazolaj) {
      throw new Error('Nem sikerült kiolvasni az árakat a holtankoljak.hu oldalról.');
    }

    const data = {
      source: 'holtankoljak.hu',
      fetchedAt: new Date().toISOString(),
      prices: {
        benzin95: benzin95 ? { label: '95-ös benzin (E10)', ...benzin95 } : null,
        benzin100: benzin100 ? { label: '100-as benzin (E5)', ...benzin100 } : null,
        gazolaj: gazolaj ? { label: 'Gázolaj', ...gazolaj } : null
      }
    };

    memCache = { ts: now, data };
    setSetting('fuel_prices_cache', JSON.stringify(data));
    return data;
  } catch (err) {
    // Fall back to stale DB cache if available
    try {
      const saved = getSetting('fuel_prices_cache', '');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.prices) {
          return { ...parsed, stale: true, error: err.message };
        }
      }
    } catch {
      // ignore
    }
    return {
      source: 'holtankoljak.hu',
      fetchedAt: null,
      prices: { benzin95: null, benzin100: null, gazolaj: null },
      error: err.message
    };
  }
}

export function pickDefaultPrice(fuelType, priceData) {
  const p = priceData?.prices || {};
  if (fuelType === 'dizel' && p.gazolaj?.avg) {
    return { price: p.gazolaj.avg, grade: 'Gázolaj' };
  }
  if ((fuelType === 'benzin' || fuelType === 'hibrid') && p.benzin95?.avg) {
    return { price: p.benzin95.avg, grade: '95-ös benzin' };
  }
  return { price: null, grade: '' };
}
