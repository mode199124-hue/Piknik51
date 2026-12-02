export interface Category {
  id: string;
  name: string;
  subtitle: string;
  image: string;
  order: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  price: number;
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  subcategory?: string;
  price: number;
  unit: string;
  minOrder: number;
  description: string;
  image: string;
  tag?: string;
  isHit?: boolean;
  isNew?: boolean;
  inStock: boolean;
  popularScore: number;
  variants?: ProductVariant[];
}

export function getProductStep(product: Pick<Product, 'unit'>): number {
  return product.unit === 'кг' ? 0.1 : 1;
}

export function getInitialOrderWeight(product: Pick<Product, 'unit'>): number {
  return product.unit === 'кг' ? 0.5 : 1;
}

export function getMinOrder(product: Pick<Product, 'unit'>): number {
  return product.unit === 'кг' ? 0.1 : 1;
}

export function isWholeFishSizeProduct(product: Pick<Product, 'id' | 'variants'>): boolean {
  if (product.id === '286458') return true;
  if (!product.variants || product.variants.length === 0) return false;
  return product.variants.every((v) => /^\d+\s*\/\s*\d+/.test(v.label.trim()));
}

export function getWholeFishAvgWeight(variant?: Pick<ProductVariant, 'id' | 'label'>): number {
  const source = `${variant?.label || ''} ${variant?.id || ''}`;
  const match = source.match(/(\d+(?:[.,]\d+)?)\s*[-/]\s*(\d+(?:[.,]\d+)?)/);
  if (match) {
    const a = Number(match[1].replace(',', '.'));
    const b = Number(match[2].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b >= a) {
      return Math.round(((a + b) / 2) * 10) / 10;
    }
  }
  return 2.5;
}

export function formatQuantity(qty: number, unit?: string): string {
  const rounded = Math.round(qty * 10) / 10;
  const formatted = String(rounded).replace('.', ',');
  return unit ? `${formatted} ${unit}` : formatted;
}

export function pluralizeRu(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(count) % 100;
  const n1 = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (n1 > 1 && n1 < 5) return few;
  if (n1 === 1) return one;
  return many;
}

export function getProductDisplayPrice(product: Pick<Product, 'price' | 'variants'>): number {
  if (product.variants && product.variants.length > 0) {
    return Math.min(...product.variants.map((v) => v.price));
  }
  return product.price;
}

export function getCartItemUnitPrice(item: CartItem): number {
  if (item.variantId && item.product.variants?.length) {
    const matched = item.product.variants.find((v) => v.id === item.variantId);
    if (matched) return matched.price;
  }
  return item.product.price;
}

export function normalizeSearchText(text: string): string {
  return text.trim().toLowerCase().replace(/ё/g, 'е');
}

export interface CartItem {
  key: string;
  product: Product;
  quantity: number;
  variantId?: string;
  variantLabel?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  unit: string;
  quantity: number;
  image: string;
  variantId?: string;
  variantLabel?: string;
}

export type OrderStatus =
  | 'Новый'
  | 'Принят'
  | 'В сборке'
  | 'В доставке'
  | 'Доставляется'
  | 'Выполнен'
  | 'Завершён'
  | 'Отменён';

export interface Order {
  id: string;
  orderNumber: string;
  createdAt: string;
  statusUpdatedAt?: string;
  customerName: string;
  phone: string;
  email?: string;
  deliveryType: 'delivery' | 'pickup';
  city: string;
  address: string;
  apartment?: string;
  deliveryDate: string;
  deliveryDateIso?: string;
  deliverySlot: string;
  paymentMethod: 'card' | 'cash';
  cashChange?: string;
  comment?: string;
  consentAccepted: boolean;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  trackingFinished?: boolean;
  trackingFinishedAt?: string;
  completedByCustomer?: boolean;
  cancelledByCustomer?: boolean;
  viewToken?: string;
  sourcePlatform?: 'telegram' | 'max' | 'web';
  customerTelegramChatId?: string;
  customerMaxChatId?: string;
  customerUsername?: string;
}

export interface DeliveryOption {
  id: 'city' | 'pickup';
  name: string;
  minOrder: number;
  deliveryFee: number;
  freeFrom: number | null;
  timing: string;
  note: string;
}

export interface StoreSettings {
  announcementEnabled: boolean;
  announcementText: string;
  announcementLinkText: string;
  announcementLinkUrl: string;
}

export interface ContestWinner {
  place: number;
  orderId?: string;
  orderNumber: string;
  customerName?: string;
  maskedName: string;
  phone?: string;
  total: number;
  createdAt: string;
}

export interface ContestDrawHistory {
  id: string;
  drawnAt: string;
  title: string;
  startDate: string;
  endDate: string;
  winnersCount: number;
  eligibleOrdersCount: number;
  winners: ContestWinner[];
}

export interface ContestConfig {
  enabled: boolean;
  title: string;
  prizeDescription: string;
  startDate: string;
  endDate: string;
  winnersCount: number;
  minOrderTotal: number;
  ticketMode: 'per_order' | 'per_step';
  ticketStepAmount: number;
  showPublicWinners: boolean;
  lastDraw?: ContestDrawHistory | null;
  drawHistory?: ContestDrawHistory[];
}

export interface VkPostItem {
  id: string;
  postId: number;
  ownerId: number;
  date: number;
  text: string;
  isPinned?: boolean;
  isRepost?: boolean;
  url: string;
  photos: string[];
  hasVideo?: boolean;
  videoPreview?: string;
  likesCount?: number;
  viewsCount?: number;
  repostsCount?: number;
}

export interface VkFeedConfig {
  enabled: boolean;
  groupDomain: string;
  sectionTitle: string;
  postsCount: number;
  includeReposts: boolean;
  onlyWithPhotos: boolean;
  hiddenPostIds: string[];
}

export interface VkFeedResponse {
  enabled: boolean;
  configured: boolean;
  groupDomain: string;
  groupName: string;
  groupAvatar?: string;
  groupUrl: string;
  sectionTitle: string;
  posts: VkPostItem[];
  updatedAt?: string;
}

export interface DailyVisitStats {
  dateIso: string;
  views: number;
  uniqueVisitors: number;
  platforms: {
    web: number;
    pwa: number;
    telegram: number;
    max: number;
  };
}

export type ActivityEventType =
  | 'visit'
  | 'category_select'
  | 'search'
  | 'product_view'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'open_cart'
  | 'start_checkout'
  | 'order_submit';

export type AnalyticsPlatform = 'web' | 'pwa' | 'telegram' | 'max';

export interface ActivityEventRecord {
  id: string;
  ts: number;
  dateIso: string;
  hourMsk: number;
  visitorId: string;
  platform: AnalyticsPlatform;
  type: ActivityEventType;
  productId?: string;
  productName?: string;
  categoryId?: string;
  categoryName?: string;
  quantity?: number;
  unit?: string;
  amount?: number;
  query?: string;
}

export interface ProductBehaviorStat {
  productId: string;
  productName: string;
  views: number;
  adds: number;
  removes: number;
  totalQty: number;
  unit?: string;
  totalAmount: number;
}

export interface CategoryBehaviorStat {
  categoryId: string;
  categoryName: string;
  clicks: number;
}

export interface SearchQueryStat {
  query: string;
  count: number;
  lastTs: number;
}

export interface ActiveVisitorSummary {
  visitorId: string;
  platform: AnalyticsPlatform;
  lastTs: number;
  lastActionType: ActivityEventType;
  lastDetail?: string;
  eventsCount: number;
}

export interface HourlyActivityBucket {
  hour: number;
  visits: number;
  adds: number;
  orders: number;
}

export interface BehaviorAnalyticsSummary {
  activeVisitorsNow: ActiveVisitorSummary[];
  funnel: {
    visits: number;
    productViewVisitors: number;
    productViewEvents: number;
    addToCartVisitors: number;
    addToCartEvents: number;
    openCartVisitors: number;
    openCartEvents: number;
    checkoutVisitors: number;
    checkoutEvents: number;
    orderCount: number;
  };
  topAddedProducts: ProductBehaviorStat[];
  topViewedProducts: ProductBehaviorStat[];
  topCategories: CategoryBehaviorStat[];
  topSearches: SearchQueryStat[];
  hourlyActivity: HourlyActivityBucket[];
  recentEvents: ActivityEventRecord[];
}

export interface VisitAnalyticsSummary {
  period: {
    uniqueVisitors: number;
    totalViews: number;
    platforms: {
      web: number;
      pwa: number;
      telegram: number;
      max: number;
    };
    daily: DailyVisitStats[];
  };
  today: {
    dateIso: string;
    uniqueVisitors: number;
    views: number;
  };
  yesterday: {
    dateIso: string;
    uniqueVisitors: number;
    views: number;
  };
  allTime: {
    uniqueVisitors: number;
    totalViews: number;
  };
  behavior?: BehaviorAnalyticsSummary;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  announcementEnabled: false,
  announcementText: '🔥 Горячие пельмени, бургеры, хот-доги и шаурма с доставкой в Кандалакше!',
  announcementLinkText: 'Перейти на edaknd.ru',
  announcementLinkUrl: 'https://edaknd.ru',
};

export const STORE_INFO = {
  brand: 'ПИКНИК',
  domain: 'edaknd.ru',
  foundedYear: 1995,
  city: 'г. Кандалакша, Мурманская область',
  phone: '+7 (911) 063-47-85',
  phoneHref: 'tel:+79110634785',
  hours: 'Ежедневно с 10:30 до 18:30',
  deliveryHours: 'Пн–Сб с 10:30 до 18:30 (воскресенье — выходной)',
  minDeliveryOrder: 1000,
  deliveryFee: 200,
  freeDeliveryFrom: 1500,
  logo: '/assets/piknik/logo.png',
  heroFallback: '/assets/piknik/bgm.webp',
  vkUrl: 'https://vk.com/piknik_knd',
  partnerUrl: 'https://edaknd.ru',
  addresses: [
    {
      id: 'sovetskaya',
      title: 'Магазин и пункт самовывоза № 1',
      street: 'г. Кандалакша, ул. Советская, д. 5',
      shortStreet: 'ул. Советская, д. 5',
      hours: 'Ежедневно с 10:30 до 18:30',
      lat: 67.1566,
      lng: 32.4113,
    },
    {
      id: 'komsomolskaya',
      title: 'Магазин и пункт самовывоза № 2',
      street: 'г. Кандалакша, ул. Комсомольская, д. 13А',
      shortStreet: 'ул. Комсомольская, д. 13А',
      hours: 'Ежедневно с 10:30 до 18:30',
      lat: 67.1552,
      lng: 32.4264,
    },
  ],
};

export const LEGAL_REQUISITES = {
  fullName: 'Индивидуальный предприниматель Данилов Евгений Львович',
  shortName: 'ИП Данилов Евгений Львович',
  legalAddress: 'Мурманская обл., г. Кандалакша, ул. Набережная, д. 145, кв. 50',
  actualAddress: 'Мурманская обл., г. Кандалакша, ул. Советская, д. 5',
  postalAddress: 'Мурманская обл., г. Кандалакша, ул. Набережная, д. 145, кв. 50',
  inn: '510203726101',
  ogrnip: '324510000022371',
  okpo: '2035186218',
  okato: '47202501000',
  oktmo: '47608101001',
  bankName: 'ФИЛИАЛ "САНКТ-ПЕТЕРБУРГСКИЙ" АО "АЛЬФА-БАНК"',
  corrAccount: '30101810600000000786',
  bik: '044030786',
  settlementAccount: '40802810432160009315',
  bankInn: '7728168971',
  bankKpp: '780443001',
  email: 'mr.eud2011@yandex.ru',
  phone: '+7 (911) 063-47-85',
};

export const DELIVERY_OPTIONS: DeliveryOption[] = [
  {
    id: 'city',
    name: 'Доставка по городу',
    minOrder: 1000,
    deliveryFee: 200,
    freeFrom: 1500,
    timing: 'Пн–Сб с 10:30 до 18:30 · Воскресенье — выходной',
    note: 'Доставка по г. Кандалакша — 200 ₽, бесплатно от 1 500 ₽. По воскресеньям доставка не осуществляется.',
  },
  {
    id: 'pickup',
    name: 'Самовывоз',
    minOrder: 0,
    deliveryFee: 0,
    freeFrom: 0,
    timing: 'Ежедневно с 10:30 до 18:30',
    note: 'Самовывоз из магазинов на ул. Советская, д. 5 или ул. Комсомольская, д. 13А.',
  },
];

export const DELIVERY_TIME_SLOTS = [
  '10:30 – 12:30',
  '12:30 – 14:30',
  '14:30 – 16:30',
  '16:30 – 18:30',
];

export function getMoscowTimeInfo(): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateIso: string;
  isAfter18: boolean;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
  const year = getNum('year');
  const month = getNum('month');
  const day = getNum('day');
  const rawHour = getNum('hour');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = getNum('minute');
  const dateIso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    dateIso,
    isAfter18: hour >= 18,
  };
}

export interface DeliveryDayOption {
  value: string;
  label: string;
  subLabel: string;
  isToday: boolean;
  isSunday: boolean;
  disabled: boolean;
  disabledReason?: string;
}

export function getNextDeliveryDays(
  deliveryType: 'delivery' | 'pickup' = 'delivery',
  dayCount: number = 4,
): DeliveryDayOption[] {
  const msk = getMoscowTimeInfo();
  const formatter = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: 'numeric',
    month: 'long',
  });
  const weekdayFmt = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    weekday: 'short',
  });

  const results: DeliveryDayOption[] = [];
  // Base UTC noon of Moscow calendar date to step days safely without DST/timezone drift
  const baseNoonUtc = Date.UTC(msk.year, msk.month - 1, msk.day, 12, 0, 0);

  for (let offset = 0; offset < dayCount; offset++) {
    const d = new Date(baseNoonUtc + offset * 24 * 60 * 60 * 1000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const localIso = `${yyyy}-${mm}-${dd}`;
    const dateText = formatter.format(d);
    const isSunday = d.getUTCDay() === 0;
    const isToday = offset === 0;
    const isTomorrow = offset === 1;

    let prefix = isToday ? 'Сегодня' : isTomorrow ? 'Завтра' : weekdayFmt.format(d);
    if (isSunday) {
      if (isToday) prefix = 'Сегодня (вс)';
      else if (isTomorrow) prefix = 'Завтра (вс)';
      else prefix = 'Вс';
    }

    let disabled = false;
    let disabledReason = '';
    let subLabel = dateText;

    if (isToday && msk.isAfter18) {
      disabled = true;
      disabledReason = 'после 18:00';
      subLabel = 'после 18:00';
    }

    if (deliveryType === 'delivery' && isSunday) {
      disabled = true;
      disabledReason = 'вс — нет доставки';
      subLabel = 'нет доставки';
    }

    results.push({
      value: localIso,
      label: `${prefix}, ${dateText}`,
      subLabel,
      isToday,
      isSunday,
      disabled,
      disabledReason,
    });
  }

  return results;
}

export function getNextThreeDeliveryDays(
  deliveryType: 'delivery' | 'pickup' = 'delivery',
): DeliveryDayOption[] {
  return getNextDeliveryDays(deliveryType, 4);
}

export function formatPrice(value: number): string {
  return `${new Intl.NumberFormat('ru-RU').format(value)} ₽`;
}

export interface SavedAddress {
  id: string;
  label?: string;
  address: string;
  apartment?: string;
  lat?: number;
  lng?: number;
}

export const SAVED_ADDRESSES_KEY = 'piknik51_saved_addresses_v1';
const LEGACY_PROFILE_KEY = 'piknik51_customer_profile_v1';

function normalizeAddrPart(val?: string): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isPickupStoreAddress(addr: string): boolean {
  const norm = normalizeAddrPart(addr);
  return STORE_INFO.addresses.some((s) => normalizeAddrPart(s.street) === norm);
}

export function loadSavedAddresses(): SavedAddress[] {
  try {
    const raw = localStorage.getItem(SAVED_ADDRESSES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is SavedAddress =>
            Boolean(item && typeof item.id === 'string' && typeof item.address === 'string' && item.address.trim()),
        );
      }
    }

    // Seed once from legacy single-address profile if present
    const legacyRaw = localStorage.getItem(LEGACY_PROFILE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as { address?: string; apartment?: string };
      const addr = typeof legacy.address === 'string' ? legacy.address.trim() : '';
      const apt = typeof legacy.apartment === 'string' ? legacy.apartment.trim() : '';
      if (addr && !isPickupStoreAddress(addr)) {
        const seeded: SavedAddress[] = [
          {
            id: `addr_${Date.now().toString(36)}`,
            address: addr,
            ...(apt ? { apartment: apt } : {}),
          },
        ];
        localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(seeded));
        return seeded;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

export function upsertSavedAddress(input: {
  address: string;
  apartment?: string;
  label?: string;
  lat?: number;
  lng?: number;
}): SavedAddress[] {
  const cleanAddr = input.address.trim();
  const cleanApt = (input.apartment || '').trim();
  const cleanLabel = (input.label || '').trim();
  if (!cleanAddr || isPickupStoreAddress(cleanAddr)) {
    return loadSavedAddresses();
  }

  const current = loadSavedAddresses();
  const normAddr = normalizeAddrPart(cleanAddr);
  const normApt = normalizeAddrPart(cleanApt);

  const existingIdx = current.findIndex(
    (item) =>
      normalizeAddrPart(item.address) === normAddr &&
      normalizeAddrPart(item.apartment) === normApt,
  );

  let next: SavedAddress[];
  if (existingIdx !== -1) {
    const existing = current[existingIdx];
    const updated: SavedAddress = {
      ...existing,
      address: cleanAddr,
      ...(cleanApt ? { apartment: cleanApt } : { apartment: undefined }),
      ...(cleanLabel ? { label: cleanLabel } : {}),
      ...(typeof input.lat === 'number' && typeof input.lng === 'number'
        ? { lat: input.lat, lng: input.lng }
        : {}),
    };
    next = [updated, ...current.filter((_, idx) => idx !== existingIdx)];
  } else {
    const created: SavedAddress = {
      id: `addr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      address: cleanAddr,
      ...(cleanApt ? { apartment: cleanApt } : {}),
      ...(cleanLabel ? { label: cleanLabel } : {}),
      ...(typeof input.lat === 'number' && typeof input.lng === 'number'
        ? { lat: input.lat, lng: input.lng }
        : {}),
    };
    next = [created, ...current].slice(0, 8);
  }

  try {
    localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function saveSavedAddressesList(list: SavedAddress[]): SavedAddress[] {
  const deduped = mergeSavedAddresses(list, []);
  try {
    localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(deduped));
  } catch {
    // Ignore storage quota errors
  }
  return deduped;
}

export function mergeSavedAddresses(
  primary: SavedAddress[],
  secondary: SavedAddress[],
): SavedAddress[] {
  const seen = new Set<string>();
  const out: SavedAddress[] = [];
  for (const item of [...primary, ...secondary]) {
    if (!item || typeof item.address !== 'string') continue;
    const addr = item.address.trim();
    if (!addr || isPickupStoreAddress(addr)) continue;
    const apt = (item.apartment || '').trim();
    const key = `${normalizeAddrPart(addr)}|${normalizeAddrPart(apt)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: item.id || `addr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      address: addr,
      ...(apt ? { apartment: apt } : {}),
      ...(item.label ? { label: item.label.trim() } : {}),
      ...(typeof item.lat === 'number' && typeof item.lng === 'number'
        ? { lat: item.lat, lng: item.lng }
        : {}),
    });
    if (out.length >= 8) break;
  }
  return out;
}

export function removeSavedAddress(id: string): SavedAddress[] {
  const next = loadSavedAddresses().filter((item) => item.id !== id);
  try {
    localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export interface ServerCustomerProfile {
  customerName: string;
  phone: string;
  address: string;
  apartment: string;
  savedAddresses: SavedAddress[];
}

export async function fetchServerCustomerProfile(identity: {
  visitorId?: string;
  platform?: string;
  userId?: string;
}): Promise<ServerCustomerProfile | null> {
  try {
    const params = new URLSearchParams();
    if (identity.visitorId) params.set('visitorId', identity.visitorId);
    if (identity.platform) params.set('platform', identity.platform);
    if (identity.userId) params.set('userId', identity.userId);
    const res = await fetch(`/api/customer/profile?${params.toString()}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerCustomerProfile;
  } catch {
    return null;
  }
}

export async function saveServerCustomerProfile(
  identity: {
    visitorId?: string;
    platform?: string;
    userId?: string;
  },
  data: {
    customerName?: string;
    phone?: string;
    address?: string;
    apartment?: string;
    savedAddresses?: SavedAddress[];
    replaceAddresses?: boolean;
  },
): Promise<ServerCustomerProfile | null> {
  try {
    const res = await fetch('/api/customer/profile', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(identity.visitorId ? { visitorId: identity.visitorId } : {}),
        ...(identity.platform ? { platform: identity.platform } : {}),
        ...(identity.userId ? { userId: identity.userId } : {}),
        ...data,
      }),
      keepalive: true,
    });
    if (!res.ok) return null;
    return (await res.json()) as ServerCustomerProfile;
  } catch {
    return null;
  }
}


