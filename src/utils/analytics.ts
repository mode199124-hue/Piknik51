import { ActivityEventType, AnalyticsPlatform } from '../types/store';

export const VISITOR_ID_STORAGE_KEY = 'piknik_visitor_id_v1';

let analyticsSuppressed = false;

export function setAnalyticsSuppressed(suppressed: boolean): void {
  analyticsSuppressed = suppressed;
}

export function isAnalyticsRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const search = new URLSearchParams(window.location.search);
  return path === '/admin' || path === '/admin/' || hash === '#admin' || search.has('admin');
}

export function getOrCreateVisitorId(): string {
  try {
    let visitorId = localStorage.getItem(VISITOR_ID_STORAGE_KEY) || '';
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(visitorId)) {
      visitorId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(VISITOR_ID_STORAGE_KEY, visitorId);
    }
    return visitorId;
  } catch {
    return '';
  }
}

export function detectAnalyticsPlatform(
  miniAppPlatform: string,
  isPwaInstalled: boolean,
): AnalyticsPlatform {
  if (miniAppPlatform === 'telegram') return 'telegram';
  if (miniAppPlatform === 'max') return 'max';
  if (isPwaInstalled) return 'pwa';
  return 'web';
}

export interface TrackEventPayload {
  type: Exclude<ActivityEventType, 'visit'>;
  platform: AnalyticsPlatform;
  productId?: string;
  productName?: string;
  categoryId?: string;
  categoryName?: string;
  quantity?: number;
  unit?: string;
  amount?: number;
  query?: string;
}

export function trackStoreEvent(payload: TrackEventPayload): void {
  if (analyticsSuppressed || isAnalyticsRoute()) return;
  const visitorId = getOrCreateVisitorId();

  const body = JSON.stringify({
    ...payload,
    ...(visitorId ? { visitorId } : {}),
  });

  try {
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // Ignore transient analytics failures
    });
  } catch {
    // Ignore errors
  }
}
