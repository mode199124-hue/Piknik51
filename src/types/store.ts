export interface Category {
  id: string;
  name: string;
  subtitle: string;
  image: string;
  order: number;
}

export type HeroSlideActionType = 'category' | 'url' | 'phone' | 'none';
export type HeroSlideImageLayout = 'backdrop' | 'poster';

export interface HeroSlide {
  id: string;
  enabled: boolean;
  order: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  location?: string;
  image: string;
  imageLayout?: HeroSlideImageLayout;
  actionType: HeroSlideActionType;
  actionValue: string;
  ctaLabel: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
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
  discount?: number;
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
  // Режим работы и экстренная пауза
  ordersPaused: boolean;
  ordersPausedReason: string;
  workStartTime: string;
  workEndTime: string;
  orderCutoffTime: string;
  workHoursLabel: string;
  deliveryHoursLabel: string;
  sundayDeliveryEnabled: boolean;
  deliverySlots: string[];

  // Доставка и скидки
  minDeliveryOrder: number;
  deliveryFee: number;
  freeDeliveryFrom: number;
  pickupDiscountPercent: number;
  deliveryNote: string;

  // Получение и оплата
  allowDelivery: boolean;
  allowPickup: boolean;
  allowCardPayment: boolean;
  allowCashPayment: boolean;
  pickupNote: string;

  // Контакты и акции
  phone: string;
  vkUrl: string;
  partnerUrl: string;
  partnerLinkLabel: string;
  promoNote: string;

  // Уведомления
  telegramNotifyNewOrders: boolean;
  telegramNotifyStatusChanges: boolean;
  telegramDailyReportEnabled: boolean;
  telegramDailyReportHour: number;
  maxNotifyNewOrders: boolean;
  maxNotifyStatusChanges: boolean;
  maxReminderMinutes: number;
  deliveryReminderEnabled: boolean;
  vkNotifyNewOrders: boolean;

  // Анонс-баннер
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
  ordersPaused: false,
  ordersPausedReason: 'Приём заказов временно приостановлен. Пожалуйста, попробуйте чуть позже.',
  workStartTime: '10:30',
  workEndTime: '18:30',
  orderCutoffTime: '18:00',
  workHoursLabel: 'Ежедневно с 10:30 до 18:30',
  deliveryHoursLabel: 'Пн–Сб с 10:30 до 18:30 (воскресенье — выходной)',
  sundayDeliveryEnabled: false,
  deliverySlots: ['10:30 – 12:30', '12:30 – 14:30', '14:30 – 16:30', '16:30 – 18:30'],

  minDeliveryOrder: 1000,
  deliveryFee: 200,
  freeDeliveryFrom: 1500,
  pickupDiscountPercent: 0,
  deliveryNote:
    'Доставка по г. Кандалакша — 200 ₽, бесплатно от 1 500 ₽. По воскресеньям доставка не осуществляется.',

  allowDelivery: true,
  allowPickup: true,
  allowCardPayment: true,
  allowCashPayment: true,
  pickupNote: 'Самовывоз из магазинов на ул. Советская, д. 5 или ул. Комсомольская, д. 13А.',

  phone: '+7 (911) 063-47-85',
  vkUrl: 'https://vk.com/piknik_knd',
  partnerUrl: 'https://edaknd.ru',
  partnerLinkLabel: 'Хот-доги, шаверма',
  promoNote: '',

  telegramNotifyNewOrders: true,
  telegramNotifyStatusChanges: true,
  telegramDailyReportEnabled: true,
  telegramDailyReportHour: 20,
  maxNotifyNewOrders: true,
  maxNotifyStatusChanges: true,
  maxReminderMinutes: 10,
  deliveryReminderEnabled: true,
  vkNotifyNewOrders: true,

  announcementEnabled: false,
  announcementText: '🔥 Горячие пельмени, бургеры, хот-доги и шаурма с доставкой в Кандалакше!',
  announcementLinkText: 'Перейти на edaknd.ru',
  announcementLinkUrl: 'https://edaknd.ru',
};

export function safeExternalHttpUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function phoneToTelHref(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return 'tel:+79110634785';
  const normalized = digits.startsWith('8') && digits.length === 11 ? `7${digits.slice(1)}` : digits;
  return `tel:+${normalized}`;
}

export function parseTimeHHMM(raw: unknown, fallback: string): {
  text: string;
  hour: number;
  minute: number;
  totalMinutes: number;
} {
  const str = typeof raw === 'string' ? raw.trim() : '';
  const match = str.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  const chosen = match ? `${match[1].padStart(2, '0')}:${match[2]}` : fallback;
  const [h, m] = chosen.split(':').map(Number);
  return {
    text: chosen,
    hour: h,
    minute: m,
    totalMinutes: h * 60 + m,
  };
}

export function normalizeStoreSettings(raw?: Partial<StoreSettings> | null): StoreSettings {
  const r = raw || {};
  const allowDelivery = r.allowDelivery !== false;
  const allowPickup = r.allowPickup !== false || !allowDelivery;
  const allowCardPayment = r.allowCardPayment !== false;
  const allowCashPayment = r.allowCashPayment !== false || !allowCardPayment;
  const rawSlots = Array.isArray(r.deliverySlots)
    ? r.deliverySlots.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean).slice(0, 12)
    : [];

  return {
    ordersPaused: r.ordersPaused === true,
    ordersPausedReason:
      typeof r.ordersPausedReason === 'string' && r.ordersPausedReason.trim()
        ? r.ordersPausedReason.trim().slice(0, 240)
        : DEFAULT_STORE_SETTINGS.ordersPausedReason,
    workStartTime: parseTimeHHMM(r.workStartTime, DEFAULT_STORE_SETTINGS.workStartTime).text,
    workEndTime: parseTimeHHMM(r.workEndTime, DEFAULT_STORE_SETTINGS.workEndTime).text,
    orderCutoffTime: parseTimeHHMM(r.orderCutoffTime, DEFAULT_STORE_SETTINGS.orderCutoffTime).text,
    workHoursLabel:
      typeof r.workHoursLabel === 'string' && r.workHoursLabel.trim()
        ? r.workHoursLabel.trim().slice(0, 120)
        : DEFAULT_STORE_SETTINGS.workHoursLabel,
    deliveryHoursLabel:
      typeof r.deliveryHoursLabel === 'string' && r.deliveryHoursLabel.trim()
        ? r.deliveryHoursLabel.trim().slice(0, 140)
        : DEFAULT_STORE_SETTINGS.deliveryHoursLabel,
    sundayDeliveryEnabled: r.sundayDeliveryEnabled === true,
    deliverySlots: rawSlots.length > 0 ? rawSlots : DEFAULT_STORE_SETTINGS.deliverySlots,

    minDeliveryOrder:
      typeof r.minDeliveryOrder === 'number' && Number.isFinite(r.minDeliveryOrder)
        ? Math.max(0, Math.min(50000, Math.round(r.minDeliveryOrder)))
        : DEFAULT_STORE_SETTINGS.minDeliveryOrder,
    deliveryFee:
      typeof r.deliveryFee === 'number' && Number.isFinite(r.deliveryFee)
        ? Math.max(0, Math.min(5000, Math.round(r.deliveryFee)))
        : DEFAULT_STORE_SETTINGS.deliveryFee,
    freeDeliveryFrom:
      typeof r.freeDeliveryFrom === 'number' && Number.isFinite(r.freeDeliveryFrom)
        ? Math.max(0, Math.min(100000, Math.round(r.freeDeliveryFrom)))
        : DEFAULT_STORE_SETTINGS.freeDeliveryFrom,
    pickupDiscountPercent:
      typeof r.pickupDiscountPercent === 'number' && Number.isFinite(r.pickupDiscountPercent)
        ? Math.max(0, Math.min(30, Math.round(r.pickupDiscountPercent)))
        : DEFAULT_STORE_SETTINGS.pickupDiscountPercent,
    deliveryNote:
      typeof r.deliveryNote === 'string' && r.deliveryNote.trim()
        ? r.deliveryNote.trim().slice(0, 320)
        : DEFAULT_STORE_SETTINGS.deliveryNote,

    allowDelivery,
    allowPickup,
    allowCardPayment,
    allowCashPayment,
    pickupNote:
      typeof r.pickupNote === 'string' && r.pickupNote.trim()
        ? r.pickupNote.trim().slice(0, 320)
        : DEFAULT_STORE_SETTINGS.pickupNote,

    phone:
      typeof r.phone === 'string' && r.phone.trim()
        ? r.phone.trim().slice(0, 40)
        : DEFAULT_STORE_SETTINGS.phone,
    vkUrl: safeExternalHttpUrl(r.vkUrl, DEFAULT_STORE_SETTINGS.vkUrl),
    partnerUrl: safeExternalHttpUrl(r.partnerUrl, DEFAULT_STORE_SETTINGS.partnerUrl),
    partnerLinkLabel:
      typeof r.partnerLinkLabel === 'string' && r.partnerLinkLabel.trim()
        ? r.partnerLinkLabel.trim().slice(0, 60)
        : DEFAULT_STORE_SETTINGS.partnerLinkLabel,
    promoNote:
      typeof r.promoNote === 'string' ? r.promoNote.trim().slice(0, 320) : DEFAULT_STORE_SETTINGS.promoNote,

    telegramNotifyNewOrders: r.telegramNotifyNewOrders !== false,
    telegramNotifyStatusChanges: r.telegramNotifyStatusChanges !== false,
    telegramDailyReportEnabled: r.telegramDailyReportEnabled !== false,
    telegramDailyReportHour:
      typeof r.telegramDailyReportHour === 'number' && Number.isFinite(r.telegramDailyReportHour)
        ? Math.max(12, Math.min(23, Math.round(r.telegramDailyReportHour)))
        : DEFAULT_STORE_SETTINGS.telegramDailyReportHour,
    maxNotifyNewOrders: r.maxNotifyNewOrders !== false,
    maxNotifyStatusChanges: r.maxNotifyStatusChanges !== false,
    maxReminderMinutes:
      typeof r.maxReminderMinutes === 'number' && Number.isFinite(r.maxReminderMinutes)
        ? Math.max(0, Math.min(120, Math.round(r.maxReminderMinutes)))
        : DEFAULT_STORE_SETTINGS.maxReminderMinutes,
    deliveryReminderEnabled: r.deliveryReminderEnabled !== false,
    vkNotifyNewOrders: r.vkNotifyNewOrders !== false,

    announcementEnabled: r.announcementEnabled === true,
    announcementText:
      typeof r.announcementText === 'string' && r.announcementText.trim()
        ? r.announcementText.trim().slice(0, 260)
        : DEFAULT_STORE_SETTINGS.announcementText,
    announcementLinkText:
      typeof r.announcementLinkText === 'string' && r.announcementLinkText.trim()
        ? r.announcementLinkText.trim().slice(0, 80)
        : DEFAULT_STORE_SETTINGS.announcementLinkText,
    announcementLinkUrl: safeExternalHttpUrl(
      r.announcementLinkUrl,
      DEFAULT_STORE_SETTINGS.announcementLinkUrl,
    ),
  };
}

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

export function getMoscowTimeInfo(cutoffTime: string = '18:00'): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateIso: string;
  timeStr: string;
  isAfter18: boolean;
  isAfterCutoff: boolean;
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
  const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const cutoff = parseTimeHHMM(cutoffTime, '18:00');
  const nowMinutes = hour * 60 + minute;

  return {
    year,
    month,
    day,
    hour,
    minute,
    dateIso,
    timeStr,
    isAfter18: hour >= 18,
    isAfterCutoff: nowMinutes >= cutoff.totalMinutes,
  };
}

export function getStoreOpenStatus(settings: StoreSettings): {
  isPaused: boolean;
  isOpenWindow: boolean;
  canOrderForToday: boolean;
  mskTimeStr: string;
  statusText: string;
} {
  const msk = getMoscowTimeInfo(settings.orderCutoffTime);
  const start = parseTimeHHMM(settings.workStartTime, '10:30');
  const end = parseTimeHHMM(settings.workEndTime, '18:30');
  const nowMinutes = msk.hour * 60 + msk.minute;
  const isOpenWindow = nowMinutes >= start.totalMinutes && nowMinutes < end.totalMinutes;
  const canOrderForToday = !settings.ordersPaused && !msk.isAfterCutoff;

  let statusText = 'Открыто, приём заказов идёт';
  if (settings.ordersPaused) {
    statusText = 'Приём заказов на экстренной паузе';
  } else if (msk.isAfterCutoff) {
    statusText = `Приём на сегодня завершён (после ${settings.orderCutoffTime} МСК), можно оформить на завтра`;
  } else if (!isOpenWindow) {
    statusText = `Сейчас нерабочее время (открытие в ${settings.workStartTime} МСК), можно оформить предзаказ`;
  }

  return {
    isPaused: settings.ordersPaused,
    isOpenWindow,
    canOrderForToday,
    mskTimeStr: msk.timeStr,
    statusText,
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
  options?: {
    orderCutoffTime?: string;
    sundayDeliveryEnabled?: boolean;
  },
): DeliveryDayOption[] {
  const cutoffStr = options?.orderCutoffTime || '18:00';
  const sundayEnabled = options?.sundayDeliveryEnabled === true;
  const msk = getMoscowTimeInfo(cutoffStr);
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

    if (isToday && msk.isAfterCutoff) {
      disabled = true;
      disabledReason = `после ${cutoffStr}`;
      subLabel = `после ${cutoffStr}`;
    }

    if (deliveryType === 'delivery' && isSunday && !sundayEnabled) {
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


