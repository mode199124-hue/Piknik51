import fs from 'fs';
import path from 'path';

const backupRoot = process.argv[2] || '/var/www/piknik-data';
const liveStorePath = path.join(backupRoot, 'live-store.json');
const prevSeedPath = path.join(backupRoot, 'prev-seed.json');
const newSeedPath = path.resolve('data', 'seedStore.json');
const targetStorePath = path.resolve('data', 'store.json');
const targetAnalyticsPath = path.resolve('data', 'analytics.json');

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    console.warn(`[deploy-merge] Failed to parse ${filePath}:`, err);
    return null;
  }
}

function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function mergeRecordsById(prevItems, newItems, liveItems) {
  const prevMap = new Map((Array.isArray(prevItems) ? prevItems : []).map((x) => [x.id, x]));
  const newList = Array.isArray(newItems) ? newItems : [];
  const liveList = Array.isArray(liveItems) ? liveItems : [];
  const liveMap = new Map(liveList.map((x) => [x.id, x]));
  const newIds = new Set(newList.map((x) => x.id));

  if (prevMap.size === 0) {
    // First deploy using smart merge: preserve all live catalog edits & add any new seed items
    const result = [...liveList];
    const seen = new Set(result.map((x) => x.id));
    for (const item of newList) {
      if (!seen.has(item.id)) {
        result.push(item);
        seen.add(item.id);
      }
    }
    return result;
  }

  const merged = [];
  for (const newItem of newList) {
    const prevItem = prevMap.get(newItem.id);
    const liveItem = liveMap.get(newItem.id);
    if (!prevItem) {
      // Newly added in repo seed
      merged.push(newItem);
    } else if (JSON.stringify(newItem) !== JSON.stringify(prevItem)) {
      // Intentionally updated in repo seed
      merged.push(newItem);
    } else {
      // Unchanged in repo seed -> preserve live production version (prices, stock, edits)
      merged.push(liveItem || newItem);
    }
  }

  // Keep custom items added directly via live admin panel
  for (const liveItem of liveList) {
    if (!newIds.has(liveItem.id) && !prevMap.has(liveItem.id)) {
      merged.push(liveItem);
    }
  }

  return merged;
}

function mergeAnalyticsData(existingAnalytics, legacyStore) {
  const visitAnalytics = {
    ...(existingAnalytics?.visitAnalytics && typeof existingAnalytics.visitAnalytics === 'object'
      ? existingAnalytics.visitAnalytics
      : {}),
  };

  const legacyVisits =
    legacyStore?.visitAnalytics && typeof legacyStore.visitAnalytics === 'object'
      ? legacyStore.visitAnalytics
      : {};

  for (const [dateIso, legacyRec] of Object.entries(legacyVisits)) {
    if (!legacyRec || typeof legacyRec !== 'object') continue;
    const curRec = visitAnalytics[dateIso];
    if (!curRec) {
      visitAnalytics[dateIso] = legacyRec;
      continue;
    }
    const visitorSet = new Set([
      ...(Array.isArray(curRec.visitorIds) ? curRec.visitorIds : []),
      ...(Array.isArray(legacyRec.visitorIds) ? legacyRec.visitorIds : []),
    ]);
    visitAnalytics[dateIso] = {
      dateIso,
      views: Math.max(Number(curRec.views) || 0, Number(legacyRec.views) || 0),
      visitorIds: Array.from(visitorSet).slice(0, 50000),
      platforms: {
        web: Math.max(Number(curRec.platforms?.web) || 0, Number(legacyRec.platforms?.web) || 0),
        pwa: Math.max(Number(curRec.platforms?.pwa) || 0, Number(legacyRec.platforms?.pwa) || 0),
        telegram: Math.max(
          Number(curRec.platforms?.telegram) || 0,
          Number(legacyRec.platforms?.telegram) || 0,
        ),
        max: Math.max(Number(curRec.platforms?.max) || 0, Number(legacyRec.platforms?.max) || 0),
      },
    };
  }

  const eventMap = new Map();
  const addEvents = (list) => {
    if (!Array.isArray(list)) return;
    for (const ev of list) {
      if (ev && typeof ev.id === 'string') {
        eventMap.set(ev.id, ev);
      }
    }
  };
  addEvents(legacyStore?.activityEvents);
  addEvents(existingAnalytics?.activityEvents);

  const cutoffTs = Date.now() - 45 * 24 * 60 * 60 * 1000;
  const activityEvents = Array.from(eventMap.values())
    .filter((ev) => typeof ev.ts === 'number' && ev.ts >= cutoffTs)
    .sort((a, b) => a.ts - b.ts)
    .slice(-2500);

  return { visitAnalytics, activityEvents };
}

const newSeed = readJsonSafe(newSeedPath);
const liveStore = readJsonSafe(liveStorePath);
const prevSeed = readJsonSafe(prevSeedPath);
const existingAnalytics = readJsonSafe(targetAnalyticsPath);

if (liveStore) {
  // Always extract/merge any legacy analytics from live-store.json into data/analytics.json
  const hasLegacyAnalytics =
    (liveStore.visitAnalytics && Object.keys(liveStore.visitAnalytics).length > 0) ||
    (Array.isArray(liveStore.activityEvents) && liveStore.activityEvents.length > 0);

  if (hasLegacyAnalytics || existingAnalytics) {
    const mergedAnalytics = mergeAnalyticsData(existingAnalytics, liveStore);
    writeJsonAtomic(targetAnalyticsPath, mergedAnalytics);
    console.log(
      `[deploy-merge] Analytics preserved: ${Object.keys(mergedAnalytics.visitAnalytics).length} days, ${mergedAnalytics.activityEvents.length} events`,
    );
  }

  const mergedCategories = mergeRecordsById(
    prevSeed?.categories,
    newSeed?.categories,
    liveStore.categories,
  );
  const mergedProducts = mergeRecordsById(
    prevSeed?.products,
    newSeed?.products,
    liveStore.products,
  );

  const {
    visitAnalytics: _legacyVisitAnalytics,
    activityEvents: _legacyActivityEvents,
    ...restLiveStore
  } = liveStore;

  const mergedStore = {
    ...restLiveStore,
    categories: mergedCategories,
    products: mergedProducts,
    orders: Array.isArray(liveStore.orders) ? liveStore.orders : [],
    ...(liveStore.settings ? { settings: liveStore.settings } : {}),
    ...(liveStore.contest ? { contest: liveStore.contest } : {}),
    ...(liveStore.vkFeed ? { vkFeed: liveStore.vkFeed } : {}),
    phoneToTelegramChat: liveStore.phoneToTelegramChat || {},
    phoneToMaxChat: liveStore.phoneToMaxChat || {},
    ...(typeof liveStore.telegramUpdateOffset === 'number'
      ? { telegramUpdateOffset: liveStore.telegramUpdateOffset }
      : {}),
    ...(typeof liveStore.lastDailyReportDate === 'string'
      ? { lastDailyReportDate: liveStore.lastDailyReportDate }
      : {}),
  };

  writeJsonAtomic(targetStorePath, mergedStore);
  console.log(
    `[deploy-merge] Store preserved: ${mergedStore.orders.length} orders, ${mergedStore.products.length} products, ${mergedStore.categories.length} categories`,
  );
} else {
  console.log('[deploy-merge] No live store backup found; fresh server initialization will use seedStore.json.');
}

if (newSeed) {
  writeJsonAtomic(prevSeedPath, newSeed);
}
