import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { VkMessagesStore } from './src/server/vkMessagesStore.ts';
import {
  VkBotsLongPollRunner,
  buildVkMessagesSendParams,
  buildVkOrderKeyboard,
  extractVkSendResponseIds,
  handleVkMessageEvent,
  isVkPrivatePeerId,
  sanitizeVkLogText,
  syncVkOrderMessagesForOrder,
  type VkInlineKeyboard,
} from './src/server/vkInteractive.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const REPO_DATA_DIR = path.resolve(__dirname, 'data');
const DATA_DIR = process.env.PIKNIK_DATA_DIR?.trim()
  ? path.resolve(process.env.PIKNIK_DATA_DIR.trim())
  : REPO_DATA_DIR;
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const ANALYTICS_PATH = path.join(DATA_DIR, 'analytics.json');
const CUSTOMERS_PATH = path.join(DATA_DIR, 'customers.json');
const SEED_PATH = path.join(REPO_DATA_DIR, 'seedStore.json');
const AUTH_PATH = path.join(DATA_DIR, 'auth.json');
const VK_MESSAGES_DB_PATH = path.join(DATA_DIR, 'piknik.db');
const UPLOADS_DIR = process.env.PIKNIK_UPLOADS_DIR?.trim()
  ? path.resolve(process.env.PIKNIK_UPLOADS_DIR.trim())
  : path.resolve(__dirname, 'public', 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
const vkMessagesStore = new VkMessagesStore(VK_MESSAGES_DB_PATH);

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export interface CategoryRecord {
  id: string;
  name: string;
  subtitle: string;
  image: string;
  order: number;
}

export interface HeroSlideRecord {
  id: string;
  enabled: boolean;
  order: number;
  eyebrow: string;
  title: string;
  subtitle: string;
  location?: string;
  image: string;
  imageLayout?: 'backdrop' | 'poster';
  actionType: 'category' | 'url' | 'phone' | 'none';
  actionValue: string;
  ctaLabel: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
}

export interface ProductVariantRecord {
  id: string;
  label: string;
  price: number;
}

export interface ProductRecord {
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
  variants?: ProductVariantRecord[];
}

export interface OrderItemRecord {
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

export interface TelegramMessageRef {
  chatId: string;
  messageId: number;
}

export interface OrderRecord {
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
  items: OrderItemRecord[];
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
  telegramMessages?: TelegramMessageRef[];
  maxReminderSentAt?: string;
  deliveryReminderSentAt?: string;
  sourcePlatform?: 'telegram' | 'max' | 'web';
  customerTelegramChatId?: string;
  customerMaxChatId?: string;
  customerUsername?: string;
}

interface AuthConfig {
  sessionSecret: string;
  passwordSalt?: string;
  passwordHash?: string;
  vkServiceToken?: string;
  vkCommunityToken?: string;
  maxBotToken?: string;
}

function loadAuthConfig(): AuthConfig {
  if (fs.existsSync(AUTH_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AUTH_PATH, 'utf-8')) as Partial<AuthConfig>;
      if (parsed.sessionSecret) {
        return {
          sessionSecret: parsed.sessionSecret,
          passwordSalt: parsed.passwordSalt,
          passwordHash: parsed.passwordHash,
          vkServiceToken: typeof parsed.vkServiceToken === 'string' ? parsed.vkServiceToken : undefined,
          vkCommunityToken:
            typeof parsed.vkCommunityToken === 'string' ? parsed.vkCommunityToken : undefined,
          maxBotToken: typeof parsed.maxBotToken === 'string' ? parsed.maxBotToken : undefined,
        };
      }
    } catch {
      // Regenerate below
    }
  }
  const initial: AuthConfig = {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  writeJsonAtomic(AUTH_PATH, initial);
  return initial;
}

function saveAuthConfig(cfg: AuthConfig): void {
  writeJsonAtomic(AUTH_PATH, cfg);
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  return loadAuthConfig().sessionSecret;
}

function isAdminPasswordConfigured(): boolean {
  if (process.env.ADMIN_PASSWORD?.trim()) return true;
  const auth = loadAuthConfig();
  return Boolean(auth.passwordHash && auth.passwordSalt);
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAdminPassword(candidate: string): boolean {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (envPassword) {
    const hashCandidate = crypto.createHash('sha256').update(candidate).digest('hex');
    const hashExpected = crypto.createHash('sha256').update(envPassword).digest('hex');
    return safeEqualString(hashCandidate, hashExpected);
  }
  const auth = loadAuthConfig();
  if (!auth.passwordHash || !auth.passwordSalt) return false;
  const derived = hashPasswordScrypt(candidate, auth.passwordSalt);
  return safeEqualString(derived, auth.passwordHash);
}

const ADMIN_COOKIE_NAME = 'piknik_admin_session';

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function createSignedSessionToken(): string {
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = `admin.${expiresAt}.${crypto.randomBytes(8).toString('hex')}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifySignedSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'admin') return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return false;
  const payload = `${parts[0]}.${parts[1]}.${parts[2]}`;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('hex');
  return safeEqualString(parts[3], expectedSig);
}

function isAdminRequest(req: Request): boolean {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearerToken = authHeader.slice(7).trim();
    if (verifySignedSessionToken(bearerToken)) return true;
  }
  const cookies = parseCookies(req);
  return verifySignedSessionToken(cookies[ADMIN_COOKIE_NAME]);
}

function setAdminSessionCookie(req: Request, res: Response): string {
  const token = createSignedSessionToken();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || forwardedProto.includes('https');
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
  return token;
}

function clearAdminSessionCookie(req: Request, res: Response): void {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || forwardedProto.includes('https');
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!isAdminRequest(req)) {
    res.status(401).json({ error: 'Требуется вход владельца магазина' });
    return;
  }
  next();
}

export interface StoreSettingsRecord {
  ordersPaused: boolean;
  ordersPausedReason: string;
  workStartTime: string;
  workEndTime: string;
  orderCutoffTime: string;
  workHoursLabel: string;
  deliveryHoursLabel: string;
  sundayDeliveryEnabled: boolean;
  deliverySlots: string[];

  minDeliveryOrder: number;
  deliveryFee: number;
  freeDeliveryFrom: number;
  pickupDiscountPercent: number;
  deliveryNote: string;

  allowDelivery: boolean;
  allowPickup: boolean;
  allowCardPayment: boolean;
  allowCashPayment: boolean;
  pickupNote: string;

  phone: string;
  vkUrl: string;
  partnerUrl: string;
  partnerLinkLabel: string;
  promoNote: string;

  telegramNotifyNewOrders: boolean;
  telegramNotifyStatusChanges: boolean;
  telegramDailyReportEnabled: boolean;
  telegramDailyReportHour: number;
  maxNotifyNewOrders: boolean;
  maxNotifyStatusChanges: boolean;
  maxReminderMinutes: number;
  deliveryReminderEnabled: boolean;
  vkNotifyNewOrders: boolean;

  announcementEnabled: boolean;
  announcementText: string;
  announcementLinkText: string;
  announcementLinkUrl: string;
}

const DEFAULT_SETTINGS: StoreSettingsRecord = {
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

export interface DailyVisitRecord {
  dateIso: string;
  views: number;
  visitorIds: string[];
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

export interface ActivityEventRecord {
  id: string;
  ts: number;
  dateIso: string;
  hourMsk: number;
  visitorId: string;
  platform: 'web' | 'pwa' | 'telegram' | 'max';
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

export interface ContestWinnerRecord {
  place: number;
  orderId: string;
  orderNumber: string;
  customerName: string;
  maskedName: string;
  phone: string;
  total: number;
  createdAt: string;
}

export interface ContestDrawHistoryRecord {
  id: string;
  drawnAt: string;
  title: string;
  startDate: string;
  endDate: string;
  winnersCount: number;
  eligibleOrdersCount: number;
  winners: ContestWinnerRecord[];
}

export interface ContestConfigRecord {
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
  lastDraw?: ContestDrawHistoryRecord | null;
  drawHistory?: ContestDrawHistoryRecord[];
}

export interface VkFeedConfigRecord {
  enabled: boolean;
  groupDomain: string;
  sectionTitle: string;
  postsCount: number;
  includeReposts: boolean;
  onlyWithPhotos: boolean;
  hiddenPostIds: string[];
}

export interface VkPostRecord {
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

interface BroadcastHistoryRecord {
  id: string;
  createdAt: string;
  isTest: boolean;
  text: string;
  imageUrl?: string;
  channels: { telegram: boolean; max: boolean };
  telegramTargeted: number;
  telegramSent: number;
  maxTargeted: number;
  maxSent: number;
}

export interface VkNotifyDiagnosticsRecord {
  at: string;
  event: 'order' | 'cancel' | 'reminder' | 'test';
  orderNumber?: string;
  status: 'sent' | 'partial' | 'skipped' | 'error';
  summary: string;
  targets: string[];
  succeeded: string[];
  failed: Array<{ peerId: string; errorCode?: number; error: string }>;
}

interface StoreDatabase {
  categories: CategoryRecord[];
  products: ProductRecord[];
  orders: OrderRecord[];
  heroSlides?: HeroSlideRecord[];
  settings?: StoreSettingsRecord;
  contest?: ContestConfigRecord;
  vkFeed?: VkFeedConfigRecord;
  telegramUpdateOffset?: number;
  lastDailyReportDate?: string;
  maxAdminChatIds?: string;
  vkAdminChatIds?: string;
  vkNotifyDiagnostics?: VkNotifyDiagnosticsRecord;
  phoneToTelegramChat?: Record<string, string>;
  phoneToMaxChat?: Record<string, string>;
  telegramBotUsers?: string[];
  maxBotUsers?: string[];
  broadcastHistory?: BroadcastHistoryRecord[];
  visitAnalytics?: Record<string, DailyVisitRecord>;
  activityEvents?: ActivityEventRecord[];
}

function getDefaultContestDates(): { startDate: string; endDate: string } {
  const mskNow = getMoscowDateTimeParts();
  const [y, m] = mskNow.dateIso.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    startDate: `${String(y)}-${String(m).padStart(2, '0')}-01`,
    endDate: `${String(y)}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

function normalizeContestConfig(raw?: Partial<ContestConfigRecord>): ContestConfigRecord {
  const defaults = getDefaultContestDates();
  const validDate = (val: unknown, fallback: string) =>
    typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim()) ? val.trim() : fallback;

  const winnersCount =
    typeof raw?.winnersCount === 'number' && Number.isFinite(raw.winnersCount)
      ? Math.min(20, Math.max(1, Math.round(raw.winnersCount)))
      : 3;

  const minOrderTotal =
    typeof raw?.minOrderTotal === 'number' && Number.isFinite(raw.minOrderTotal)
      ? Math.max(0, Math.round(raw.minOrderTotal))
      : 0;

  const ticketStepAmount =
    typeof raw?.ticketStepAmount === 'number' && Number.isFinite(raw.ticketStepAmount)
      ? Math.max(100, Math.round(raw.ticketStepAmount))
      : 1000;

  return {
    enabled: raw?.enabled === true,
    title:
      typeof raw?.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 120)
        : 'Розыгрыш призов среди покупателей «ПИКНИК»',
    prizeDescription:
      typeof raw?.prizeDescription === 'string' && raw.prizeDescription.trim()
        ? raw.prizeDescription.trim().slice(0, 300)
        : 'Фирменный пикник-бокс с мясом и пельменями, а также подарки к следующим заказам',
    startDate: validDate(raw?.startDate, defaults.startDate),
    endDate: validDate(raw?.endDate, defaults.endDate),
    winnersCount,
    minOrderTotal,
    ticketMode: raw?.ticketMode === 'per_step' ? 'per_step' : 'per_order',
    ticketStepAmount,
    showPublicWinners: raw?.showPublicWinners !== false,
    lastDraw: raw?.lastDraw && Array.isArray(raw.lastDraw.winners) ? raw.lastDraw : null,
    drawHistory: Array.isArray(raw?.drawHistory) ? raw.drawHistory.slice(0, 20) : [],
  };
}

function maskCustomerForContest(customerName: string, phone: string): string {
  const cleanName = (customerName || 'Покупатель').trim();
  const firstPart = cleanName.split(/\s+/)[0] || 'Покупатель';
  const digits = (phone || '').replace(/\D/g, '');
  const tail = digits.length >= 4 ? digits.slice(-4) : digits;
  return tail ? `${firstPart} (***${tail})` : firstPart;
}

function sanitizePublicContest(raw?: Partial<ContestConfigRecord>): ContestConfigRecord {
  const cfg = normalizeContestConfig(raw);
  const sanitizeDraw = (draw?: ContestDrawHistoryRecord | null): ContestDrawHistoryRecord | null => {
    if (!draw) return null;
    return {
      ...draw,
      winners: (draw.winners || []).map((w) => ({
        place: w.place,
        orderId: '',
        orderNumber: w.orderNumber,
        customerName: '',
        maskedName: w.maskedName || maskCustomerForContest(w.customerName, w.phone),
        phone: '',
        total: w.total,
        createdAt: w.createdAt,
      })),
    };
  };

  return {
    ...cfg,
    lastDraw: cfg.showPublicWinners ? sanitizeDraw(cfg.lastDraw) : null,
    drawHistory: [],
  };
}

function getEligibleContestOrders(db: StoreDatabase, contest: ContestConfigRecord) {
  const start = contest.startDate;
  const end = contest.endDate;
  const minTotal = Number(contest.minOrderTotal) || 0;
  const step = Math.max(100, Number(contest.ticketStepAmount) || 1000);

  return db.orders
    .filter((order) => {
      if (order.status !== 'Выполнен' && order.status !== 'Завершён') return false;
      if ((Number(order.total) || 0) < minTotal) return false;
      const dt = new Date(order.createdAt);
      if (Number.isNaN(dt.getTime())) return false;
      const orderDateIso = getMoscowDateTimeParts(dt).dateIso;
      if (start && orderDateIso < start) return false;
      if (end && orderDateIso > end) return false;
      return true;
    })
    .map((order) => {
      const tickets =
        contest.ticketMode === 'per_step'
          ? Math.max(1, Math.floor((Number(order.total) || 0) / step))
          : 1;
      return {
        order,
        tickets,
      };
    });
}

function safeServerExternalHttpUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return fallback;
  }
  return fallback;
}

function parseServerTimeHHMM(raw: unknown, fallback: string): {
  text: string;
  hour: number;
  minute: number;
  totalMinutes: number;
} {
  const str = typeof raw === 'string' ? raw.trim() : '';
  const match = str.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  const chosen = match ? `${match[1].padStart(2, '0')}:${match[2]}` : fallback;
  const [h, m] = chosen.split(':').map(Number);
  return { text: chosen, hour: h, minute: m, totalMinutes: h * 60 + m };
}

function normalizeSettings(raw?: Partial<StoreSettingsRecord>): StoreSettingsRecord {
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
        : DEFAULT_SETTINGS.ordersPausedReason,
    workStartTime: parseServerTimeHHMM(r.workStartTime, DEFAULT_SETTINGS.workStartTime).text,
    workEndTime: parseServerTimeHHMM(r.workEndTime, DEFAULT_SETTINGS.workEndTime).text,
    orderCutoffTime: parseServerTimeHHMM(r.orderCutoffTime, DEFAULT_SETTINGS.orderCutoffTime).text,
    workHoursLabel:
      typeof r.workHoursLabel === 'string' && r.workHoursLabel.trim()
        ? r.workHoursLabel.trim().slice(0, 120)
        : DEFAULT_SETTINGS.workHoursLabel,
    deliveryHoursLabel:
      typeof r.deliveryHoursLabel === 'string' && r.deliveryHoursLabel.trim()
        ? r.deliveryHoursLabel.trim().slice(0, 140)
        : DEFAULT_SETTINGS.deliveryHoursLabel,
    sundayDeliveryEnabled: r.sundayDeliveryEnabled === true,
    deliverySlots: rawSlots.length > 0 ? rawSlots : DEFAULT_SETTINGS.deliverySlots,

    minDeliveryOrder:
      typeof r.minDeliveryOrder === 'number' && Number.isFinite(r.minDeliveryOrder)
        ? Math.max(0, Math.min(50000, Math.round(r.minDeliveryOrder)))
        : DEFAULT_SETTINGS.minDeliveryOrder,
    deliveryFee:
      typeof r.deliveryFee === 'number' && Number.isFinite(r.deliveryFee)
        ? Math.max(0, Math.min(5000, Math.round(r.deliveryFee)))
        : DEFAULT_SETTINGS.deliveryFee,
    freeDeliveryFrom:
      typeof r.freeDeliveryFrom === 'number' && Number.isFinite(r.freeDeliveryFrom)
        ? Math.max(0, Math.min(100000, Math.round(r.freeDeliveryFrom)))
        : DEFAULT_SETTINGS.freeDeliveryFrom,
    pickupDiscountPercent:
      typeof r.pickupDiscountPercent === 'number' && Number.isFinite(r.pickupDiscountPercent)
        ? Math.max(0, Math.min(30, Math.round(r.pickupDiscountPercent)))
        : DEFAULT_SETTINGS.pickupDiscountPercent,
    deliveryNote:
      typeof r.deliveryNote === 'string' && r.deliveryNote.trim()
        ? r.deliveryNote.trim().slice(0, 320)
        : DEFAULT_SETTINGS.deliveryNote,

    allowDelivery,
    allowPickup,
    allowCardPayment,
    allowCashPayment,
    pickupNote:
      typeof r.pickupNote === 'string' && r.pickupNote.trim()
        ? r.pickupNote.trim().slice(0, 320)
        : DEFAULT_SETTINGS.pickupNote,

    phone:
      typeof r.phone === 'string' && r.phone.trim()
        ? r.phone.trim().slice(0, 40)
        : DEFAULT_SETTINGS.phone,
    vkUrl: safeServerExternalHttpUrl(r.vkUrl, DEFAULT_SETTINGS.vkUrl),
    partnerUrl: safeServerExternalHttpUrl(r.partnerUrl, DEFAULT_SETTINGS.partnerUrl),
    partnerLinkLabel:
      typeof r.partnerLinkLabel === 'string' && r.partnerLinkLabel.trim()
        ? r.partnerLinkLabel.trim().slice(0, 60)
        : DEFAULT_SETTINGS.partnerLinkLabel,
    promoNote:
      typeof r.promoNote === 'string' ? r.promoNote.trim().slice(0, 320) : DEFAULT_SETTINGS.promoNote,

    telegramNotifyNewOrders: r.telegramNotifyNewOrders !== false,
    telegramNotifyStatusChanges: r.telegramNotifyStatusChanges !== false,
    telegramDailyReportEnabled: r.telegramDailyReportEnabled !== false,
    telegramDailyReportHour:
      typeof r.telegramDailyReportHour === 'number' && Number.isFinite(r.telegramDailyReportHour)
        ? Math.max(12, Math.min(23, Math.round(r.telegramDailyReportHour)))
        : DEFAULT_SETTINGS.telegramDailyReportHour,
    maxNotifyNewOrders: r.maxNotifyNewOrders !== false,
    maxNotifyStatusChanges: r.maxNotifyStatusChanges !== false,
    maxReminderMinutes:
      typeof r.maxReminderMinutes === 'number' && Number.isFinite(r.maxReminderMinutes)
        ? Math.max(0, Math.min(120, Math.round(r.maxReminderMinutes)))
        : DEFAULT_SETTINGS.maxReminderMinutes,
    deliveryReminderEnabled: r.deliveryReminderEnabled !== false,
    vkNotifyNewOrders: r.vkNotifyNewOrders !== false,

    announcementEnabled: r.announcementEnabled === true,
    announcementText:
      typeof r.announcementText === 'string' && r.announcementText.trim()
        ? r.announcementText.trim().slice(0, 260)
        : DEFAULT_SETTINGS.announcementText,
    announcementLinkText:
      typeof r.announcementLinkText === 'string' && r.announcementLinkText.trim()
        ? r.announcementLinkText.trim().slice(0, 80)
        : DEFAULT_SETTINGS.announcementLinkText,
    announcementLinkUrl: safeServerExternalHttpUrl(
      r.announcementLinkUrl,
      DEFAULT_SETTINGS.announcementLinkUrl,
    ),
  };
}

function normalizeVkGroupDomain(raw: unknown): string {
  if (typeof raw !== 'string') return 'piknik_knd';
  let candidate = raw.trim();
  if (!candidate) return 'piknik_knd';
  if (/^https?:\/\//i.test(candidate) || candidate.toLowerCase().startsWith('vk.com/') || candidate.toLowerCase().startsWith('vk.ru/')) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
      const u = new URL(normalizedUrl);
      candidate = u.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } catch {
      candidate = candidate.replace(/^https?:\/\/(vk\.com|vk\.ru)\//i, '').split(/[/?#]/)[0];
    }
  }
  candidate = candidate.replace(/^@/, '').trim();
  if (/^[a-zA-Z0-9_.]{2,64}$/.test(candidate)) {
    return candidate;
  }
  return 'piknik_knd';
}

function normalizeVkFeedConfig(raw?: Partial<VkFeedConfigRecord>): VkFeedConfigRecord {
  const postsCount =
    typeof raw?.postsCount === 'number' && Number.isFinite(raw.postsCount)
      ? Math.min(12, Math.max(2, Math.round(raw.postsCount)))
      : 6;
  const hiddenPostIds = Array.isArray(raw?.hiddenPostIds)
    ? Array.from(
        new Set(
          raw.hiddenPostIds
            .filter((id): id is string => typeof id === 'string' && /^-?\d+_\d+$/.test(id.trim()))
            .map((id) => id.trim()),
        ),
      ).slice(0, 100)
    : [];

  return {
    enabled: raw?.enabled !== false,
    groupDomain: normalizeVkGroupDomain(raw?.groupDomain),
    sectionTitle:
      typeof raw?.sectionTitle === 'string' && raw.sectionTitle.trim()
        ? raw.sectionTitle.trim().slice(0, 120)
        : 'Новости и акции из нашей группы ВКонтакте',
    postsCount,
    includeReposts: raw?.includeReposts === true,
    onlyWithPhotos: raw?.onlyWithPhotos === true,
    hiddenPostIds,
  };
}

function resolveCategoryHeroPreset(cat: CategoryRecord, idx: number): string {
  const nameLower = (cat.name || '').toLowerCase();
  if (cat.id === '19216' || nameLower.includes('мясо')) return 'preset:meat';
  if (cat.id === '19204' || nameLower.includes('рыба')) return 'preset:fish';
  if (cat.id === '19211' || nameLower.includes('шашлык')) return 'preset:shashlyk';
  if (cat.id === '20068' || nameLower.includes('пельмени')) return 'preset:dumplings';
  if (cat.id === '38751' || nameLower.includes('фарш')) return 'preset:mince';
  if (cat.id === '19203' || nameLower.includes('птиц')) return 'preset:poultry';
  if (cat.id === '19205' || nameLower.includes('бакалея') || nameLower.includes('сыр')) return 'preset:cheese';
  if (cat.id === '19219' || nameLower.includes('питомц') || nameLower.includes('животн')) return 'preset:pets';
  const cycle = [
    'preset:meat',
    'preset:fish',
    'preset:shashlyk',
    'preset:dumplings',
    'preset:mince',
    'preset:poultry',
    'preset:cheese',
    'preset:pets',
  ];
  return cycle[idx % cycle.length];
}

function buildDefaultHeroSlides(
  categories: CategoryRecord[],
  settings: StoreSettingsRecord,
): HeroSlideRecord[] {
  const sortedCategories = [...categories].sort((a, b) => a.order - b.order);
  const vacancySlide: HeroSlideRecord = {
    id: 'slide-cafe-vacancy',
    enabled: true,
    order: 1,
    eyebrow: 'Кафе «Пикник» · Вакансия',
    title: 'Требуется сотрудник в кафе',
    subtitle: [
      'В связи с открытием кафе приглашаем сотрудника на зону выдачи.',
      '',
      '• График работы: 2/2',
      '• Стабильная работа',
      '• Дружный коллектив',
      '• Опыт приветствуется, но не обязателен',
      '',
      'Подробности по телефону: 8 911 063 47 85',
    ].join('\n'),
    location: 'г. Кандалакша',
    image: '/assets/piknik/cafe_vacancy.webp',
    imageLayout: 'poster',
    actionType: 'phone',
    actionValue: '+79110634785',
    ctaLabel: 'Позвонить: 8 911 063 47 85',
  };

  const partnerSlide: HeroSlideRecord = {
    id: 'partner-edaknd',
    enabled: true,
    order: 2,
    eyebrow: 'Партнёр «Пелемешка» · edaknd.ru',
    title: 'Пельмени, бургеры, хот-доги и шаурма',
    subtitle:
      'Горячие пельмени, крафтовые бургеры, хот-доги, шаурма, купаты, закуски, морсы и десерты. Скидка 10% на самовывоз.',
    location: 'г. Кандалакша, ул. Советская, д. 5',
    image: 'preset:partner',
    imageLayout: 'backdrop',
    actionType: 'url',
    actionValue: settings.partnerUrl || DEFAULT_SETTINGS.partnerUrl,
    ctaLabel: 'Заказать на edaknd.ru',
  };

  const categorySlides: HeroSlideRecord[] = sortedCategories.map((cat, idx) => ({
    id: `cat-slide-${cat.id}`,
    enabled: true,
    order: idx + 3,
    eyebrow: 'Магазин «Пикник» · Раздел каталога',
    title: cat.name,
    subtitle:
      cat.subtitle ||
      'Свежие продукты и полуфабрикаты собственного производства с доставкой на дом.',
    location: 'г. Кандалакша, ул. Советская, д. 5',
    image: resolveCategoryHeroPreset(cat, idx),
    imageLayout: 'backdrop',
    actionType: 'category',
    actionValue: cat.id,
    ctaLabel: `Выбрать «${cat.name}»`,
  }));

  return [vacancySlide, partnerSlide, ...categorySlides];
}

function normalizeHeroSlideRecord(
  raw: Partial<HeroSlideRecord>,
  fallbackOrder: number,
): HeroSlideRecord {
  const actionType: HeroSlideRecord['actionType'] =
    raw.actionType === 'category' ||
    raw.actionType === 'url' ||
    raw.actionType === 'phone' ||
    raw.actionType === 'none'
      ? raw.actionType
      : 'none';
  const imageLayout: HeroSlideRecord['imageLayout'] =
    raw.imageLayout === 'poster' ? 'poster' : 'backdrop';
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 140) : 'Акция магазина «Пикник»';
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 80)
      : `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    enabled: raw.enabled !== false,
    order:
      typeof raw.order === 'number' && Number.isFinite(raw.order) && raw.order > 0
        ? Math.round(raw.order)
        : fallbackOrder,
    eyebrow:
      typeof raw.eyebrow === 'string'
        ? raw.eyebrow.trim().slice(0, 120)
        : 'Магазин «Пикник»',
    title,
    subtitle:
      typeof raw.subtitle === 'string' ? raw.subtitle.trim().slice(0, 1200) : '',
    ...(typeof raw.location === 'string' && raw.location.trim()
      ? { location: raw.location.trim().slice(0, 120) }
      : {}),
    image:
      typeof raw.image === 'string' && raw.image.trim()
        ? raw.image.trim().slice(0, 400)
        : 'preset:meat',
    imageLayout,
    actionType,
    actionValue:
      typeof raw.actionValue === 'string' ? raw.actionValue.trim().slice(0, 400) : '',
    ctaLabel:
      typeof raw.ctaLabel === 'string' ? raw.ctaLabel.trim().slice(0, 80) : '',
    ...(typeof raw.secondaryLabel === 'string' && raw.secondaryLabel.trim()
      ? { secondaryLabel: raw.secondaryLabel.trim().slice(0, 80) }
      : {}),
    ...(typeof raw.secondaryUrl === 'string' && raw.secondaryUrl.trim()
      ? { secondaryUrl: raw.secondaryUrl.trim().slice(0, 400) }
      : {}),
  };
}

function loadStore(): StoreDatabase {
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as StoreDatabase;
      if (Array.isArray(parsed.categories) && Array.isArray(parsed.products)) {
        const normalizedSettings = normalizeSettings(parsed.settings);
        const heroSlides = Array.isArray(parsed.heroSlides)
          ? parsed.heroSlides
              .map((s, idx) => normalizeHeroSlideRecord(s, idx + 1))
              .sort((a, b) => a.order - b.order)
          : buildDefaultHeroSlides(parsed.categories, normalizedSettings);
        return {
          categories: parsed.categories,
          products: parsed.products.map((p) => ({
            ...p,
            minOrder: typeof p.minOrder === 'number' && p.minOrder > 0 ? p.minOrder : p.unit === 'кг' ? 0.5 : 1,
          })),
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          heroSlides,
          settings: normalizedSettings,
          contest: normalizeContestConfig(parsed.contest),
          vkFeed: normalizeVkFeedConfig(parsed.vkFeed),
          phoneToTelegramChat: parsed.phoneToTelegramChat || {},
          phoneToMaxChat: parsed.phoneToMaxChat || {},
          visitAnalytics: parsed.visitAnalytics && typeof parsed.visitAnalytics === 'object' ? parsed.visitAnalytics : {},
          activityEvents: Array.isArray(parsed.activityEvents) ? parsed.activityEvents : [],
          ...(typeof parsed.telegramUpdateOffset === 'number'
            ? { telegramUpdateOffset: parsed.telegramUpdateOffset }
            : {}),
          ...(typeof parsed.lastDailyReportDate === 'string'
            ? { lastDailyReportDate: parsed.lastDailyReportDate }
            : {}),
          ...(typeof parsed.maxAdminChatIds === 'string'
            ? { maxAdminChatIds: parsed.maxAdminChatIds }
            : {}),
          ...(typeof parsed.vkAdminChatIds === 'string'
            ? { vkAdminChatIds: parsed.vkAdminChatIds }
            : {}),
          ...(parsed.vkNotifyDiagnostics && typeof parsed.vkNotifyDiagnostics === 'object'
            ? { vkNotifyDiagnostics: parsed.vkNotifyDiagnostics }
            : {}),
          ...(Array.isArray(parsed.telegramBotUsers)
            ? {
                telegramBotUsers: parsed.telegramBotUsers.filter(
                  (id): id is string => typeof id === 'string' && /^-?\d+$/.test(id.trim()),
                ),
              }
            : {}),
          ...(Array.isArray(parsed.maxBotUsers)
            ? {
                maxBotUsers: parsed.maxBotUsers.filter(
                  (id): id is string => typeof id === 'string' && /^(?:(?:chat|user):)?-?\d+$/.test(id.trim()),
                ),
              }
            : {}),
          ...(Array.isArray(parsed.broadcastHistory)
            ? { broadcastHistory: parsed.broadcastHistory.slice(0, 20) }
            : {}),
        };
      }
    } catch {
      // Fall through to seed
    }
  }

  if (fs.existsSync(SEED_PATH)) {
    const seedRaw = fs.readFileSync(SEED_PATH, 'utf-8');
    const seed = JSON.parse(seedRaw) as Partial<StoreDatabase>;
    const normalizedSettings = normalizeSettings(seed.settings);
    const seedCategories = seed.categories || [];
    const initial: StoreDatabase = {
      categories: seedCategories,
      products: seed.products || [],
      orders: seed.orders || [],
      heroSlides: buildDefaultHeroSlides(seedCategories, normalizedSettings),
      settings: normalizedSettings,
      contest: normalizeContestConfig(seed.contest),
      vkFeed: normalizeVkFeedConfig(seed.vkFeed),
      phoneToTelegramChat: {},
      phoneToMaxChat: {},
    };
    saveStore(initial);
    return initial;
  }

  const empty: StoreDatabase = {
    categories: [],
    products: [],
    orders: [],
    heroSlides: buildDefaultHeroSlides([], { ...DEFAULT_SETTINGS }),
    settings: { ...DEFAULT_SETTINGS },
    contest: normalizeContestConfig(),
    vkFeed: normalizeVkFeedConfig(),
    phoneToTelegramChat: {},
    phoneToMaxChat: {},
  };
  saveStore(empty);
  return empty;
}

interface AnalyticsDatabase {
  visitAnalytics: Record<string, DailyVisitRecord>;
  activityEvents: ActivityEventRecord[];
}

function loadAnalytics(): AnalyticsDatabase {
  if (fs.existsSync(ANALYTICS_PATH)) {
    try {
      const raw = fs.readFileSync(ANALYTICS_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AnalyticsDatabase>;
      return {
        visitAnalytics:
          parsed.visitAnalytics && typeof parsed.visitAnalytics === 'object'
            ? parsed.visitAnalytics
            : {},
        activityEvents: Array.isArray(parsed.activityEvents) ? parsed.activityEvents : [],
      };
    } catch {
      // Fall through to migration/empty
    }
  }

  // One-time migration from legacy store.json if analytics were previously stored there
  if (fs.existsSync(STORE_PATH)) {
    try {
      const rawStore = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsedStore = JSON.parse(rawStore) as Partial<StoreDatabase>;
      const migrated: AnalyticsDatabase = {
        visitAnalytics:
          parsedStore.visitAnalytics && typeof parsedStore.visitAnalytics === 'object'
            ? parsedStore.visitAnalytics
            : {},
        activityEvents: Array.isArray(parsedStore.activityEvents)
          ? parsedStore.activityEvents
          : [],
      };
      if (
        Object.keys(migrated.visitAnalytics).length > 0 ||
        migrated.activityEvents.length > 0
      ) {
        writeJsonAtomic(ANALYTICS_PATH, migrated);
      }
      return migrated;
    } catch {
      // Ignore
    }
  }

  return {
    visitAnalytics: {},
    activityEvents: [],
  };
}

function saveAnalytics(analyticsDb: AnalyticsDatabase): void {
  writeJsonAtomic(ANALYTICS_PATH, analyticsDb);
}

function saveStore(db: StoreDatabase): void {
  writeJsonAtomic(STORE_PATH, db);
}

interface SavedAddressRecord {
  id: string;
  label?: string;
  address: string;
  apartment?: string;
  lat?: number;
  lng?: number;
}

interface CustomerProfileRecord {
  key: string;
  customerName: string;
  phone: string;
  address: string;
  apartment: string;
  savedAddresses: SavedAddressRecord[];
  updatedAt: string;
}

interface CustomersDatabase {
  profiles: Record<string, CustomerProfileRecord>;
}

const CUSTOMER_COOKIE_NAME = 'piknik_client_id';
const PICKUP_STREET_LIST = [
  'г. Кандалакша, ул. Советская, д. 16',
  'г. Кандалакша, ул. Спекова, д. 56',
].map((s) => s.toLowerCase());

function loadCustomersDb(): CustomersDatabase {
  if (fs.existsSync(CUSTOMERS_PATH)) {
    try {
      const raw = fs.readFileSync(CUSTOMERS_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<CustomersDatabase>;
      if (parsed.profiles && typeof parsed.profiles === 'object') {
        return { profiles: parsed.profiles };
      }
    } catch {
      // Fall through to empty
    }
  }
  return { profiles: {} };
}

function saveCustomersDb(cdb: CustomersDatabase): void {
  writeJsonAtomic(CUSTOMERS_PATH, cdb);
}

function createSignedClientCookieValue(clientId: string): string {
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`cust:${clientId}`)
    .digest('hex')
    .slice(0, 32);
  return `${clientId}.${sig}`;
}

function verifySignedClientCookieValue(raw: string | undefined): string | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [clientId, sig] = parts;
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(clientId)) return null;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`cust:${clientId}`)
    .digest('hex')
    .slice(0, 32);
  return safeEqualString(sig, expected) ? clientId : null;
}

function setCustomerClientCookie(req: Request, res: Response, clientId: string): void {
  const value = createSignedClientCookieValue(clientId);
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = req.secure || forwardedProto.includes('https');
  const parts = [
    `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${365 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function normalizeCustomerAddresses(rawList: unknown): SavedAddressRecord[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const out: SavedAddressRecord[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<SavedAddressRecord>;
    const addr = typeof rec.address === 'string' ? rec.address.trim().slice(0, 200) : '';
    if (!addr || PICKUP_STREET_LIST.includes(addr.toLowerCase())) continue;
    const apt = typeof rec.apartment === 'string' ? rec.apartment.trim().slice(0, 80) : '';
    const dedupeKey = `${addr.toLowerCase().replace(/\s+/g, ' ')}|${apt.toLowerCase().replace(/\s+/g, ' ')}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 40) : '';
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 64)
        : `addr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    out.push({
      id,
      address: addr,
      ...(apt ? { apartment: apt } : {}),
      ...(label ? { label } : {}),
      ...(typeof rec.lat === 'number' && Number.isFinite(rec.lat) ? { lat: rec.lat } : {}),
      ...(typeof rec.lng === 'number' && Number.isFinite(rec.lng) ? { lng: rec.lng } : {}),
    });
    if (out.length >= 8) break;
  }
  return out;
}

function mergeServerSavedAddresses(
  primary: SavedAddressRecord[],
  secondary: SavedAddressRecord[],
): SavedAddressRecord[] {
  return normalizeCustomerAddresses([...primary, ...secondary]);
}

function resolveCustomerLookupKeys(opts: {
  platform?: unknown;
  miniAppUserId?: unknown;
  visitorId?: unknown;
  cookieClientId?: string | null;
}): { primaryKey: string | null; lookupKeys: string[] } {
  const keys: string[] = [];
  const platform = typeof opts.platform === 'string' ? opts.platform.trim().toLowerCase() : '';
  const miniId =
    typeof opts.miniAppUserId === 'string'
      ? opts.miniAppUserId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      : '';
  if ((platform === 'telegram' || platform === 'max') && miniId) {
    keys.push(`${platform}:${miniId}`);
  }
  if (opts.cookieClientId) {
    keys.push(`cookie:${opts.cookieClientId}`);
  }
  const visitor =
    typeof opts.visitorId === 'string' ? opts.visitorId.trim() : '';
  if (visitor && /^[a-zA-Z0-9_-]{6,64}$/.test(visitor)) {
    keys.push(`visitor:${visitor}`);
  }
  return {
    primaryKey: keys[0] || null,
    lookupKeys: Array.from(new Set(keys)),
  };
}

function upsertCustomerProfileRecord(
  lookupKeys: string[],
  patch: {
    customerName?: string;
    phone?: string;
    address?: string;
    apartment?: string;
    savedAddresses?: SavedAddressRecord[];
    upsertAddress?: { address: string; apartment?: string };
    replaceAddresses?: boolean;
  },
): CustomerProfileRecord | null {
  if (lookupKeys.length === 0) return null;
  const cdb = loadCustomersDb();
  let existing: CustomerProfileRecord | null = null;
  for (const key of lookupKeys) {
    if (cdb.profiles[key]) {
      existing = cdb.profiles[key];
      break;
    }
  }

  // Merge addresses from all matching keys so switching from web -> miniapp keeps everything
  let mergedAddresses = existing?.savedAddresses ? [...existing.savedAddresses] : [];
  for (const key of lookupKeys) {
    const p = cdb.profiles[key];
    if (p && p !== existing && Array.isArray(p.savedAddresses)) {
      mergedAddresses = mergeServerSavedAddresses(mergedAddresses, p.savedAddresses);
    }
  }

  if (Array.isArray(patch.savedAddresses)) {
    mergedAddresses = patch.replaceAddresses
      ? normalizeCustomerAddresses(patch.savedAddresses)
      : mergeServerSavedAddresses(normalizeCustomerAddresses(patch.savedAddresses), mergedAddresses);
  }

  if (patch.upsertAddress && patch.upsertAddress.address.trim()) {
    const cleanAddr = patch.upsertAddress.address.trim().slice(0, 200);
    if (!PICKUP_STREET_LIST.includes(cleanAddr.toLowerCase())) {
      const cleanApt = (patch.upsertAddress.apartment || '').trim().slice(0, 80);
      const existingMatch = mergedAddresses.find(
        (a) =>
          a.address.toLowerCase().replace(/\s+/g, ' ') === cleanAddr.toLowerCase().replace(/\s+/g, ' ') &&
          (a.apartment || '').toLowerCase().replace(/\s+/g, ' ') === cleanApt.toLowerCase().replace(/\s+/g, ' '),
      );
      const entry: SavedAddressRecord = {
        id: existingMatch?.id || `addr_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        address: cleanAddr,
        ...(cleanApt ? { apartment: cleanApt } : {}),
        ...(existingMatch?.label ? { label: existingMatch.label } : {}),
        ...(typeof existingMatch?.lat === 'number' ? { lat: existingMatch.lat } : {}),
        ...(typeof existingMatch?.lng === 'number' ? { lng: existingMatch.lng } : {}),
      };
      mergedAddresses = normalizeCustomerAddresses([entry, ...mergedAddresses]);
    }
  }

  const canonicalKey = lookupKeys[0];
  const nextAddressRaw =
    typeof patch.address === 'string' ? patch.address.trim().slice(0, 200) : existing?.address || '';
  const nextAddress =
    nextAddressRaw && !PICKUP_STREET_LIST.includes(nextAddressRaw.toLowerCase())
      ? nextAddressRaw
      : existing?.address || '';

  const record: CustomerProfileRecord = {
    key: canonicalKey,
    customerName:
      typeof patch.customerName === 'string' && patch.customerName.trim()
        ? patch.customerName.trim().slice(0, 120)
        : existing?.customerName || '',
    phone:
      typeof patch.phone === 'string' && patch.phone.trim() && patch.phone.trim() !== '+7'
        ? patch.phone.trim().slice(0, 32)
        : existing?.phone || '',
    address: nextAddress,
    apartment:
      typeof patch.apartment === 'string'
        ? patch.apartment.trim().slice(0, 80)
        : existing?.apartment || '',
    savedAddresses: mergedAddresses,
    updatedAt: new Date().toISOString(),
  };

  for (const key of lookupKeys) {
    cdb.profiles[key] = record;
  }

  // Cap stored customer profiles to prevent unbounded growth (keep newest 5000 keys)
  const keys = Object.keys(cdb.profiles);
  if (keys.length > 5000) {
    keys
      .sort((a, b) => (cdb.profiles[a]?.updatedAt || '').localeCompare(cdb.profiles[b]?.updatedAt || ''))
      .slice(0, keys.length - 5000)
      .forEach((oldKey) => {
        delete cdb.profiles[oldKey];
      });
  }

  saveCustomersDb(cdb);
  return record;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMoney(amount: number): string {
  return `${new Intl.NumberFormat('ru-RU').format(Math.round(amount))} ₽`;
}

function formatQty(qty: number, unit: string): string {
  return `${Math.round(qty * 10) / 10} ${unit}`;
}

function getTelegramConfig(): { token: string; chatIds: string[] } | null {
  const token = '9050195041:AAGi7MwU8RPKZFdp8JaAU1sMkLFDDdqguWk';
  const envChatIds = process.env.TELEGRAM_CHAT_ID?.trim() || '5678128892,735817550';
  const chatIds = Array.from(
    new Set([
      ...envChatIds.split(',').map((id) => id.trim()).filter(Boolean),
      '5678128892',
      '735817550',
    ]),
  );
  if (chatIds.length === 0) return null;
  return { token, chatIds };
}

function getStatusBadge(status: OrderStatus): string {
  switch (status) {
    case 'Новый':
      return '🆕 Новый';
    case 'Принят':
      return '✅ Принят';
    case 'В сборке':
      return '📦 В сборке';
    case 'В доставке':
    case 'Доставляется':
      return '🚚 В доставке';
    case 'Выполнен':
      return '🏁 Выполнен';
    case 'Завершён':
      return '✅ Завершён';
    case 'Отменён':
      return '❌ Отменён';
    default:
      return status;
  }
}

function buildTelegramOrderText(order: OrderRecord): string {
  const paymentLabel =
    order.paymentMethod === 'card' ? 'Картой при получении' : 'Наличными при получении';
  const deliveryLabel =
    order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка по городу';

  const itemsText = order.items
    .map((item, idx) => {
      const fullName = item.variantLabel ? `${item.name} (${item.variantLabel})` : item.name;
      return `${idx + 1}. ${escapeHtml(fullName)} — ${escapeHtml(formatQty(item.quantity, item.unit))} × ${escapeHtml(formatMoney(item.price))} = <b>${escapeHtml(formatMoney(item.price * item.quantity))}</b>`;
    })
    .join('\n');

  let statusLabel = getStatusBadge(order.status);
  if ((order.status === 'Выполнен' || order.status === 'Завершён') && order.completedByCustomer) {
    statusLabel = `${getStatusBadge(order.status)} (завершён клиентом)`;
  } else if (order.status === 'Отменён' && order.cancelledByCustomer) {
    statusLabel = '❌ Отменён клиентом';
  }

  return [
    `🏷 <b>ПИКНИК · Заказ ${escapeHtml(order.orderNumber)}</b>`,
    `📌 <b>Статус:</b> ${escapeHtml(statusLabel)}`,
    '',
    `👤 <b>Клиент:</b> ${escapeHtml(order.customerName)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(order.phone)}`,
    `🚚 <b>Способ:</b> ${deliveryLabel}`,
    `📍 <b>Адрес:</b> ${escapeHtml(order.address)}${order.apartment ? `, ${escapeHtml(order.apartment)}` : ''}`,
    `📅 <b>Дата и время:</b> ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
    `💳 <b>Оплата:</b> ${paymentLabel}${order.cashChange ? ` (сдача с ${escapeHtml(order.cashChange)})` : ''}`,
    order.comment ? `💬 <b>Комментарий:</b> ${escapeHtml(order.comment)}` : null,
    '',
    `📦 <b>Состав заказа:</b>`,
    itemsText,
    '',
    `Товары: ${escapeHtml(formatMoney(order.subtotal))}`,
    (order.discount || 0) > 0 ? `Скидка за самовывоз: −${escapeHtml(formatMoney(order.discount!))}` : null,
    `Доставка: ${order.deliveryFee === 0 ? 'Бесплатно' : escapeHtml(formatMoney(order.deliveryFee))}`,
    `💰 <b>Итого: ${escapeHtml(formatMoney(order.total))}</b>`,
  ]
    .filter((v) => v !== null)
    .join('\n');
}

function buildTelegramOrderKeyboard(order: OrderRecord) {
  if (order.status === 'Выполнен' || order.status === 'Завершён' || order.status === 'Отменён') {
    return { inline_keyboard: [] as Array<Array<{ text: string; callback_data: string }>> };
  }

  const editPriceButton = { text: '✏️ Изменить сумму', callback_data: `ord:editprice:${order.id}` };

  if (order.status === 'В доставке' || order.status === 'Доставляется') {
    return {
      inline_keyboard: [
        [
          { text: '🏁 Выполнен', callback_data: `ord:done:${order.id}` },
          { text: '❌ Отменить', callback_data: `ord:cancel:${order.id}` },
        ],
        [editPriceButton],
      ],
    };
  }

  if (order.status === 'Принят' || order.status === 'В сборке') {
    return {
      inline_keyboard: [
        [
          { text: '🚚 В доставке', callback_data: `ord:delivery:${order.id}` },
          { text: '🏁 Выполнен', callback_data: `ord:done:${order.id}` },
        ],
        [{ text: '❌ Отменить', callback_data: `ord:cancel:${order.id}` }, editPriceButton],
      ],
    };
  }

  return {
    inline_keyboard: [
      [
        { text: '✅ Принять', callback_data: `ord:accept:${order.id}` },
        { text: '🚚 В доставке', callback_data: `ord:delivery:${order.id}` },
      ],
      [{ text: '❌ Отменить', callback_data: `ord:cancel:${order.id}` }, editPriceButton],
    ],
  };
}

async function sendTelegramOrderNotification(orderId: string): Promise<void> {
  const tg = getTelegramConfig();
  if (!tg) return;

  const db = loadStore();
  const settings = normalizeSettings(db.settings);
  if (!settings.telegramNotifyNewOrders) return;
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) return;

  const text = buildTelegramOrderText(order);
  const reply_markup = buildTelegramOrderKeyboard(order);
  const sentRefs: TelegramMessageRef[] = [];

  await Promise.all(
    tg.chatIds.map(async (chatId) => {
      try {
        const resp = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
            reply_markup,
          }),
        });
        if (!resp.ok) {
          const errBody = await resp.text();
          console.error(`Telegram notification failed for chat ${chatId}:`, errBody);
          return;
        }
        const json = (await resp.json()) as {
          ok?: boolean;
          result?: { message_id?: number };
        };
        if (json.ok && json.result?.message_id) {
          sentRefs.push({ chatId, messageId: json.result.message_id });
        }
      } catch (err) {
        console.error(`Telegram notification error for chat ${chatId}:`, err);
      }
    }),
  );

  if (sentRefs.length > 0) {
    const latestDb = loadStore();
    const idx = latestDb.orders.findIndex((o) => o.id === orderId);
    if (idx !== -1) {
      latestDb.orders[idx].telegramMessages = sentRefs;
      saveStore(latestDb);
      if (
        latestDb.orders[idx].status !== order.status ||
        latestDb.orders[idx].completedByCustomer ||
        latestDb.orders[idx].cancelledByCustomer
      ) {
        await syncTelegramOrderMessages(latestDb.orders[idx]);
      }
    }
  }
}

async function syncTelegramOrderMessages(order: OrderRecord): Promise<void> {
  const tg = getTelegramConfig();
  if (!tg || !order.telegramMessages || order.telegramMessages.length === 0) return;

  const text = buildTelegramOrderText(order);
  const reply_markup = buildTelegramOrderKeyboard(order);

  await Promise.all(
    order.telegramMessages.map(async (ref) => {
      try {
        const resp = await fetch(`https://api.telegram.org/bot${tg.token}/editMessageText`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ref.chatId,
            message_id: ref.messageId,
            text,
            parse_mode: 'HTML',
            reply_markup,
          }),
        });
        if (!resp.ok) {
          const errText = await resp.text();
          if (!errText.includes('message is not modified')) {
            console.error('Telegram editMessageText error:', errText);
          }
        }
      } catch (err) {
        console.error('Telegram sync error:', err);
      }
    }),
  );
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    return '7' + digits.slice(1);
  }
  return digits;
}

async function sendTelegramMessage(chatId: string, text: string, replyMarkup?: unknown): Promise<boolean> {
  const tg = getTelegramConfig();
  if (!tg || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
    return res.ok;
  } catch (err) {
    console.error(`Failed to send Telegram message to ${chatId}:`, err);
    return false;
  }
}

function parseChatIdList(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((id) => id.trim())
        .filter((id) => /^(?:(?:chat|user):)?-?\d+$/.test(id)),
    ),
  );
}

function getMaxBotTokenInfo(): {
  token: string;
  hasToken: boolean;
  source: 'env' | 'saved' | 'none';
  maskedToken: string;
} {
  const auth = loadAuthConfig();
  const savedToken = auth.maxBotToken?.trim() || '';
  const envToken = process.env.MAX_BOT_TOKEN?.trim() || '';
  const token = savedToken || envToken;
  const source: 'env' | 'saved' | 'none' = savedToken ? 'saved' : envToken ? 'env' : 'none';
  const maskedToken =
    token.length >= 10
      ? `${token.slice(0, 4)}••••${token.slice(-4)}`
      : token
        ? '••••'
        : '';
  return {
    token,
    hasToken: Boolean(token),
    source,
    maskedToken,
  };
}

function getMaxConfig(db?: StoreDatabase): { token: string; adminRecipientIds: string[] } | null {
  const token = getMaxBotTokenInfo().token;
  if (!token) return null;
  const adminRecipientIds = Array.from(
    new Set([
      ...parseChatIdList(process.env.MAX_CHAT_ID),
      ...parseChatIdList(db?.maxAdminChatIds),
    ]),
  );
  return { token, adminRecipientIds };
}

function stripBasicHtml(htmlText: string): string {
  return htmlText
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

// Notification-only MAX sender: strictly one-way messages with zero keyboards, buttons, or command handlers.
async function sendMaxMessage(recipientId: string, htmlText: string): Promise<boolean> {
  const maxToken = getMaxBotTokenInfo().token;
  const rawTarget = (recipientId || '').trim();
  if (!maxToken || !rawTarget) return false;

  let paramOrder: Array<'user_id' | 'chat_id'> = ['user_id', 'chat_id'];
  let cleanId = rawTarget;

  if (rawTarget.startsWith('chat:')) {
    cleanId = rawTarget.slice(5).trim();
    paramOrder = ['chat_id'];
  } else if (rawTarget.startsWith('user:')) {
    cleanId = rawTarget.slice(5).trim();
    paramOrder = ['user_id'];
  } else if (rawTarget.startsWith('-')) {
    paramOrder = ['chat_id', 'user_id'];
  }

  if (!cleanId) return false;

  const baseUrls = ['https://platform-api2.max.ru/messages', 'https://platform-api.max.ru/messages'];

  for (const paramName of paramOrder) {
    let sawNetworkFailure = false;

    for (const baseUrl of baseUrls) {
      const url = `${baseUrl}?${paramName}=${encodeURIComponent(cleanId)}`;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: maxToken,
          },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            text: htmlText,
            format: 'html',
          }),
        });

        if (res.ok) return true;

        if (res.status === 400) {
          // Retry once as plain text without HTML format in case markup is rejected
          const plainRes = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: maxToken,
            },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
              text: stripBasicHtml(htmlText),
            }),
          });
          if (plainRes.ok) return true;
        }

        const errBody = await res.text().catch(() => '');
        if (res.status >= 400 && res.status < 500) {
          // Try next addressing parameter (e.g. user_id <-> chat_id) instead of switching domain
          console.warn(`MAX API ${res.status} for ${paramName}=${cleanId}: ${errBody.slice(0, 200)}`);
          break;
        }
      } catch (err) {
        sawNetworkFailure = true;
        console.error(`MAX request error (${baseUrl}, ${paramName}=${cleanId}):`, err);
      }
    }

    if (!sawNetworkFailure && paramOrder.length === 1) {
      break;
    }
  }

  return false;
}

async function sendMaxCustomerNotification(chatId: string, text: string): Promise<boolean> {
  return sendMaxMessage(chatId, text);
}

async function sendMaxOrderNotification(orderId: string): Promise<void> {
  const db = loadStore();
  const maxCfg = getMaxConfig(db);
  if (!maxCfg || maxCfg.adminRecipientIds.length === 0) return;

  const settings = normalizeSettings(db.settings);
  if (!settings.maxNotifyNewOrders) return;

  const order = db.orders.find((o) => o.id === orderId);
  if (!order) return;

  const text = buildTelegramOrderText(order);
  await Promise.all(
    maxCfg.adminRecipientIds.map((recipientId) => sendMaxMessage(recipientId, text)),
  );
}

// VK Community order notifications (inline status buttons in DMs, plain text in group chats/alerts/reminders)
function normalizeVkTokenRaw(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/^["']+|["']+$/g, '').trim();
}

function normalizeVkPeerEntry(entry: string): string {
  const trimmed = entry.trim();
  const idMatch = trimmed.match(/^(?:(?:https?:\/\/)?(?:m\.)?vk\.(?:com|ru)\/)?id(\d+)$/i);
  if (idMatch) return idMatch[1];
  return trimmed;
}

function parseVkPeerIdList(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((id) => normalizeVkPeerEntry(id))
        .filter((id) => /^\d+$/.test(id)),
    ),
  );
}

function findInvalidVkPeerIdEntries(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((id) => normalizeVkPeerEntry(id))
        .filter((id) => id.length > 0 && !/^\d+$/.test(id)),
    ),
  );
}

function formatInvalidVkPeerError(entry: string): string {
  if (entry.startsWith('-') && /^-\d+$/.test(entry)) {
    return `ID ${entry} начинается с минуса — это ID сообщества/страницы, туда бот писать не может. Для личных сообщений нужен ваш ID (число без минуса), а для беседы — ID вида 2000000001 из кнопки «Найти ID из сообщений группе».`;
  }
  if (/c\d+/i.test(entry) || entry.includes('vk.')) {
    return `«${entry}» не подходит — у бота свой ID беседы (вида 2000000001). Нажмите «Найти ID из сообщений группе», чтобы подставить правильный ID.`;
  }
  return `Неверный формат ID «${entry}» — укажите число (например 123456789 или 2000000001).`;
}

function getVkCommunityTokenInfo(): {
  token: string;
  hasToken: boolean;
  source: 'env' | 'saved' | 'none';
  maskedToken: string;
} {
  const auth = loadAuthConfig();
  const savedToken = normalizeVkTokenRaw(auth.vkCommunityToken);
  const envToken = normalizeVkTokenRaw(process.env.VK_COMMUNITY_TOKEN);
  const token = savedToken || envToken;
  const source: 'env' | 'saved' | 'none' = savedToken ? 'saved' : envToken ? 'env' : 'none';
  const maskedToken =
    token.length >= 10
      ? `${token.slice(0, 4)}••••${token.slice(-4)}`
      : token
        ? '••••'
        : '';
  return {
    token,
    hasToken: Boolean(token),
    source,
    maskedToken,
  };
}

function getVkNotifyConfig(db?: StoreDatabase): { token: string; adminPeerIds: string[] } | null {
  const token = getVkCommunityTokenInfo().token;
  if (!token) return null;
  const adminPeerIds = Array.from(
    new Set([
      ...parseVkPeerIdList(process.env.VK_ADMIN_CHAT_ID),
      ...parseVkPeerIdList(db?.vkAdminChatIds),
    ]),
  );
  return { token, adminPeerIds };
}

function htmlToVkPlainText(htmlText: string): string {
  return htmlText
    .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gi, '$2 ($1)')
    .replace(/<\/?(?:b|strong|i|em|u|s|code|pre)>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/g, '&');
}

type VkSendResult = {
  ok: boolean;
  peerId: string;
  messageId?: number | null;
  conversationMessageId?: number | null;
  sentText?: string;
  errorCode?: number;
  errorMsg?: string;
  friendlyError?: string;
};

function recordVkNotifyDiagnostics(diag: VkNotifyDiagnosticsRecord): void {
  try {
    const latestDb = loadStore();
    latestDb.vkNotifyDiagnostics = diag;
    saveStore(latestDb);
  } catch (err) {
    console.warn('Failed to persist VK diagnostics:', err);
  }
}

function formatVkSendError(peerId: string, code?: number, rawMsg?: string): string {
  if (peerId.startsWith('-')) {
    return `ID ${peerId} начинается с минуса — это ID сообщества/страницы, туда бот писать не может. Для личных сообщений нужен ваш ID (число без минуса), а для беседы — ID вида 2000000001 из кнопки «Найти ID из сообщений группе».`;
  }
  if (code === 5) {
    return 'Ключ сообщества ВК недействителен — создайте новый ключ с правом «Доступ к сообщениям сообщества».';
  }
  if (code === 7 || code === 917 || code === 945) {
    const isChat = Number(peerId) >= 2000000000;
    return isChat
      ? `Нет доступа к беседе ${peerId} (код ${code}). Откройте настройки беседы в ВК → назначьте группу «Администратором беседы» и напишите в чат сообщение с @упоминанием группы. Проверьте также, что ID ${peerId} взят из «Найти ID из сообщений группе», а не из ссылки браузера c...`
      : `Нет прав на отправку сообщения пользователю ${peerId} (код ${code}). Проверьте права ключа («Доступ к сообщениям сообщества»).`;
  }
  if (code === 900 || code === 901 || code === 902) {
    return `Пользователь ${peerId} запретил сообщения от сообщества или ещё не писал группе в ЛС (код ${code}).`;
  }
  if (code === 15 || code === 27) {
    return `В группе ВК выключены сообщения или у ключа нет галочки «Доступ к сообщениям сообщества» (код ${code}).`;
  }
  if (code === 100 || code === 113) {
    return `Неверный ID получателя ${peerId} (код ${code}). Нажмите «Найти ID из сообщений группе» и выберите нужный чат.`;
  }
  return `Ошибка ВК для ${peerId}${code ? ` (код ${code})` : ''}: ${rawMsg || 'неизвестная ошибка'}`;
}

async function sendVkCommunityMessageDetailed(
  peerId: string,
  htmlText: string,
  keyboard?: VkInlineKeyboard | null,
): Promise<VkSendResult> {
  const token = getVkCommunityTokenInfo().token;
  const cleanPeer = normalizeVkPeerEntry(peerId || '');
  if (!token) {
    return { ok: false, peerId: cleanPeer, friendlyError: 'Ключ сообщества ВК не настроен' };
  }
  if (!cleanPeer || !/^-?\d+$/.test(cleanPeer)) {
    return {
      ok: false,
      peerId: cleanPeer,
      friendlyError: formatInvalidVkPeerError(cleanPeer || peerId || ''),
    };
  }
  if (cleanPeer.startsWith('-')) {
    return {
      ok: false,
      peerId: cleanPeer,
      friendlyError: formatVkSendError(cleanPeer),
    };
  }

  const message = htmlToVkPlainText(htmlText).trim().slice(0, 4000);
  if (!message) {
    return { ok: false, peerId: cleanPeer, friendlyError: 'Пустое сообщение' };
  }

  try {
    const params = buildVkMessagesSendParams({
      peerId: cleanPeer,
      message,
      token,
      randomId: crypto.randomInt(1, 2147483647),
      explicitKeyboard: keyboard ?? null,
    });

    const res = await fetch('https://api.vk.com/method/messages.send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        ok: false,
        peerId: cleanPeer,
        friendlyError: `VK API вернул HTTP ${res.status} для ${cleanPeer}`,
      };
    }
    const json = (await res.json().catch(() => ({}))) as {
      response?: unknown;
      error?: { error_code?: number; error_msg?: string };
    };
    if (json.error) {
      console.warn(
        `VK messages.send error (${cleanPeer}): ${json.error.error_code} ${sanitizeVkLogText(json.error.error_msg || '')}`,
      );
      return {
        ok: false,
        peerId: cleanPeer,
        errorCode: json.error.error_code,
        errorMsg: json.error.error_msg,
        friendlyError: formatVkSendError(cleanPeer, json.error.error_code, json.error.error_msg),
      };
    }
    if (json.response === undefined) {
      return {
        ok: false,
        peerId: cleanPeer,
        friendlyError: `Пустой ответ VK API для ${cleanPeer}`,
      };
    }
    const { messageId, conversationMessageId } = extractVkSendResponseIds(json.response);
    return {
      ok: true,
      peerId: cleanPeer,
      messageId,
      conversationMessageId,
      sentText: message,
    };
  } catch (err) {
    console.error(`VK messages.send request failed (${cleanPeer}):`, sanitizeVkLogText(String(err)));
    return {
      ok: false,
      peerId: cleanPeer,
      friendlyError: `Не удалось связаться с VK API при отправке на ${cleanPeer}`,
    };
  }
}

async function syncVkOrderMessages(order: OrderRecord): Promise<void> {
  try {
    const token = getVkCommunityTokenInfo().token;
    if (!token) return;
    const plainText = htmlToVkPlainText(buildTelegramOrderText(order)).trim();
    await syncVkOrderMessagesForOrder({
      order: { id: order.id, orderNumber: order.orderNumber, status: order.status },
      token,
      plainText,
      vkMessagesStore,
    });
  } catch (err) {
    console.warn('[VK] syncVkOrderMessages failed:', sanitizeVkLogText(String(err)));
  }
}

const vkBotsLongPollRunner = new VkBotsLongPollRunner({
  getToken: () => getVkCommunityTokenInfo().token,
  onMessageEvent: async (eventObj) => {
    await handleVkMessageEvent(eventObj, {
      getToken: () => getVkCommunityTokenInfo().token,
      getAllowedPeerIds: () => {
        const db = loadStore();
        return getVkNotifyConfig(db)?.adminPeerIds || [];
      },
      vkMessagesStore,
      findOrderByRef: (ref: string) => {
        const db = loadStore();
        const found = db.orders.find((o) => o.orderNumber === ref || o.id === ref);
        return found
          ? { id: found.id, orderNumber: found.orderNumber, status: found.status }
          : null;
      },
      applyOrderStatusChange: async ({ orderId, nextStatus }) => {
        const db = loadStore();
        const idx = db.orders.findIndex((o) => o.id === orderId);
        if (idx === -1) return null;

        const nowIso = new Date().toISOString();
        const prevStatus = db.orders[idx].status;
        db.orders[idx].status = nextStatus;
        db.orders[idx].statusUpdatedAt = nowIso;
        if (nextStatus === 'Выполнен' || nextStatus === 'Завершён') {
          db.orders[idx].trackingFinished = true;
          db.orders[idx].trackingFinishedAt = nowIso;
        }
        saveStore(db);
        const updatedOrder = db.orders[idx];
        broadcastOrderUpdate(updatedOrder.id);

        await Promise.allSettled([
          syncTelegramOrderMessages(updatedOrder),
          prevStatus !== nextStatus
            ? notifyCustomerOrderStatusChange(updatedOrder)
            : Promise.resolve(),
          prevStatus !== nextStatus && nextStatus === 'Отменён'
            ? Promise.allSettled([
                sendMaxCancellationAlert(updatedOrder, 'admin'),
                sendVkCancellationAlert(updatedOrder, 'admin'),
              ])
            : Promise.resolve(),
        ]);

        return {
          order: {
            id: updatedOrder.id,
            orderNumber: updatedOrder.orderNumber,
            status: updatedOrder.status,
          },
          prevStatus,
        };
      },
      renderOrderPlainText: (orderSummary) => {
        const db = loadStore();
        const fullOrder = db.orders.find((o) => o.id === orderSummary.id);
        if (!fullOrder) {
          return `ПИКНИК · Заказ ${orderSummary.orderNumber}\n📌 Статус: ${getStatusBadge(orderSummary.status)}`;
        }
        return htmlToVkPlainText(buildTelegramOrderText(fullOrder)).trim();
      },
    });
  },
});

async function sendVkOrderNotification(orderId: string): Promise<void> {
  const db = loadStore();
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) return;

  const at = new Date().toISOString();
  const settings = normalizeSettings(db.settings);
  if (!settings.vkNotifyNewOrders) {
    console.info(`[VK] Skipped order ${order.orderNumber}: vkNotifyNewOrders is disabled`);
    recordVkNotifyDiagnostics({
      at,
      event: 'order',
      orderNumber: order.orderNumber,
      status: 'skipped',
      summary: `Заказ ${order.orderNumber} не отправлен в ВК: в настройках выключена галочка уведомлений ВКонтакте.`,
      targets: [],
      succeeded: [],
      failed: [],
    });
    return;
  }

  const vkCfg = getVkNotifyConfig(db);
  if (!vkCfg) {
    console.warn(`[VK] Skipped order ${order.orderNumber}: VK community token is not configured`);
    recordVkNotifyDiagnostics({
      at,
      event: 'order',
      orderNumber: order.orderNumber,
      status: 'skipped',
      summary: `Заказ ${order.orderNumber} не отправлен в ВК: не задан ключ сообщества ВК.`,
      targets: [],
      succeeded: [],
      failed: [],
    });
    return;
  }

  const invalidSaved = findInvalidVkPeerIdEntries(db.vkAdminChatIds);
  if (vkCfg.adminPeerIds.length === 0) {
    const invalidHint =
      invalidSaved.length > 0 ? ` (${formatInvalidVkPeerError(invalidSaved[0])})` : '';
    console.warn(`[VK] Skipped order ${order.orderNumber}: no valid adminPeerIds configured`);
    recordVkNotifyDiagnostics({
      at,
      event: 'order',
      orderNumber: order.orderNumber,
      status: 'skipped',
      summary: `Заказ ${order.orderNumber} не отправлен в ВК: на сервере не указаны ID получателей.${invalidHint}`,
      targets: [],
      succeeded: [],
      failed: [],
    });
    return;
  }

  const text = buildTelegramOrderText(order);
  const dmKeyboard = buildVkOrderKeyboard(order);
  const results = await Promise.all(
    vkCfg.adminPeerIds.map((peerId) => {
      const keyboard = isVkPrivatePeerId(peerId) ? dmKeyboard : undefined;
      return sendVkCommunityMessageDetailed(peerId, text, keyboard);
    }),
  );

  for (const res of results) {
    if (res.ok && isVkPrivatePeerId(res.peerId)) {
      try {
        vkMessagesStore.upsertMessage({
          orderNumber: order.orderNumber,
          peerId: res.peerId,
          messageId: res.messageId ?? null,
          conversationMessageId: res.conversationMessageId ?? null,
          text: res.sentText || htmlToVkPlainText(text).trim(),
        });
      } catch (err) {
        console.warn('[VK] Failed to store vk_messages row:', sanitizeVkLogText(String(err)));
      }
    }
  }

  const latestOrder = loadStore().orders.find((o) => o.id === order.id);
  if (
    latestOrder &&
    (latestOrder.status !== order.status || latestOrder.total !== order.total)
  ) {
    await syncVkOrderMessages(latestOrder);
  }

  const succeeded = results.filter((r) => r.ok).map((r) => r.peerId);
  const failed = results
    .filter((r) => !r.ok)
    .map((r) => ({
      peerId: r.peerId,
      errorCode: r.errorCode,
      error: r.friendlyError || `Ошибка отправки на ${r.peerId}`,
    }));

  const status: VkNotifyDiagnosticsRecord['status'] =
    succeeded.length === vkCfg.adminPeerIds.length
      ? 'sent'
      : succeeded.length > 0
        ? 'partial'
        : 'error';
  const summary =
    status === 'sent'
      ? `Заказ ${order.orderNumber} доставлен в ВК (${succeeded.join(', ')}).`
      : status === 'partial'
        ? `Заказ ${order.orderNumber}: доставлено ${succeeded.length} из ${vkCfg.adminPeerIds.length}. Ошибка: ${failed.map((f) => f.error).join(' ')}`
        : `Заказ ${order.orderNumber} НЕ доставлен в ВК: ${failed.map((f) => f.error).join(' ')}`;

  if (failed.length > 0) {
    console.warn(`[VK] Order ${order.orderNumber} notification issue: ${summary}`);
  }

  recordVkNotifyDiagnostics({
    at,
    event: 'order',
    orderNumber: order.orderNumber,
    status,
    summary,
    targets: vkCfg.adminPeerIds,
    succeeded,
    failed,
  });
}

async function sendCustomerOrderConfirmation(order: OrderRecord): Promise<void> {
  const tgChatId = order.customerTelegramChatId;
  const maxChatId = order.customerMaxChatId;
  if (!tgChatId && !maxChatId) return;

  const deliveryLabel = order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка по городу';
  const confirmationText = [
    `🎉 <b>Ваш заказ ${escapeHtml(order.orderNumber)} принят!</b>`,
    '',
    `📍 <b>${deliveryLabel}:</b> ${escapeHtml(order.address)}${order.apartment ? `, кв./оф. ${escapeHtml(order.apartment)}` : ''}`,
    `📅 <b>Дата и время:</b> ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
    `💳 <b>Оплата:</b> ${order.paymentMethod === 'card' ? 'Картой при получении' : 'Наличными при получении'}${order.cashChange ? ` (сдача с ${escapeHtml(order.cashChange)})` : ''}`,
    `💰 <b>Сумма к оплате: ${escapeHtml(formatMoney(order.total))}</b>`,
    '',
    `Статус: 🆕 <b>Новый</b> (передан в магазин).`,
    `<i>Мы пришлём вам уведомление сюда, как только магазин примет заказ или передаст его курьеру!</i>`,
  ].join('\n');

  if (tgChatId) {
    await sendTelegramMessage(tgChatId, confirmationText);
  }
  if (maxChatId) {
    await sendMaxCustomerNotification(maxChatId, confirmationText);
  }
}

async function notifyCustomerOrderStatusChange(order: OrderRecord): Promise<void> {
  const settings = normalizeSettings(loadStore().settings);
  const tgChatId = settings.telegramNotifyStatusChanges ? order.customerTelegramChatId : undefined;
  const maxChatId = settings.maxNotifyStatusChanges ? order.customerMaxChatId : undefined;
  if (!tgChatId && !maxChatId) return;

  let title = '';
  let hint = '';

  switch (order.status) {
    case 'Принят':
    case 'В сборке':
      title = `✅ <b>Заказ ${escapeHtml(order.orderNumber)} принят!</b>`;
      hint = `Магазин «ПИКНИК» начал сборку вашего заказа.`;
      break;
    case 'В доставке':
    case 'Доставляется':
      if (order.deliveryType === 'pickup') {
        title = `📦 <b>Заказ ${escapeHtml(order.orderNumber)} собран и готов к выдаче!</b>`;
        hint = `Ждём вас в магазине по адресу:\n${escapeHtml(order.address)}`;
      } else {
        title = `🚚 <b>Заказ ${escapeHtml(order.orderNumber)} передан курьеру!</b>`;
        hint = `Курьер уже в пути по вашему адресу:\n${escapeHtml(order.address)}${order.apartment ? `, кв./оф. ${escapeHtml(order.apartment)}` : ''}`;
      }
      break;
    case 'Выполнен':
      title = `🏁 <b>Заказ ${escapeHtml(order.orderNumber)} выполнен!</b>`;
      hint = `Спасибо за покупку в магазине «ПИКНИК»! Приятного аппетита и отличного дня!`;
      break;
    case 'Завершён':
      title = `✅ <b>Заказ ${escapeHtml(order.orderNumber)} завершён!</b>`;
      hint = `Спасибо за покупку в магазине «ПИКНИК»! Будем рады новым заказам.`;
      break;
    case 'Отменён':
      title = `❌ <b>Заказ ${escapeHtml(order.orderNumber)} отменён.</b>`;
      hint = order.cancelledByCustomer
        ? `Вы отменили заказ на сайте. Если потребуется помощь, позвоните: ${escapeHtml(settings.phone)}`
        : `Если у вас возникли вопросы, свяжитесь с магазином: ${escapeHtml(settings.phone)}`;
      break;
    default:
      title = `ℹ️ <b>Статус заказа ${escapeHtml(order.orderNumber)}: ${escapeHtml(order.status)}</b>`;
      hint = `Статус вашего заказа обновлён.`;
      break;
  }

  const messageText = [
    title,
    '',
    hint,
    '',
    `💰 Сумма к оплате: <b>${escapeHtml(formatMoney(order.total))}</b>`,
    `📅 ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
  ].join('\n');

  if (tgChatId) {
    await sendTelegramMessage(tgChatId, messageText);
  }
  if (maxChatId) {
    await sendMaxCustomerNotification(maxChatId, messageText);
  }
}

function buildCustomerCancellationAlertText(order: OrderRecord): string {
  const deliveryLabel = order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка по городу';
  return [
    `🚨 <b>КЛИЕНТ ОТМЕНИЛ ЗАКАЗ ${escapeHtml(order.orderNumber)}</b>`,
    '',
    `👤 <b>Клиент:</b> ${escapeHtml(order.customerName)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(order.phone)}`,
    `🚚 <b>Способ:</b> ${deliveryLabel}`,
    `📍 <b>Адрес:</b> ${escapeHtml(order.address)}${order.apartment ? `, ${escapeHtml(order.apartment)}` : ''}`,
    `📅 <b>Дата и время:</b> ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
    `💰 <b>Сумма заказа:</b> ${escapeHtml(formatMoney(order.total))}`,
    '',
    `⚠️ Покупатель нажал кнопку «Отменить заказ» на сайте.`,
  ].join('\n');
}

async function sendTelegramCustomerCancellationAlert(order: OrderRecord): Promise<void> {
  const tg = getTelegramConfig();
  if (!tg) return;

  const alertText = buildCustomerCancellationAlertText(order);

  await Promise.all(
    tg.chatIds.map(async (chatId) => {
      try {
        await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            chat_id: chatId,
            text: alertText,
            parse_mode: 'HTML',
          }),
        });
      } catch (err) {
        console.error(`Telegram customer cancellation alert error for chat ${chatId}:`, err);
      }
    }),
  );
}

function buildAdminOrderCancellationText(order: OrderRecord): string {
  const deliveryLabel = order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка по городу';
  return [
    `❌ <b>ЗАКАЗ ${escapeHtml(order.orderNumber)} ОТМЕНЁН</b>`,
    '',
    `👤 <b>Клиент:</b> ${escapeHtml(order.customerName)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(order.phone)}`,
    `🚚 <b>Способ:</b> ${deliveryLabel}`,
    `📍 <b>Адрес:</b> ${escapeHtml(order.address)}${order.apartment ? `, ${escapeHtml(order.apartment)}` : ''}`,
    `📅 <b>Дата и время:</b> ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
    `💰 <b>Сумма заказа:</b> ${escapeHtml(formatMoney(order.total))}`,
  ].join('\n');
}

function buildMaxOrderReminderText(order: OrderRecord, elapsedMinutes: number): string {
  const deliveryLabel = order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка по городу';
  return [
    `⏰ <b>НАПОМИНАНИЕ: заказ ${escapeHtml(order.orderNumber)} ещё не принят (${elapsedMinutes} мин.)</b>`,
    '',
    `Статус до сих пор: 🆕 <b>Новый</b>`,
    `👤 <b>Клиент:</b> ${escapeHtml(order.customerName)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(order.phone)}`,
    `🚚 <b>Способ:</b> ${deliveryLabel}`,
    `📍 <b>Адрес:</b> ${escapeHtml(order.address)}${order.apartment ? `, ${escapeHtml(order.apartment)}` : ''}`,
    `📅 <b>Дата и время:</b> ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
    `💰 <b>Итого: ${escapeHtml(formatMoney(order.total))}</b>`,
  ].join('\n');
}

const RU_MONTH_GENITIVE_MAP: Record<string, number> = {
  января: 1,
  февраля: 2,
  марта: 3,
  апреля: 4,
  мая: 5,
  июня: 6,
  июля: 7,
  августа: 8,
  сентября: 9,
  октября: 10,
  ноября: 11,
  декабря: 12,
};

function resolveOrderSlotStartUtcMs(order: OrderRecord): number | null {
  const slotMatch = String(order.deliverySlot || '').match(/(\d{1,2})[:.](\d{2})/);
  if (!slotMatch) return null;
  const hour = Number(slotMatch[1]);
  const minute = Number(slotMatch[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  let dateIso = '';
  const rawIso = String(order.deliveryDateIso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawIso)) {
    dateIso = rawIso;
  } else {
    const createdDate = new Date(order.createdAt);
    const baseParts = getMoscowDateTimeParts(Number.isNaN(createdDate.getTime()) ? new Date() : createdDate);
    const rawDate = String(order.deliveryDate || '').trim().toLowerCase();
    if (rawDate.startsWith('сегодня')) {
      dateIso = baseParts.dateIso;
    } else if (rawDate.startsWith('завтра')) {
      const [y, m, d] = baseParts.dateIso.split('-').map(Number);
      const nextDt = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
      dateIso = `${nextDt.getUTCFullYear()}-${String(nextDt.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDt.getUTCDate()).padStart(2, '0')}`;
    } else {
      const ruMatch = rawDate.match(/(\d{1,2})\s+([а-яё]+)/i);
      if (ruMatch) {
        const dayNum = Number(ruMatch[1]);
        const monthNum = RU_MONTH_GENITIVE_MAP[ruMatch[2].toLowerCase()];
        if (dayNum >= 1 && dayNum <= 31 && monthNum) {
          const [baseYear, baseMonth] = baseParts.dateIso.split('-').map(Number);
          const yearNum = monthNum < baseMonth - 1 ? baseYear + 1 : baseYear;
          dateIso = `${yearNum}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        }
      }
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const [year, month, day] = dateIso.split('-').map(Number);
  // Europe/Moscow is permanently UTC+3 (no DST)
  return Date.UTC(year, month - 1, day, hour - 3, minute, 0);
}

function buildPreDeliveryReminderText(order: OrderRecord, minutesLeft: number): string {
  const isPickup = order.deliveryType === 'pickup';
  const deliveryLabel = isPickup ? 'Самовывоз' : 'Доставка по городу';
  const timingLabel = minutesLeft > 0 ? `через ${minutesLeft} мин.` : 'время слота уже наступило';
  const header = isPickup
    ? `📦 <b>НАПОМИНАНИЕ О САМОВЫВОЗЕ (${timingLabel}): заказ ${escapeHtml(order.orderNumber)}</b>`
    : `🚚 <b>НАПОМИНАНИЕ О ДОСТАВКЕ (${timingLabel}): заказ ${escapeHtml(order.orderNumber)}</b>`;

  return [
    header,
    '',
    `📌 <b>Статус сейчас:</b> ${escapeHtml(getStatusBadge(order.status))}`,
    `⏰ <b>Время заказа:</b> ${escapeHtml(order.deliveryDate)} · ${escapeHtml(order.deliverySlot)}`,
    `👤 <b>Клиент:</b> ${escapeHtml(order.customerName)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(order.phone)}`,
    `🚚 <b>Способ:</b> ${deliveryLabel}`,
    `📍 <b>Адрес:</b> ${escapeHtml(order.address)}${order.apartment ? `, ${escapeHtml(order.apartment)}` : ''}`,
    order.comment ? `💬 <b>Комментарий:</b> ${escapeHtml(order.comment)}` : null,
    `💰 <b>Итого: ${escapeHtml(formatMoney(order.total))}</b>`,
  ]
    .filter((v) => v !== null)
    .join('\n');
}

async function sendMaxCancellationAlert(
  order: OrderRecord,
  actor: 'customer' | 'admin' = 'customer',
): Promise<void> {
  const db = loadStore();
  const settings = normalizeSettings(db.settings);
  if (!settings.maxNotifyNewOrders) return;
  const maxCfg = getMaxConfig(db);
  if (!maxCfg || maxCfg.adminRecipientIds.length === 0) return;

  const alertText =
    actor === 'customer'
      ? buildCustomerCancellationAlertText(order)
      : buildAdminOrderCancellationText(order);

  await Promise.all(
    maxCfg.adminRecipientIds.map((recipientId) => sendMaxMessage(recipientId, alertText)),
  );
}

async function sendVkCancellationAlert(
  order: OrderRecord,
  actor: 'customer' | 'admin' = 'customer',
): Promise<void> {
  const db = loadStore();
  const settings = normalizeSettings(db.settings);
  if (!settings.vkNotifyNewOrders) return;
  const vkCfg = getVkNotifyConfig(db);
  if (!vkCfg || vkCfg.adminPeerIds.length === 0) return;

  const alertText =
    actor === 'customer'
      ? buildCustomerCancellationAlertText(order)
      : buildAdminOrderCancellationText(order);

  const results = await Promise.all(
    vkCfg.adminPeerIds.map((peerId) => sendVkCommunityMessageDetailed(peerId, alertText)),
  );
  const succeeded = results.filter((r) => r.ok).map((r) => r.peerId);
  const failed = results
    .filter((r) => !r.ok)
    .map((r) => ({
      peerId: r.peerId,
      errorCode: r.errorCode,
      error: r.friendlyError || `Ошибка отправки на ${r.peerId}`,
    }));
  if (failed.length > 0) {
    recordVkNotifyDiagnostics({
      at: new Date().toISOString(),
      event: 'cancel',
      orderNumber: order.orderNumber,
      status: succeeded.length > 0 ? 'partial' : 'error',
      summary: `Отмена ${order.orderNumber} в ВК: ${failed.map((f) => f.error).join(' ')}`,
      targets: vkCfg.adminPeerIds,
      succeeded,
      failed,
    });
  }
}

async function notifyCustomerPriceChange(order: OrderRecord, oldTotal: number): Promise<void> {
  const tgChatId = order.customerTelegramChatId;
  const maxChatId = order.customerMaxChatId;
  if (!tgChatId && !maxChatId) return;

  const messageText = [
    `✏️ <b>Сумма заказа ${escapeHtml(order.orderNumber)} скорректирована</b>`,
    '',
    `Было: <s>${escapeHtml(formatMoney(oldTotal))}</s>`,
    `Стало: <b>${escapeHtml(formatMoney(order.total))}</b> (по точному весу товаров)`,
    '',
    `Статус заказа: <b>${escapeHtml(order.status)}</b>`,
  ].join('\n');

  if (tgChatId) {
    await sendTelegramMessage(tgChatId, messageText);
  }
  if (maxChatId) {
    await sendMaxCustomerNotification(maxChatId, messageText);
  }
}

interface TelegramCallbackQuery {
  id: string;
  data?: string;
  message?: {
    chat?: { id?: number | string };
    message_id?: number;
    text?: string;
  };
}

// In-memory store for admin waiting to send new sum (chatId:orderId -> true)
const telegramPriceEditSessions = new Map<string, string>();

const liveEventClients = new Set<Response>();

function broadcastOrderUpdate(orderId?: string): void {
  const payload = JSON.stringify({
    type: 'orders_updated',
    orderId: orderId || null,
    ts: Date.now(),
  });
  for (const client of liveEventClients) {
    try {
      client.write(`event: orders\ndata: ${payload}\n\n`);
    } catch {
      liveEventClients.delete(client);
    }
  }
}

function getTelegramWebhookSecret(botToken: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`tg-webhook:${botToken}`)
    .digest('hex')
    .slice(0, 48);
}

async function forceCloseTelegramMessage(
  cfg: { token: string },
  chatId: string,
  messageId: number,
  currentText: string | undefined,
  nextStatus: 'Выполнен' | 'Отменён',
): Promise<void> {
  const statusLine =
    nextStatus === 'Выполнен'
      ? '📌 Статус: 🏁 Выполнен (завершено принудительно)'
      : '📌 Статус: ❌ Отменён (закрыто принудительно)';

  try {
    if (currentText && currentText.trim()) {
      const updatedText = /^📌\s*Статус:.*$/m.test(currentText)
        ? currentText.replace(/^📌\s*Статус:.*$/m, statusLine)
        : `${currentText}\n\n${statusLine}`;
      const resp = await fetch(`https://api.telegram.org/bot${cfg.token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text: updatedText,
          reply_markup: { inline_keyboard: [] },
        }),
      });
      if (resp.ok) return;
    }

    await fetch(`https://api.telegram.org/bot${cfg.token}/editMessageReplyMarkup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      }),
    });
  } catch (err) {
    console.error('Telegram forceCloseTelegramMessage error:', err);
  }
}

function getOwnerTelegramReplyKeyboard() {
  return {
    keyboard: [
      [{ text: '📊 Статистика сегодня' }, { text: '📅 За неделю' }],
      [{ text: '📦 Активные заказы' }, { text: '🧾 Итоги дня' }],
      [{ text: '⚙️ Режим и пауза' }, { text: '🏆 Конкурс' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

async function editOrSendTelegramOwnerMessage(
  token: string,
  chatId: string,
  text: string,
  replyMarkup?: unknown,
  editMessageId?: number,
): Promise<void> {
  if (editMessageId) {
    try {
      const resp = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          message_id: editMessageId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      });
      if (resp.ok) return;
      const errBody = await resp.text();
      if (errBody.includes('message is not modified')) return;
    } catch {
      // Fallback to sendMessage below
    }
  }

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }),
  }).catch(() => {});
}

function getStatsDateRangeMsk(period: 'today' | 'yesterday' | 'week' | 'month'): {
  fromDate: string;
  toDate: string;
  title: string;
} {
  const now = new Date();
  const todayIso = getMoscowDateTimeParts(now).dateIso;
  if (period === 'today') {
    return { fromDate: todayIso, toDate: todayIso, title: `Сегодня (${getMoscowDateTimeParts(now).displayDate})` };
  }
  if (period === 'yesterday') {
    const yd = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const ydParts = getMoscowDateTimeParts(yd);
    return { fromDate: ydParts.dateIso, toDate: ydParts.dateIso, title: `Вчера (${ydParts.displayDate})` };
  }
  if (period === 'week') {
    const start = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    const startParts = getMoscowDateTimeParts(start);
    return { fromDate: startParts.dateIso, toDate: todayIso, title: `Последние 7 дней (с ${startParts.displayDate})` };
  }
  const start = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);
  const startParts = getMoscowDateTimeParts(start);
  return { fromDate: startParts.dateIso, toDate: todayIso, title: `Последние 30 дней (с ${startParts.displayDate})` };
}

async function sendTelegramOwnerStats(
  token: string,
  chatId: string,
  period: 'today' | 'yesterday' | 'week' | 'month',
  editMessageId?: number,
): Promise<void> {
  const db = loadStore();
  const analyticsDb = loadAnalytics();
  const range = getStatsDateRangeMsk(period);
  const summary = computeVisitAnalyticsSummary(db, analyticsDb, range.fromDate, range.toDate);

  const periodOrders = db.orders.filter((order) => {
    const dt = new Date(order.createdAt);
    if (Number.isNaN(dt.getTime())) return false;
    const dIso = getMoscowDateTimeParts(dt).dateIso;
    return dIso >= range.fromDate && dIso <= range.toDate;
  });

  const doneOrders = periodOrders.filter((o) => o.status === 'Выполнен' || o.status === 'Завершён');
  const cancelledOrders = periodOrders.filter((o) => o.status === 'Отменён');
  const activeOrders = periodOrders.filter(
    (o) => o.status !== 'Выполнен' && o.status !== 'Завершён' && o.status !== 'Отменён',
  );

  const doneSum = doneOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const activeSum = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const validOrdersCount = doneOrders.length + activeOrders.length;
  const totalValidSum = doneSum + activeSum;
  const avgCheck = validOrdersCount > 0 ? Math.round(totalValidSum / validOrdersCount) : 0;

  const uniqueVisitors = summary.period.uniqueVisitors;
  const totalViews = summary.period.totalViews;
  const conversionStr =
    uniqueVisitors > 0 ? `${((validOrdersCount / uniqueVisitors) * 100).toFixed(1)}%` : '0%';

  const p = summary.period.platforms;
  const platformParts: string[] = [];
  if (p.web > 0) platformParts.push(`Сайт: ${p.web}`);
  if (p.pwa > 0) platformParts.push(`Приложение: ${p.pwa}`);
  if (p.telegram > 0) platformParts.push(`Telegram: ${p.telegram}`);
  if (p.max > 0) platformParts.push(`MAX: ${p.max}`);

  const topProducts = (summary.behavior?.topAddedProducts || []).slice(0, 4);
  const topLines =
    topProducts.length > 0
      ? topProducts.map((it, idx) => `${idx + 1}. ${escapeHtml(it.productName)} — ${it.adds} добавл.`)
      : ['Пока нет добавлений в корзину за период'];

  const text = [
    `📊 <b>Статистика «ПИКНИК» · ${escapeHtml(range.title)}</b>`,
    '',
    `📦 <b>Заказы:</b> ${periodOrders.length} всего`,
    `• 🏁 Выполнено: <b>${doneOrders.length}</b> (${escapeHtml(formatMoney(doneSum))})`,
    `• 🚚 В работе: <b>${activeOrders.length}</b> (${escapeHtml(formatMoney(activeSum))})`,
    cancelledOrders.length > 0 ? `• ❌ Отменено: ${cancelledOrders.length}` : null,
    `💰 <b>Выручка (без отмен):</b> ${escapeHtml(formatMoney(totalValidSum))}`,
    avgCheck > 0 ? `🧾 <b>Средний чек:</b> ${escapeHtml(formatMoney(avgCheck))}` : null,
    '',
    `👥 <b>Посещаемость:</b>`,
    `• Уникальных посетителей: <b>${uniqueVisitors}</b>`,
    `• Просмотров: <b>${totalViews}</b> · Конверсия: <b>${escapeHtml(conversionStr)}</b>`,
    platformParts.length > 0 ? `• Источники: ${escapeHtml(platformParts.join(' · '))}` : null,
    `• Сейчас на сайте (~5 мин): <b>${summary.behavior?.activeVisitorsNow.length || 0}</b>`,
    '',
    `🛒 <b>Чаще добавляли в корзину:</b>`,
    ...topLines,
  ]
    .filter((v) => v !== null)
    .join('\n');

  const inline_keyboard = [
    [
      { text: period === 'today' ? '• Сегодня •' : 'Сегодня', callback_data: 'adm:stats:today' },
      { text: period === 'yesterday' ? '• Вчера •' : 'Вчера', callback_data: 'adm:stats:yesterday' },
    ],
    [
      { text: period === 'week' ? '• 7 дней •' : '7 дней', callback_data: 'adm:stats:week' },
      { text: period === 'month' ? '• 30 дней •' : '30 дней', callback_data: 'adm:stats:month' },
    ],
    [
      { text: '🔄 Обновить', callback_data: `adm:stats:${period}` },
      { text: '📦 Активные заказы', callback_data: 'adm:orders:active' },
    ],
  ];

  await editOrSendTelegramOwnerMessage(token, chatId, text, { inline_keyboard }, editMessageId);
}

async function sendTelegramOwnerOrders(
  token: string,
  chatId: string,
  mode: 'active' | 'recent',
  editMessageId?: number,
): Promise<void> {
  const db = loadStore();
  const filtered =
    mode === 'active'
      ? db.orders.filter((o) => o.status !== 'Выполнен' && o.status !== 'Завершён' && o.status !== 'Отменён')
      : db.orders;
  const list = filtered.slice(0, 8);

  const lines =
    list.length === 0
      ? [mode === 'active' ? '🎉 Активных заказов сейчас нет.' : 'Заказов пока нет.']
      : list.map((o) => {
          const deliveryShort = o.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка';
          return `${getStatusBadge(o.status)} <b>${escapeHtml(o.orderNumber)}</b> · ${escapeHtml(formatMoney(o.total))}\n👤 ${escapeHtml(o.customerName)} · <code>${escapeHtml(o.phone)}</code>\n🚚 ${deliveryShort} · ${escapeHtml(o.deliveryDate)} ${escapeHtml(o.deliverySlot)}`;
        });

  const text = [
    mode === 'active'
      ? `📦 <b>Активные заказы (${filtered.length})</b>`
      : `🗂 <b>Последние заказы (показано ${list.length} из ${db.orders.length})</b>`,
    '',
    ...lines.map((l, idx) => (idx > 0 ? `\n${l}` : l)),
  ].join('\n');

  const orderButtons: Array<Array<{ text: string; callback_data: string }>> = [];
  for (let i = 0; i < Math.min(list.length, 6); i += 2) {
    const row: Array<{ text: string; callback_data: string }> = [
      {
        text: `${list[i].orderNumber} · ${formatMoney(list[i].total)}`,
        callback_data: `adm:ord:${list[i].id}`,
      },
    ];
    if (list[i + 1]) {
      row.push({
        text: `${list[i + 1].orderNumber} · ${formatMoney(list[i + 1].total)}`,
        callback_data: `adm:ord:${list[i + 1].id}`,
      });
    }
    orderButtons.push(row);
  }

  const inline_keyboard = [
    ...orderButtons,
    [
      {
        text: mode === 'active' ? '🗂 Все последние' : '📦 Только активные',
        callback_data: mode === 'active' ? 'adm:orders:recent' : 'adm:orders:active',
      },
      { text: '🔄 Обновить', callback_data: `adm:orders:${mode}` },
    ],
  ];

  await editOrSendTelegramOwnerMessage(token, chatId, text, { inline_keyboard }, editMessageId);
}

async function sendTelegramOwnerOrderCard(
  token: string,
  chatId: string,
  orderId: string,
  editMessageId?: number,
): Promise<void> {
  const db = loadStore();
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) {
    await editOrSendTelegramOwnerMessage(
      token,
      chatId,
      '⚠️ Заказ не найден в базе.',
      { inline_keyboard: [[{ text: '⬅️ К списку заказов', callback_data: 'adm:orders:active' }]] },
      editMessageId,
    );
    return;
  }

  const text = buildTelegramOrderText(order);
  const kb = buildTelegramOrderKeyboard(order);
  const inline_keyboard = [
    ...kb.inline_keyboard,
    [{ text: '⬅️ К списку заказов', callback_data: 'adm:orders:active' }],
  ];

  await editOrSendTelegramOwnerMessage(token, chatId, text, { inline_keyboard }, editMessageId);
}

async function sendTelegramOwnerModeControl(
  token: string,
  chatId: string,
  editMessageId?: number,
): Promise<void> {
  const db = loadStore();
  const settings = normalizeSettings(db.settings);
  const msk = getMoscowDateTimeParts();
  const mskTimeStr = `${String(msk.hour).padStart(2, '0')}:${String(msk.minute).padStart(2, '0')}`;
  const cutoff = parseServerTimeHHMM(settings.orderCutoffTime, '18:00');
  const afterCutoff = msk.hour * 60 + msk.minute >= cutoff.totalMinutes;

  const freeText =
    settings.freeDeliveryFrom > 0 ? `бесплатно от ${formatMoney(settings.freeDeliveryFrom)}` : 'без порога';

  const text = [
    `⚙️ <b>Режим работы и управление сайтом</b>`,
    `🕒 Москва: <b>${mskTimeStr} МСК</b>`,
    '',
    `• Приём заказов: <b>${settings.ordersPaused ? '⏸ НА ЭКСТРЕННОЙ ПАУЗЕ' : afterCutoff ? `🌙 Завершён на сегодня (после ${settings.orderCutoffTime})` : '✅ Открыт'}</b>`,
    settings.ordersPaused ? `• Текст паузы: <i>${escapeHtml(settings.ordersPausedReason)}</i>` : null,
    `• Часы работы: ${escapeHtml(settings.workHoursLabel)}`,
    `• Доставка в воскресенье: <b>${settings.sundayDeliveryEnabled ? '✅ Включена' : '❌ Выключена'}</b>`,
    `• Доставка: от ${escapeHtml(formatMoney(settings.minDeliveryOrder))} · ${escapeHtml(formatMoney(settings.deliveryFee))} (${escapeHtml(freeText)})`,
    settings.pickupDiscountPercent > 0
      ? `• Скидка за самовывоз: <b>${settings.pickupDiscountPercent}%</b>`
      : null,
    `• Анонс-баннер: <b>${settings.announcementEnabled ? '✅ Включён' : '⚪ Выключен'}</b>`,
  ]
    .filter((v) => v !== null)
    .join('\n');

  const inline_keyboard = [
    [
      {
        text: settings.ordersPaused ? '▶️ Снять экстренную паузу' : '⏸ Включить экстренную паузу',
        callback_data: settings.ordersPaused ? 'adm:pause:off' : 'adm:pause:on',
      },
    ],
    [
      {
        text: settings.announcementEnabled ? '📣 Выключить анонс-баннер' : '📣 Включить анонс-баннер',
        callback_data: 'adm:ann:toggle',
      },
    ],
    [
      {
        text: settings.sundayDeliveryEnabled ? '📅 Доставка в Вс: Выкл' : '📅 Доставка в Вс: Вкл',
        callback_data: 'adm:sunday:toggle',
      },
      { text: '🔄 Обновить', callback_data: 'adm:mode:refresh' },
    ],
  ];

  await editOrSendTelegramOwnerMessage(token, chatId, text, { inline_keyboard }, editMessageId);
}

async function sendTelegramOwnerContestStatus(
  token: string,
  chatId: string,
  editMessageId?: number,
): Promise<void> {
  const db = loadStore();
  const contest = normalizeContestConfig(db.contest);
  const eligible = getEligibleContestOrders(db, contest);
  const totalTickets = eligible.reduce((s, e) => s + e.tickets, 0);

  const winnersLines =
    contest.lastDraw && contest.lastDraw.winners.length > 0
      ? [
          '',
          `🥇 <b>Последний розыгрыш (${contest.lastDraw.winners.length} побед.):</b>`,
          ...contest.lastDraw.winners.map(
            (w) => `${w.place}. ${escapeHtml(w.orderNumber)} — ${escapeHtml(w.customerName)} (${escapeHtml(formatMoney(w.total))})`,
          ),
        ]
      : ['','Розыгрыш в этом периоде ещё не проводился.'];

  const text = [
    `🏆 <b>Конкурс среди покупателей</b>`,
    `• Статус: <b>${contest.enabled ? '🟢 Включён на сайте' : '⚪ Выключен'}</b>`,
    `• Название: <b>${escapeHtml(contest.title)}</b>`,
    `• Даты: ${escapeHtml(contest.startDate)} — ${escapeHtml(contest.endDate)}`,
    `• Победителей: <b>${contest.winnersCount}</b> · Мин. сумма: ${escapeHtml(formatMoney(contest.minOrderTotal))}`,
    `• Выполненных заказов в период: <b>${eligible.length}</b> (билетов: <b>${totalTickets}</b>)`,
    ...winnersLines,
  ].join('\n');

  const inline_keyboard = [
    [
      {
        text: contest.enabled ? '⚪ Выключить конкурс' : '🟢 Включить конкурс',
        callback_data: 'adm:contest:toggle',
      },
      { text: '🔄 Обновить', callback_data: 'adm:contest:refresh' },
    ],
  ];

  await editOrSendTelegramOwnerMessage(token, chatId, text, { inline_keyboard }, editMessageId);
}

async function processTelegramCallbackQuery(
  cq: TelegramCallbackQuery,
  cfg: { token: string; chatIds: string[] },
): Promise<void> {
  if (!cq.data) return;

  const chatId = cq.message?.chat?.id !== undefined ? String(cq.message.chat.id) : '';
  if (!chatId || !cfg.chatIds.includes(chatId)) {
    return;
  }

  const parts = cq.data.split(':');
  if (parts[0] === 'adm') {
    const scope = parts[1] || '';
    const sub = parts[2] || '';
    const msgId = cq.message?.message_id;
    let cbNotice = 'Готово';

    if (scope === 'stats') {
      const period =
        sub === 'yesterday' || sub === 'week' || sub === 'month' ? sub : 'today';
      await sendTelegramOwnerStats(cfg.token, chatId, period, msgId);
      cbNotice = 'Статистика обновлена';
    } else if (scope === 'orders') {
      const mode = sub === 'recent' ? 'recent' : 'active';
      await sendTelegramOwnerOrders(cfg.token, chatId, mode, msgId);
      cbNotice = 'Список заказов обновлён';
    } else if (scope === 'ord' && sub) {
      await sendTelegramOwnerOrderCard(cfg.token, chatId, sub, msgId);
      cbNotice = 'Карточка заказа';
    } else if (scope === 'mode') {
      await sendTelegramOwnerModeControl(cfg.token, chatId, msgId);
      cbNotice = 'Статус обновлён';
    } else if (scope === 'pause') {
      const db = loadStore();
      const cur = normalizeSettings(db.settings);
      cur.ordersPaused = sub === 'on';
      db.settings = cur;
      saveStore(db);
      await sendTelegramOwnerModeControl(cfg.token, chatId, msgId);
      cbNotice = cur.ordersPaused ? '⏸ Приём заказов на паузе' : '▶️ Приём заказов возобновлён';
    } else if (scope === 'ann') {
      const db = loadStore();
      const cur = normalizeSettings(db.settings);
      cur.announcementEnabled = !cur.announcementEnabled;
      db.settings = cur;
      saveStore(db);
      await sendTelegramOwnerModeControl(cfg.token, chatId, msgId);
      cbNotice = cur.announcementEnabled ? '📣 Анонс-баннер включён' : 'Анонс-баннер выключен';
    } else if (scope === 'sunday') {
      const db = loadStore();
      const cur = normalizeSettings(db.settings);
      cur.sundayDeliveryEnabled = !cur.sundayDeliveryEnabled;
      db.settings = cur;
      saveStore(db);
      await sendTelegramOwnerModeControl(cfg.token, chatId, msgId);
      cbNotice = cur.sundayDeliveryEnabled ? 'Доставка в воскресенье включена' : 'Доставка в воскресенье выключена';
    } else if (scope === 'contest') {
      if (sub === 'toggle') {
        const db = loadStore();
        const curContest = normalizeContestConfig(db.contest);
        curContest.enabled = !curContest.enabled;
        db.contest = curContest;
        saveStore(db);
        cbNotice = curContest.enabled ? '🏆 Конкурс включён' : 'Конкурс выключен';
      } else {
        cbNotice = 'Статус конкурса обновлён';
      }
      await sendTelegramOwnerContestStatus(cfg.token, chatId, msgId);
    } else if (scope === 'report') {
      await sendTelegramDailyReport({ targetChatId: chatId, markAsSent: false });
      cbNotice = 'Отчёт за день отправлен';
    }

    await fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        callback_query_id: cq.id,
        text: cbNotice,
      }),
    }).catch(() => {});
    return;
  }

  if (parts.length < 3 || parts[0] !== 'ord') return;

  const action = parts[1];
  const orderId = parts[2];

  const db = loadStore();
  const idx = db.orders.findIndex((o) => o.id === orderId);

  if (action === 'editprice') {
    if (idx === -1 && cq.message?.message_id) {
      await Promise.allSettled([
        fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            callback_query_id: cq.id,
            text: 'Заказ не найден в текущей базе — используйте «Принудительно завершить».',
          }),
        }),
        fetch(`https://api.telegram.org/bot${cfg.token}/editMessageReplyMarkup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            chat_id: chatId,
            message_id: cq.message.message_id,
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '🏁 Принудительно завершить', callback_data: `ord:forcedone:${orderId}` },
                  { text: '❌ Закрыть (Отменён)', callback_data: `ord:forcecancel:${orderId}` },
                ],
              ],
            },
          }),
        }),
      ]);
      return;
    }

    telegramPriceEditSessions.set(`${chatId}`, orderId);
    await Promise.allSettled([
      fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          callback_query_id: cq.id,
          text: 'Введите новую итоговую сумму заказа (в рублях) в чат:',
        }),
      }),
      fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          text: `✏️ Введите новую итоговую сумму (только число в рублях) для заказа <b>${orderId}</b>:`,
          parse_mode: 'HTML',
        }),
      }),
    ]);
    return;
  }

  const nextStatus: OrderStatus | null =
    action === 'accept'
      ? 'Принят'
      : action === 'delivery'
        ? 'В доставке'
        : action === 'done' || action === 'forcedone'
          ? 'Выполнен'
          : action === 'cancel' || action === 'forcecancel'
            ? 'Отменён'
            : null;

  if (!nextStatus) return;

  let answerText = 'Заказ не найден';
  let updatedOrder: OrderRecord | null = null;

  if (idx !== -1) {
    const nowIso = new Date().toISOString();
    const prevStatus = db.orders[idx].status;
    db.orders[idx].status = nextStatus;
    db.orders[idx].statusUpdatedAt = nowIso;
    if (nextStatus === 'Выполнен') {
      db.orders[idx].trackingFinished = true;
      db.orders[idx].trackingFinishedAt = nowIso;
    }
    if (
      cq.message?.message_id &&
      !db.orders[idx].telegramMessages?.some(
        (m) => m.chatId === chatId && m.messageId === cq.message?.message_id,
      )
    ) {
      db.orders[idx].telegramMessages = [
        ...(db.orders[idx].telegramMessages || []),
        { chatId, messageId: cq.message.message_id },
      ];
    }
    saveStore(db);
    updatedOrder = db.orders[idx];
    answerText = `ПИКНИК: ${updatedOrder.orderNumber} — ${nextStatus}`;
    broadcastOrderUpdate(updatedOrder.id);
    if (prevStatus !== nextStatus) {
      void notifyCustomerOrderStatusChange(updatedOrder);
      if (nextStatus === 'Отменён') {
        void sendMaxCancellationAlert(updatedOrder, 'admin');
        void sendVkCancellationAlert(updatedOrder, 'admin');
      }
    }
  } else if (cq.message?.message_id) {
    // Order was not found in db.orders (e.g., older wiped record) -> always allow force completion/closing in Telegram
    if (
      action === 'done' ||
      action === 'forcedone' ||
      action === 'cancel' ||
      action === 'forcecancel'
    ) {
      const closedStatus: 'Выполнен' | 'Отменён' =
        nextStatus === 'Отменён' ? 'Отменён' : 'Выполнен';
      answerText =
        closedStatus === 'Выполнен'
          ? '✅ Заказ принудительно завершён (Выполнен)'
          : '✅ Заказ принудительно закрыт (Отменён)';
      await Promise.allSettled([
        fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            callback_query_id: cq.id,
            text: answerText,
          }),
        }),
        forceCloseTelegramMessage(
          cfg,
          chatId,
          cq.message.message_id,
          cq.message.text,
          closedStatus,
        ),
      ]);
      return;
    }

    answerText = 'Заказ отсутствует в текущей базе — нажмите «Принудительно завершить».';
    await Promise.allSettled([
      fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          callback_query_id: cq.id,
          text: answerText,
        }),
      }),
      fetch(`https://api.telegram.org/bot${cfg.token}/editMessageReplyMarkup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          message_id: cq.message.message_id,
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🏁 Принудительно завершить', callback_data: `ord:forcedone:${orderId}` },
                { text: '❌ Закрыть (Отменён)', callback_data: `ord:forcecancel:${orderId}` },
              ],
            ],
          },
        }),
      }),
    ]);
    return;
  }

  await Promise.allSettled([
    fetch(`https://api.telegram.org/bot${cfg.token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        callback_query_id: cq.id,
        text: answerText,
      }),
    }),
    updatedOrder ? syncTelegramOrderMessages(updatedOrder) : Promise.resolve(),
    updatedOrder ? syncVkOrderMessages(updatedOrder) : Promise.resolve(),
  ]);
}

function getPublicAppUrl(): string | null {
  const candidates = [process.env.APP_URL, process.env.PUBLIC_URL];
  for (const raw of candidates) {
    const val = raw?.trim();
    if (val && val !== 'MY_APP_URL' && /^https:\/\/.+/i.test(val)) {
      return val.replace(/\/+$/, '');
    }
  }
  return null;
}

async function configureTelegramMiniAppMenu(token: string): Promise<void> {
  const publicUrl = getPublicAppUrl();
  try {
    await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        commands: [
          { command: 'start', description: 'Открыть магазин «ПИКНИК»' },
          { command: 'app', description: 'Запустить мини-приложение' },
          { command: 'panel', description: 'Кнопки управления и статистика (владельцу)' },
        ],
      }),
    });

    if (publicUrl) {
      await fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          menu_button: {
            type: 'web_app',
            text: 'Магазин',
            web_app: { url: publicUrl },
          },
        }),
      });
    }
  } catch {
    // Ignore menu setup network errors
  }
}

async function processTelegramTextMessage(
  chatId: string,
  rawText: string,
  cfg: { token: string; chatIds: string[] },
): Promise<void> {
  if (!chatId || !rawText) return;

  const trimmed = rawText.trim();
  const cmd = trimmed.split(/\s+/)[0].toLowerCase().split('@')[0];
  const isOwner = cfg.chatIds.includes(chatId);

  if (!isOwner && /^-?\d+$/.test(chatId)) {
    const db = loadStore();
    const existing = Array.isArray(db.telegramBotUsers) ? db.telegramBotUsers : [];
    if (!existing.includes(chatId)) {
      db.telegramBotUsers = [...existing, chatId].slice(-5000);
      saveStore(db);
    }
  }

  if (cmd === '/start' || cmd === '/app' || cmd === '/shop' || cmd === '/menu' || cmd === '/panel' || cmd === '/admin') {
    const publicUrl = getPublicAppUrl();
    if (isOwner && (cmd === '/start' || cmd === '/panel' || cmd === '/admin' || cmd === '/menu')) {
      const siteBtn = publicUrl
        ? { text: '🛒 Открыть сайт/приложение', web_app: { url: publicUrl } }
        : { text: '🌐 Открыть сайт', url: 'https://edaknd.ru' };

      await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          text: [
            '🛠 <b>Панель управления магазином «ПИКНИК»</b>',
            '',
            'Кнопки внизу экрана всегда под рукой: статистика за день/неделю/месяц, активные заказы, отчёт дня, экстренная пауза и конкурс.',
          ].join('\n'),
          parse_mode: 'HTML',
          reply_markup: getOwnerTelegramReplyKeyboard(),
        }),
      }).catch(() => {});

      await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          text: '⚡ Быстрый выбор раздела:',
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '📊 Статистика сегодня', callback_data: 'adm:stats:today' },
                { text: '📦 Активные заказы', callback_data: 'adm:orders:active' },
              ],
              [
                { text: '⚙️ Режим и пауза', callback_data: 'adm:mode:refresh' },
                { text: '🏆 Конкурс', callback_data: 'adm:contest:refresh' },
              ],
              [siteBtn],
            ],
          },
        }),
      }).catch(() => {});
      return;
    }

    const inline_keyboard = publicUrl
      ? [[{ text: '🛒 Открыть магазин «ПИКНИК»', web_app: { url: publicUrl } }]]
      : [[{ text: '🌭 Перейти на edaknd.ru', url: 'https://edaknd.ru' }]];

    await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text: [
          '🥩 <b>Магазин «ПИКНИК» · г. Кандалакша</b>',
          '',
          'Отборное мясо, северная рыба, пельмени и полуфабрикаты собственного производства с доставкой на дом.',
          'Нажмите кнопку ниже, чтобы открыть каталог и оформить заказ прямо здесь:',
        ].join('\n'),
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard },
      }),
    }).catch(() => {});
    return;
  }

  const cleanedPhone = trimmed.replace(/[\s\-()]/g, '');
  if (/^(\+7|8|7)\d{10}$/.test(cleanedPhone)) {
    const db = loadStore();
    const normalized = normalizePhone(cleanedPhone);
    db.phoneToTelegramChat = db.phoneToTelegramChat || {};
    db.phoneToTelegramChat[normalized] = chatId;
    saveStore(db);
    await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text: `✅ Номер <b>${escapeHtml(trimmed)}</b> успешно привязан! Теперь уведомления о статусах ваших заказов будут приходить прямо в этот чат.`,
        parse_mode: 'HTML',
      }),
    }).catch(() => {});
    return;
  }

  if (!isOwner) return;

  const lower = trimmed.toLowerCase();

  if (cmd === '/report' || lower === 'отчет' || lower === 'отчёт' || trimmed === '🧾 Итоги дня') {
    await sendTelegramDailyReport({ targetChatId: chatId, markAsSent: false });
    return;
  }
  if (cmd === '/stats' || trimmed === '📊 Статистика сегодня' || lower === 'статистика') {
    await sendTelegramOwnerStats(cfg.token, chatId, 'today');
    return;
  }
  if (trimmed === '📅 За неделю' || lower === 'неделя') {
    await sendTelegramOwnerStats(cfg.token, chatId, 'week');
    return;
  }
  if (cmd === '/orders' || trimmed === '📦 Активные заказы' || lower === 'заказы') {
    await sendTelegramOwnerOrders(cfg.token, chatId, 'active');
    return;
  }
  if (cmd === '/pause' || trimmed === '⚙️ Режим и пауза' || lower === 'режим' || lower === 'пауза') {
    await sendTelegramOwnerModeControl(cfg.token, chatId);
    return;
  }
  if (cmd === '/contest' || trimmed === '🏆 Конкурс' || lower === 'конкурс') {
    await sendTelegramOwnerContestStatus(cfg.token, chatId);
    return;
  }

  const pendingOrderId = telegramPriceEditSessions.get(chatId);
  if (!pendingOrderId) return;

  // Extract numeric price even if user typed "1500 руб" or "1 500" or "1500,50"
  const cleaned = rawText.trim().replace(/\s+/g, '').replace(',', '.');
  const match = cleaned.match(/(\d+(?:\.\d+)?)/);
  const newTotal = match ? Number(match[1]) : NaN;

  if (Number.isFinite(newTotal) && newTotal >= 0) {
    telegramPriceEditSessions.delete(chatId);
    const db = loadStore();
    const idx = db.orders.findIndex((o) => o.id === pendingOrderId);
    if (idx !== -1) {
      const oldTotal = db.orders[idx].total;
      db.orders[idx].total = Math.round(newTotal);
      db.orders[idx].statusUpdatedAt = new Date().toISOString();
      saveStore(db);
      const updatedOrder = db.orders[idx];
      broadcastOrderUpdate(updatedOrder.id);
      await Promise.allSettled([
        syncTelegramOrderMessages(updatedOrder),
        syncVkOrderMessages(updatedOrder),
      ]);
      if (oldTotal !== updatedOrder.total) {
        void notifyCustomerPriceChange(updatedOrder, oldTotal);
      }

      await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          chat_id: chatId,
          text: `✅ Сумма заказа <b>${updatedOrder.orderNumber}</b> успешно изменена: <s>${oldTotal} ₽</s> → <b>${updatedOrder.total} ₽</b>`,
          parse_mode: 'HTML',
        }),
      }).catch(() => {});
    }
  } else {
    await fetch(`https://api.telegram.org/bot${cfg.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        chat_id: chatId,
        text: `⚠️ Не удалось распознать сумму. Введите только число (например: 1450):`,
      }),
    }).catch(() => {});
  }
}

let telegramPollerStarted = false;
let syncUpdatesInFlight: Promise<void> | null = null;

async function pullTelegramUpdates(longPollSeconds: number): Promise<void> {
  const cfg = getTelegramConfig();
  if (!cfg) return;
  if (syncUpdatesInFlight) {
    return syncUpdatesInFlight;
  }

  const run = async () => {
    const controller = new AbortController();
    const timeoutMs = (longPollSeconds + 5) * 1000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const initialDb = loadStore();
      const currentOffset = initialDb.telegramUpdateOffset || 0;

      const resp = await fetch(`https://api.telegram.org/bot${cfg.token}/getUpdates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          offset: currentOffset,
          timeout: longPollSeconds,
          allowed_updates: ['callback_query', 'message'],
        }),
      });

      if (!resp.ok) {
        if (resp.status === 409) {
          await new Promise((r) => setTimeout(r, 2000));
        }
        return;
      }

      const payload = (await resp.json()) as {
        ok?: boolean;
        result?: Array<{
          update_id: number;
          callback_query?: TelegramCallbackQuery;
          message?: {
            chat?: { id?: number | string };
            text?: string;
          };
        }>;
      };

      if (!payload.ok || !Array.isArray(payload.result) || payload.result.length === 0) {
        return;
      }

      let maxOffset = currentOffset;
      for (const update of payload.result) {
        maxOffset = Math.max(maxOffset, update.update_id + 1);
        if (update.callback_query) {
          await processTelegramCallbackQuery(update.callback_query, cfg);
        } else if (update.message?.text) {
          const chatId = update.message.chat?.id !== undefined ? String(update.message.chat.id) : '';
          await processTelegramTextMessage(chatId, update.message.text, cfg);
        }
      }

      if (maxOffset > currentOffset) {
        const latestDb = loadStore();
        latestDb.telegramUpdateOffset = Math.max(latestDb.telegramUpdateOffset || 0, maxOffset);
        saveStore(latestDb);
      }
    } catch {
      // Ignore transient abort or network timeout errors
    } finally {
      clearTimeout(timer);
      syncUpdatesInFlight = null;
    }
  };

  syncUpdatesInFlight = run();
  return syncUpdatesInFlight;
}

function startTelegramCallbackPoller(): void {
  if (telegramPollerStarted) return;
  const tg = getTelegramConfig();
  if (!tg) return;
  telegramPollerStarted = true;

  const explicitWebhook = process.env.TELEGRAM_WEBHOOK_URL?.trim();

  const runLoop = async () => {
    void configureTelegramMiniAppMenu(tg.token);

    if (explicitWebhook) {
      try {
        await fetch(`https://api.telegram.org/bot${tg.token}/setWebhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            url: explicitWebhook,
            allowed_updates: ['callback_query', 'message'],
            secret_token: getTelegramWebhookSecret(tg.token),
          }),
        });
      } catch {
        // Ignore webhook setup error
      }
      return;
    }

    try {
      await fetch(`https://api.telegram.org/bot${tg.token}/deleteWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ drop_pending_updates: false }),
      });
    } catch {
      // Ignore startup webhook cleanup errors
    }

    while (true) {
      const cfg = getTelegramConfig();
      if (!cfg) {
        await new Promise((r) => setTimeout(r, 10000));
        continue;
      }
      await pullTelegramUpdates(8);
      await new Promise((r) => setTimeout(r, 150));
    }
  };

  void runLoop();
}

async function notifyNewOrder(order: OrderRecord): Promise<void> {
  try {
    startTelegramCallbackPoller();
    await Promise.allSettled([
      sendTelegramOrderNotification(order.id),
      sendMaxOrderNotification(order.id),
      sendVkOrderNotification(order.id),
      sendCustomerOrderConfirmation(order),
    ]);
  } catch (err) {
    console.error('Order notification error:', err);
  }
}

function getMoscowDateTimeParts(date = new Date()): {
  dateIso: string;
  displayDate: string;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const getStr = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const year = getStr('year');
  const month = getStr('month');
  const day = getStr('day');
  const rawHour = Number(getStr('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(getStr('minute'));

  return {
    dateIso: `${year}-${month}-${day}`,
    displayDate: `${day}.${month}.${year}`,
    hour,
    minute,
  };
}

function computeVisitAnalyticsSummary(
  db: StoreDatabase,
  analyticsDb: AnalyticsDatabase,
  fromDate?: string,
  toDate?: string,
) {
  const analytics = analyticsDb.visitAnalytics || {};
  const todayIso = getMoscowDateTimeParts().dateIso;
  const yesterdayDt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const yesterdayIso = getMoscowDateTimeParts(yesterdayDt).dateIso;

  const allEntries = Object.values(analytics)
    .filter((rec) => rec && typeof rec.dateIso === 'string')
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso));

  const allUniqueSet = new Set<string>();
  let allViews = 0;
  for (const rec of allEntries) {
    allViews += Number(rec.views) || 0;
    for (const vid of rec.visitorIds || []) {
      allUniqueSet.add(vid);
    }
  }

  const periodEntries = allEntries.filter((rec) => {
    if (fromDate && rec.dateIso < fromDate) return false;
    if (toDate && rec.dateIso > toDate) return false;
    return true;
  });

  const periodUniqueSet = new Set<string>();
  let periodViews = 0;
  const platforms = { web: 0, pwa: 0, telegram: 0, max: 0 };

  const daily = periodEntries.map((rec) => {
    const recViews = Number(rec.views) || 0;
    const recVisitors = Array.isArray(rec.visitorIds) ? rec.visitorIds : [];
    const recPlatforms = {
      web: Number(rec.platforms?.web) || 0,
      pwa: Number(rec.platforms?.pwa) || 0,
      telegram: Number(rec.platforms?.telegram) || 0,
      max: Number(rec.platforms?.max) || 0,
    };
    periodViews += recViews;
    platforms.web += recPlatforms.web;
    platforms.pwa += recPlatforms.pwa;
    platforms.telegram += recPlatforms.telegram;
    platforms.max += recPlatforms.max;
    for (const vid of recVisitors) {
      periodUniqueSet.add(vid);
    }
    return {
      dateIso: rec.dateIso,
      views: recViews,
      uniqueVisitors: recVisitors.length,
      platforms: recPlatforms,
    };
  });

  const todayRec = analytics[todayIso];
  const yesterdayRec = analytics[yesterdayIso];

  // Behavior analytics from activityEvents & orders
  const allEvents = Array.isArray(analyticsDb.activityEvents) ? analyticsDb.activityEvents : [];
  const periodEvents = allEvents.filter((ev) => {
    if (!ev || typeof ev.dateIso !== 'string') return false;
    if (fromDate && ev.dateIso < fromDate) return false;
    if (toDate && ev.dateIso > toDate) return false;
    return true;
  });

  const nowTs = Date.now();
  const activeCutoff = nowTs - 5 * 60 * 1000;
  const activeVisitorMap = new Map<
    string,
    {
      visitorId: string;
      platform: 'web' | 'pwa' | 'telegram' | 'max';
      lastTs: number;
      lastActionType: ActivityEventType;
      lastDetail?: string;
      eventsCount: number;
    }
  >();

  const formatEventDetail = (ev: ActivityEventRecord): string | undefined => {
    if (ev.productName) {
      if (ev.type === 'add_to_cart' || ev.type === 'remove_from_cart') {
        return ev.productName;
      }
      return ev.quantity ? `${ev.productName} × ${ev.quantity}${ev.unit ? ` ${ev.unit}` : ''}` : ev.productName;
    }
    if (ev.query) return `«${ev.query}»`;
    if (ev.categoryName) return ev.categoryName;
    if (typeof ev.amount === 'number' && ev.amount > 0) return `${Math.round(ev.amount)} ₽`;
    return undefined;
  };

  for (const ev of allEvents) {
    if (!ev || typeof ev.ts !== 'number' || ev.ts < activeCutoff) continue;
    const prev = activeVisitorMap.get(ev.visitorId);
    if (!prev) {
      activeVisitorMap.set(ev.visitorId, {
        visitorId: ev.visitorId,
        platform: ev.platform || 'web',
        lastTs: ev.ts,
        lastActionType: ev.type,
        lastDetail: formatEventDetail(ev),
        eventsCount: 1,
      });
    } else {
      prev.eventsCount += 1;
      if (ev.ts >= prev.lastTs) {
        prev.lastTs = ev.ts;
        prev.platform = ev.platform || prev.platform;
        prev.lastActionType = ev.type;
        prev.lastDetail = formatEventDetail(ev);
      }
    }
  }

  const productViewVisitors = new Set<string>();
  const addToCartVisitors = new Set<string>();
  const openCartVisitors = new Set<string>();
  const checkoutVisitors = new Set<string>();
  let productViewEvents = 0;
  let addToCartEvents = 0;
  let openCartEvents = 0;
  let checkoutEvents = 0;

  const productStatsMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      views: number;
      adds: number;
      removes: number;
      totalQty: number;
      unit?: string;
      totalAmount: number;
    }
  >();
  const categoryStatsMap = new Map<string, { categoryId: string; categoryName: string; clicks: number }>();
  const searchStatsMap = new Map<string, { query: string; count: number; lastTs: number }>();
  const hourlyActivity = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    visits: 0,
    adds: 0,
    orders: 0,
  }));

  for (const ev of periodEvents) {
    const h = Number.isInteger(ev.hourMsk) && ev.hourMsk >= 0 && ev.hourMsk < 24 ? ev.hourMsk : 0;
    if (ev.type === 'visit') {
      hourlyActivity[h].visits += 1;
    } else if (ev.type === 'product_view') {
      productViewEvents += 1;
      productViewVisitors.add(ev.visitorId);
      if (ev.productId || ev.productName) {
        const key = ev.productId || ev.productName || 'unknown';
        const cur = productStatsMap.get(key) || {
          productId: key,
          productName: ev.productName || key,
          views: 0,
          adds: 0,
          removes: 0,
          totalQty: 0,
          unit: ev.unit,
          totalAmount: 0,
        };
        cur.views += 1;
        if (ev.productName) cur.productName = ev.productName;
        productStatsMap.set(key, cur);
      }
    } else if (ev.type === 'add_to_cart') {
      addToCartEvents += 1;
      addToCartVisitors.add(ev.visitorId);
      hourlyActivity[h].adds += 1;
      if (ev.productId || ev.productName) {
        const key = ev.productId || ev.productName || 'unknown';
        const cur = productStatsMap.get(key) || {
          productId: key,
          productName: ev.productName || key,
          views: 0,
          adds: 0,
          removes: 0,
          totalQty: 0,
          unit: ev.unit,
          totalAmount: 0,
        };
        cur.adds += 1;
        cur.totalQty = Math.round((cur.totalQty + (Number(ev.quantity) || 0)) * 10) / 10;
        cur.totalAmount += Math.round(Number(ev.amount) || 0);
        if (ev.unit && !cur.unit) cur.unit = ev.unit;
        if (ev.productName) cur.productName = ev.productName;
        productStatsMap.set(key, cur);
      }
    } else if (ev.type === 'remove_from_cart') {
      if (ev.productId || ev.productName) {
        const key = ev.productId || ev.productName || 'unknown';
        const cur = productStatsMap.get(key) || {
          productId: key,
          productName: ev.productName || key,
          views: 0,
          adds: 0,
          removes: 0,
          totalQty: 0,
          unit: ev.unit,
          totalAmount: 0,
        };
        cur.removes += 1;
        if (ev.productName) cur.productName = ev.productName;
        productStatsMap.set(key, cur);
      }
    } else if (ev.type === 'open_cart') {
      openCartEvents += 1;
      openCartVisitors.add(ev.visitorId);
    } else if (ev.type === 'start_checkout') {
      checkoutEvents += 1;
      checkoutVisitors.add(ev.visitorId);
    } else if (ev.type === 'category_select' && (ev.categoryId || ev.categoryName)) {
      const key = ev.categoryId || ev.categoryName || 'all';
      const cur = categoryStatsMap.get(key) || {
        categoryId: key,
        categoryName: ev.categoryName || key,
        clicks: 0,
      };
      cur.clicks += 1;
      if (ev.categoryName) cur.categoryName = ev.categoryName;
      categoryStatsMap.set(key, cur);
    } else if (ev.type === 'search' && ev.query) {
      const normQ = ev.query.trim().toLowerCase();
      if (normQ.length >= 2) {
        const cur = searchStatsMap.get(normQ) || { query: ev.query.trim(), count: 0, lastTs: ev.ts };
        cur.count += 1;
        if (ev.ts > cur.lastTs) cur.lastTs = ev.ts;
        searchStatsMap.set(normQ, cur);
      }
    }
  }

  let periodOrderCount = 0;
  for (const order of db.orders) {
    if (order.status === 'Отменён') continue;
    const dt = new Date(order.createdAt);
    if (Number.isNaN(dt.getTime())) continue;
    const msk = getMoscowDateTimeParts(dt);
    if (fromDate && msk.dateIso < fromDate) continue;
    if (toDate && msk.dateIso > toDate) continue;
    periodOrderCount += 1;
    if (msk.hour >= 0 && msk.hour < 24) {
      hourlyActivity[msk.hour].orders += 1;
    }
  }

  const allProductStats = Array.from(productStatsMap.values());
  const topAddedProducts = [...allProductStats]
    .filter((p) => p.adds > 0 || p.removes > 0)
    .sort((a, b) => b.adds - a.adds || a.removes - b.removes)
    .slice(0, 15);
  const topViewedProducts = [...allProductStats]
    .filter((p) => p.views > 0)
    .sort((a, b) => b.views - a.views || b.adds - a.adds)
    .slice(0, 15);
  const topCategories = Array.from(categoryStatsMap.values())
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 12);
  const topSearches = Array.from(searchStatsMap.values())
    .sort((a, b) => b.count - a.count || b.lastTs - a.lastTs)
    .slice(0, 15);

  const recentEvents = [...periodEvents]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 100)
    .map((ev) => {
      if (ev.type !== 'add_to_cart' && ev.type !== 'remove_from_cart') return ev;
      const { quantity: _q, unit: _u, amount: _a, ...rest } = ev;
      return rest;
    });

  return {
    period: {
      uniqueVisitors: periodUniqueSet.size,
      totalViews: periodViews,
      platforms,
      daily,
    },
    today: {
      dateIso: todayIso,
      uniqueVisitors: Array.isArray(todayRec?.visitorIds) ? todayRec.visitorIds.length : 0,
      views: Number(todayRec?.views) || 0,
    },
    yesterday: {
      dateIso: yesterdayIso,
      uniqueVisitors: Array.isArray(yesterdayRec?.visitorIds) ? yesterdayRec.visitorIds.length : 0,
      views: Number(yesterdayRec?.views) || 0,
    },
    allTime: {
      uniqueVisitors: allUniqueSet.size,
      totalViews: allViews,
    },
    behavior: {
      activeVisitorsNow: Array.from(activeVisitorMap.values()).sort((a, b) => b.lastTs - a.lastTs),
      funnel: {
        visits: periodUniqueSet.size,
        productViewVisitors: productViewVisitors.size,
        productViewEvents,
        addToCartVisitors: addToCartVisitors.size,
        addToCartEvents,
        openCartVisitors: openCartVisitors.size,
        openCartEvents,
        checkoutVisitors: checkoutVisitors.size,
        checkoutEvents,
        orderCount: periodOrderCount,
      },
      topAddedProducts,
      topViewedProducts,
      topCategories,
      topSearches,
      hourlyActivity,
      recentEvents,
    },
  };
}

function buildTelegramDailyReportText(
  db: StoreDatabase,
  analyticsDb: AnalyticsDatabase,
  targetDateIso: string,
  displayDate: string,
): string {
  const todayOrders = db.orders.filter((order) => {
    const dt = new Date(order.createdAt);
    if (Number.isNaN(dt.getTime())) return false;
    return getMoscowDateTimeParts(dt).dateIso === targetDateIso;
  });

  const doneOrders = todayOrders.filter((o) => o.status === 'Выполнен' || o.status === 'Завершён');
  const cancelledOrders = todayOrders.filter((o) => o.status === 'Отменён');
  const activeOrders = todayOrders.filter(
    (o) => o.status !== 'Выполнен' && o.status !== 'Завершён' && o.status !== 'Отменён',
  );

  const doneSum = doneOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const cancelledSum = cancelledOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const activeSum = activeOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const totalValidSum = doneSum + activeSum;
  const validOrdersCount = doneOrders.length + activeOrders.length;

  const dayVisits = analyticsDb.visitAnalytics?.[targetDateIso];
  const uniqueVisitors = Array.isArray(dayVisits?.visitorIds) ? dayVisits.visitorIds.length : 0;
  const totalViews = Number(dayVisits?.views) || 0;
  const conversionStr =
    uniqueVisitors > 0 ? `${((validOrdersCount / uniqueVisitors) * 100).toFixed(1)}%` : '0%';

  const p = dayVisits?.platforms;
  const platformParts: string[] = [];
  if (p) {
    if (p.web > 0) platformParts.push(`Сайт: ${p.web}`);
    if (p.pwa > 0) platformParts.push(`Приложение: ${p.pwa}`);
    if (p.telegram > 0) platformParts.push(`Telegram: ${p.telegram}`);
    if (p.max > 0) platformParts.push(`MAX: ${p.max}`);
  }

  return [
    `📊 <b>ПИКНИК · Итоги дня за ${escapeHtml(displayDate)} (20:00 МСК)</b>`,
    '',
    `📦 <b>Всего заказов:</b> ${todayOrders.length}`,
    `🏁 <b>Выполнено:</b> ${doneOrders.length} шт. на сумму <b>${escapeHtml(formatMoney(doneSum))}</b>`,
    `❌ <b>Отменено:</b> ${cancelledOrders.length} шт.${cancelledOrders.length > 0 ? ` (на сумму ${escapeHtml(formatMoney(cancelledSum))})` : ''}`,
    activeOrders.length > 0
      ? `🚚 <b>Ещё в работе:</b> ${activeOrders.length} шт. на сумму ${escapeHtml(formatMoney(activeSum))}`
      : null,
    '',
    `💰 <b>Общая сумма заказов (без отмен): ${escapeHtml(formatMoney(totalValidSum))}</b>`,
    '',
    `👥 <b>Посещаемость сайта за день:</b>`,
    `• Уникальных посетителей: <b>${uniqueVisitors}</b>`,
    `• Всего просмотров: <b>${totalViews}</b>`,
    `• Конверсия в заказ: <b>${escapeHtml(conversionStr)}</b>`,
    platformParts.length > 0 ? `• Источники: ${escapeHtml(platformParts.join(' · '))}` : null,
  ]
    .filter((v) => v !== null)
    .join('\n');
}

async function sendTelegramDailyReport(options?: {
  targetChatId?: string;
  markAsSent?: boolean;
}): Promise<{ ok: boolean; sentTo: number; dateIso: string }> {
  const tg = getTelegramConfig();
  const msk = getMoscowDateTimeParts();
  if (!tg) {
    return { ok: false, sentTo: 0, dateIso: msk.dateIso };
  }

  const db = loadStore();
  const analyticsDb = loadAnalytics();
  if (options?.markAsSent !== false) {
    db.lastDailyReportDate = msk.dateIso;
    saveStore(db);
  }

  const text = buildTelegramDailyReportText(db, analyticsDb, msk.dateIso, msk.displayDate);
  const recipients = options?.targetChatId ? [options.targetChatId] : tg.chatIds;
  let sentCount = 0;

  await Promise.all(
    recipients.map(async (chatId) => {
      try {
        const resp = await fetch(`https://api.telegram.org/bot${tg.token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            chat_id: chatId,
            text,
            parse_mode: 'HTML',
          }),
        });
        if (resp.ok) {
          sentCount++;
        } else {
          const errText = await resp.text();
          console.error(`Daily report failed for chat ${chatId}:`, errText);
        }
      } catch (err) {
        console.error(`Daily report error for chat ${chatId}:`, err);
      }
    }),
  );

  return { ok: sentCount > 0, sentTo: sentCount, dateIso: msk.dateIso };
}

let dailyReportSchedulerStarted = false;

function startDailyTelegramReportScheduler(): void {
  if (dailyReportSchedulerStarted) return;
  dailyReportSchedulerStarted = true;

  const checkAndSend = async () => {
    try {
      const msk = getMoscowDateTimeParts();
      const db = loadStore();
      const settings = normalizeSettings(db.settings);
      if (!settings.telegramDailyReportEnabled) return;
      if (msk.hour < settings.telegramDailyReportHour) return;
      if (db.lastDailyReportDate === msk.dateIso) return;

      await sendTelegramDailyReport({ markAsSent: true });
    } catch (err) {
      console.error('Daily Telegram report scheduler error:', err);
    }
  };

  void checkAndSend();
  setInterval(() => {
    void checkAndSend();
  }, 30000);
}

let maxReminderSchedulerStarted = false;

function startMaxOrderReminderScheduler(): void {
  if (maxReminderSchedulerStarted) return;
  maxReminderSchedulerStarted = true;

  const checkAndRemind = async () => {
    try {
      const db = loadStore();
      const settings = normalizeSettings(db.settings);
      const maxCfg = getMaxConfig(db);
      const vkCfg = getVkNotifyConfig(db);
      const tg = getTelegramConfig();
      const canSendMax = Boolean(
        settings.maxNotifyNewOrders && maxCfg && maxCfg.adminRecipientIds.length > 0,
      );
      const canSendVk = Boolean(
        settings.vkNotifyNewOrders && vkCfg && vkCfg.adminPeerIds.length > 0,
      );
      const canSendTg = Boolean(settings.telegramNotifyNewOrders && tg);

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const unacceptedDue: Array<{ order: OrderRecord; elapsedMin: number }> = [];
      const deliveryDue: Array<{ order: OrderRecord; minutesLeft: number }> = [];

      // 1. Unaccepted order reminder (MAX, VK & Telegram)
      if ((canSendMax || canSendVk || canSendTg) && settings.maxReminderMinutes > 0) {
        const thresholdMs = settings.maxReminderMinutes * 60 * 1000;
        const maxWindowMs = 180 * 60 * 1000; // Ignore historical orders older than 3h

        for (const order of db.orders) {
          if (order.status !== 'Новый' || order.maxReminderSentAt) continue;
          const createdMs = Date.parse(order.createdAt);
          if (Number.isNaN(createdMs)) continue;
          const ageMs = nowMs - createdMs;
          if (ageMs >= thresholdMs && ageMs <= maxWindowMs) {
            order.maxReminderSentAt = nowIso;
            unacceptedDue.push({
              order,
              elapsedMin: Math.max(settings.maxReminderMinutes, Math.round(ageMs / 60000)),
            });
          }
        }
      }

      // 2. 15-minute pre-delivery / pre-pickup reminder (MAX, VK & Telegram)
      if (settings.deliveryReminderEnabled && (canSendMax || canSendVk || canSendTg)) {
        const leadMs = 15 * 60 * 1000;
        const graceAfterStartMs = 10 * 60 * 1000;
        const minOrderAgeBeforeSlotMs = 17 * 60 * 1000;

        for (const order of db.orders) {
          if (
            order.deliveryReminderSentAt ||
            order.status === 'Выполнен' ||
            order.status === 'Завершён' ||
            order.status === 'Отменён'
          ) {
            continue;
          }

          const slotStartUtcMs = resolveOrderSlotStartUtcMs(order);
          if (!slotStartUtcMs) continue;

          const createdMs = Date.parse(order.createdAt);
          if (!Number.isNaN(createdMs) && createdMs > slotStartUtcMs - minOrderAgeBeforeSlotMs) {
            // Order was placed less than 17 mins before/after slot start — skip redundant immediate alert
            continue;
          }

          if (nowMs >= slotStartUtcMs - leadMs && nowMs <= slotStartUtcMs + graceAfterStartMs) {
            order.deliveryReminderSentAt = nowIso;
            deliveryDue.push({
              order,
              minutesLeft: Math.max(0, Math.round((slotStartUtcMs - nowMs) / 60000)),
            });
          }
        }
      }

      if (unacceptedDue.length === 0 && deliveryDue.length === 0) return;
      saveStore(db);

      for (const item of unacceptedDue) {
        const text = buildMaxOrderReminderText(item.order, item.elapsedMin);
        const sends: Promise<unknown>[] = [];
        if (canSendMax && maxCfg) {
          sends.push(
            ...maxCfg.adminRecipientIds.map((recipientId) => sendMaxMessage(recipientId, text)),
          );
        }
        if (canSendVk && vkCfg) {
          sends.push(
            ...vkCfg.adminPeerIds.map((peerId) =>
              sendVkCommunityMessageDetailed(peerId, text).then((r) => {
                if (!r.ok) {
                  recordVkNotifyDiagnostics({
                    at: new Date().toISOString(),
                    event: 'reminder',
                    orderNumber: item.order.orderNumber,
                    status: 'error',
                    summary: `Напоминание ${item.order.orderNumber} в ВК: ${r.friendlyError || 'ошибка'}`,
                    targets: vkCfg.adminPeerIds,
                    succeeded: [],
                    failed: [{ peerId: r.peerId, errorCode: r.errorCode, error: r.friendlyError || 'ошибка' }],
                  });
                }
                return r;
              }),
            ),
          );
        }
        if (canSendTg && tg) {
          sends.push(...tg.chatIds.map((chatId) => sendTelegramMessage(chatId, text)));
        }
        await Promise.allSettled(sends);
      }

      for (const item of deliveryDue) {
        const text = buildPreDeliveryReminderText(item.order, item.minutesLeft);
        const sends: Promise<unknown>[] = [];
        if (canSendMax && maxCfg) {
          sends.push(
            ...maxCfg.adminRecipientIds.map((recipientId) => sendMaxMessage(recipientId, text)),
          );
        }
        if (canSendVk && vkCfg) {
          sends.push(
            ...vkCfg.adminPeerIds.map((peerId) =>
              sendVkCommunityMessageDetailed(peerId, text).then((r) => {
                if (!r.ok) {
                  recordVkNotifyDiagnostics({
                    at: new Date().toISOString(),
                    event: 'reminder',
                    orderNumber: item.order.orderNumber,
                    status: 'error',
                    summary: `Напоминание о слоте ${item.order.orderNumber} в ВК: ${r.friendlyError || 'ошибка'}`,
                    targets: vkCfg.adminPeerIds,
                    succeeded: [],
                    failed: [{ peerId: r.peerId, errorCode: r.errorCode, error: r.friendlyError || 'ошибка' }],
                  });
                }
                return r;
              }),
            ),
          );
        }
        if (canSendTg && tg) {
          sends.push(
            ...tg.chatIds.map((chatId) => sendTelegramMessage(chatId, text)),
          );
        }
        await Promise.allSettled(sends);
      }
    } catch (err) {
      console.error('Order reminder scheduler error:', err);
    }
  };

  setInterval(() => {
    void checkAndRemind();
  }, 30000);
}

function sanitizePublicOrder(order: OrderRecord) {
  const {
    viewToken: _vt,
    telegramMessages: _tm,
    maxReminderSentAt: _mr,
    deliveryReminderSentAt: _dr,
    ...safe
  } = order;
  return safe;
}

function escapeXml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveFeedBaseUrl(req: Request): string {
  const xfHostRaw = req.get('x-forwarded-host') || req.get('host') || '';
  const host = xfHostRaw.split(',')[0].trim();
  if (host && /^[a-z0-9.-]+(?::\d+)?$/i.test(host)) {
    const isLocal = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?$/i.test(host);
    const xfProto = (req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    const proto =
      xfProto === 'http' || xfProto === 'https'
        ? isLocal
          ? xfProto
          : 'https'
        : isLocal
          ? 'http'
          : 'https';
    return `${proto}://${host}`;
  }
  return getPublicAppUrl() || 'https://edaknd.ru';
}

function resolveFeedAbsoluteUrl(rawUrl: string | undefined, baseUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`;
  return `${baseUrl}/${trimmed}`;
}

function formatYmlDateMsk(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}`;
}

function buildYmlFeedXml(
  db: StoreDatabase,
  baseUrl: string,
  options?: { inStockOnly?: boolean },
): string {
  const settings = normalizeSettings(db.settings);
  const inStockOnly = options?.inStockOnly === true;
  const cutoffHour = Math.max(
    1,
    Math.min(24, parseServerTimeHHMM(settings.orderCutoffTime, '18:00').hour || 18),
  );

  // Build valid positive integer category IDs per Yandex YML shops.dtd
  const sortedCategories = [...db.categories].sort((a, b) => a.order - b.order);
  const usedCatIds = new Set<string>();
  const catIdToNum = new Map<string, string>();
  const categoryXmlEntries: Array<{ numId: string; name: string }> = [];

  for (const cat of sortedCategories) {
    const clean = (cat.id || '').trim();
    if (/^\d{1,12}$/.test(clean) && Number(clean) > 0 && !usedCatIds.has(clean)) {
      usedCatIds.add(clean);
      catIdToNum.set(clean, clean);
      categoryXmlEntries.push({ numId: clean, name: cat.name || clean });
    }
  }
  let nextSyntheticCatId = 900001;
  const allocCatNumId = (rawCatId: string, fallbackName: string): string => {
    const clean = (rawCatId || '').trim();
    if (clean && catIdToNum.has(clean)) {
      return catIdToNum.get(clean)!;
    }
    while (usedCatIds.has(String(nextSyntheticCatId))) {
      nextSyntheticCatId++;
    }
    const assigned = String(nextSyntheticCatId++);
    usedCatIds.add(assigned);
    if (clean) catIdToNum.set(clean, assigned);
    categoryXmlEntries.push({ numId: assigned, name: fallbackName || 'Прочее' });
    return assigned;
  };
  for (const cat of sortedCategories) {
    if (!catIdToNum.has((cat.id || '').trim())) {
      allocCatNumId(cat.id, cat.name);
    }
  }

  const usedOfferIds = new Set<string>();
  const allocOfferId = (candidate: string): string => {
    const base =
      candidate
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 40) || 'item';
    let id = base;
    let suffix = 2;
    while (usedOfferIds.has(id)) {
      id = `${base.slice(0, 34)}_${suffix++}`;
    }
    usedOfferIds.add(id);
    return id;
  };

  let nextGroupSynth = 700001;
  const groupIdMap = new Map<string, string>();
  const allocGroupId = (productId: string): string => {
    if (groupIdMap.has(productId)) return groupIdMap.get(productId)!;
    const clean = (productId || '').trim();
    let gid = '';
    if (/^\d{1,9}$/.test(clean) && Number(clean) > 0) {
      gid = clean;
    } else {
      gid = String(nextGroupSynth++);
    }
    groupIdMap.set(productId, gid);
    return gid;
  };

  const offerLines: string[] = [];
  for (const product of db.products) {
    if (inStockOnly && product.inStock === false) continue;

    const validVariants = Array.isArray(product.variants)
      ? product.variants.filter(
          (v) => typeof v.price === 'number' && Number.isFinite(v.price) && v.price > 0 && v.label?.trim(),
        )
      : [];

    const offerEntries =
      validVariants.length > 0
        ? validVariants.map((v, idx) => ({
            offerId: allocOfferId(`${product.id}_v${idx + 1}`),
            groupId: allocGroupId(product.id),
            name: `${product.name} (${v.label.trim()})`,
            price: Math.round(v.price),
            variantLabel: v.label.trim(),
          }))
        : typeof product.price === 'number' && Number.isFinite(product.price) && product.price > 0
          ? [
              {
                offerId: allocOfferId(product.id),
                groupId: '',
                name: product.name,
                price: Math.round(product.price),
                variantLabel: '',
              },
            ]
          : [];

    if (offerEntries.length === 0) continue;

    const matchedByName =
      !catIdToNum.has((product.categoryId || '').trim()) && product.categoryName
        ? sortedCategories.find(
            (c) => c.name.trim().toLowerCase() === product.categoryName.trim().toLowerCase(),
          )
        : undefined;
    const catNumId = matchedByName
      ? allocCatNumId(matchedByName.id, matchedByName.name)
      : allocCatNumId(product.categoryId, product.categoryName || 'Каталог');

    const offerUrl = `${baseUrl}/?product=${encodeURIComponent(product.id)}`;
    const pictureUrl = resolveFeedAbsoluteUrl(product.image, baseUrl);
    const availableStr = product.inStock === false ? 'false' : 'true';
    const descText =
      product.description?.trim() ||
      `${product.name} — свежая продукция магазина «ПИКНИК» (г. Кандалакша).`;
    const unitStr = product.unit || 'кг';
    const minOrderVal =
      typeof product.minOrder === 'number' && product.minOrder > 0 ? product.minOrder : 1;
    const salesNotes = (
      unitStr === 'кг'
        ? `Цена за 1 кг, заказ от ${minOrderVal} кг`
        : 'Цена за 1 шт.'
    ).slice(0, 50);

    for (const entry of offerEntries) {
      const groupAttr = entry.groupId ? ` group_id="${escapeXml(entry.groupId)}"` : '';
      const lines = [
        `      <offer id="${escapeXml(entry.offerId)}" available="${availableStr}"${groupAttr}>`,
        `        <url>${escapeXml(offerUrl)}</url>`,
        `        <price>${entry.price}</price>`,
        `        <currencyId>RUB</currencyId>`,
        `        <categoryId>${escapeXml(catNumId)}</categoryId>`,
        ...(pictureUrl ? [`        <picture>${escapeXml(pictureUrl)}</picture>`] : []),
        `        <store>${settings.allowPickup ? 'true' : 'false'}</store>`,
        `        <pickup>${settings.allowPickup ? 'true' : 'false'}</pickup>`,
        `        <delivery>${settings.allowDelivery ? 'true' : 'false'}</delivery>`,
        `        <name>${escapeXml(entry.name)}</name>`,
        `        <vendor>ПИКНИК</vendor>`,
        `        <description>${escapeXml(descText)}</description>`,
        `        <sales_notes>${escapeXml(salesNotes)}</sales_notes>`,
        `        <param name="Единица измерения">${escapeXml(unitStr)}</param>`,
        ...(entry.variantLabel
          ? [`        <param name="Фасовка / вес">${escapeXml(entry.variantLabel)}</param>`]
          : []),
        ...(product.subcategory?.trim()
          ? [`        <param name="Раздел">${escapeXml(product.subcategory.trim())}</param>`]
          : []),
        `      </offer>`,
      ];
      offerLines.push(lines.join('\n'));
    }
  }

  const categoryLines = categoryXmlEntries.map(
    (c) => `      <category id="${escapeXml(c.numId)}">${escapeXml(c.name)}</category>`,
  );

  const deliveryOptBlock = settings.allowDelivery
    ? [
        `    <delivery-options>`,
        `      <option cost="${Math.max(0, Math.round(settings.deliveryFee))}" days="0-1" order-before="${cutoffHour}"/>`,
        `    </delivery-options>`,
      ].join('\n')
    : '';
  const pickupOptBlock = settings.allowPickup
    ? [
        `    <pickup-options>`,
        `      <option cost="0" days="0" order-before="${cutoffHour}"/>`,
        `    </pickup-options>`,
      ].join('\n')
    : '';

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE yml_catalog SYSTEM "shops.dtd">`,
    `<yml_catalog date="${escapeXml(formatYmlDateMsk())}">`,
    `  <shop>`,
    `    <name>ПИКНИК</name>`,
    `    <company>ИП Данилов Евгений Львович</company>`,
    `    <url>${escapeXml(baseUrl)}</url>`,
    `    <platform>Piknik51</platform>`,
    `    <currencies>`,
    `      <currency id="RUB" rate="1"/>`,
    `    </currencies>`,
    `    <categories>`,
    ...categoryLines,
    `    </categories>`,
    ...(deliveryOptBlock ? [deliveryOptBlock] : []),
    ...(pickupOptBlock ? [pickupOptBlock] : []),
    `    <offers>`,
    ...offerLines,
    `    </offers>`,
    `  </shop>`,
    `</yml_catalog>`,
    '',
  ].join('\n');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  // Serve uploaded files and static assets (including PWA manifest, icons, and sw.js)
  app.use('/uploads', express.static(UPLOADS_DIR));
  app.use('/assets', express.static(path.resolve(__dirname, 'public', 'assets')));
  app.use(express.static(path.resolve(__dirname, 'public'), { index: false }));

  // Public Yandex YML product feed (Yandex Business / Maps / Webmaster / Direct)
  const handleYmlFeedRequest = (req: Request, res: Response) => {
    const db = loadStore();
    const baseUrl = resolveFeedBaseUrl(req);
    const inStockOnly =
      req.query.inStockOnly === '1' ||
      req.query.inStockOnly === 'true' ||
      req.query.availableOnly === '1' ||
      req.query.availableOnly === 'true';
    const xml = buildYmlFeedXml(db, baseUrl, { inStockOnly });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.send(xml);
  };
  app.get(['/yml.xml', '/feed.yml', '/api/yml-feed'], handleYmlFeedRequest);

  // Store catalog read
  app.get('/api/store', (_req, res) => {
    const db = loadStore();
    const sortedCategories = [...db.categories].sort((a, b) => a.order - b.order);
    const settings = normalizeSettings(db.settings);
    const sortedHeroSlides = [...(db.heroSlides || buildDefaultHeroSlides(sortedCategories, settings))].sort(
      (a, b) => a.order - b.order,
    );
    res.json({
      categories: sortedCategories,
      products: db.products,
      heroSlides: sortedHeroSlides,
      settings,
      contest: sanitizePublicContest(db.contest),
    });
  });

  // Store settings update (Admin only)
  app.put('/api/settings', requireAdmin, (req, res) => {
    const db = loadStore();
    const body = (req.body || {}) as Partial<StoreSettingsRecord>;
    const current = normalizeSettings(db.settings);
    const merged: Partial<StoreSettingsRecord> = {
      ...current,
      ...(typeof body.ordersPaused === 'boolean' ? { ordersPaused: body.ordersPaused } : {}),
      ...(typeof body.ordersPausedReason === 'string' ? { ordersPausedReason: body.ordersPausedReason } : {}),
      ...(typeof body.workStartTime === 'string' ? { workStartTime: body.workStartTime } : {}),
      ...(typeof body.workEndTime === 'string' ? { workEndTime: body.workEndTime } : {}),
      ...(typeof body.orderCutoffTime === 'string' ? { orderCutoffTime: body.orderCutoffTime } : {}),
      ...(typeof body.workHoursLabel === 'string' ? { workHoursLabel: body.workHoursLabel } : {}),
      ...(typeof body.deliveryHoursLabel === 'string' ? { deliveryHoursLabel: body.deliveryHoursLabel } : {}),
      ...(typeof body.sundayDeliveryEnabled === 'boolean'
        ? { sundayDeliveryEnabled: body.sundayDeliveryEnabled }
        : {}),
      ...(Array.isArray(body.deliverySlots) ? { deliverySlots: body.deliverySlots } : {}),

      ...(typeof body.minDeliveryOrder === 'number' ? { minDeliveryOrder: body.minDeliveryOrder } : {}),
      ...(typeof body.deliveryFee === 'number' ? { deliveryFee: body.deliveryFee } : {}),
      ...(typeof body.freeDeliveryFrom === 'number' ? { freeDeliveryFrom: body.freeDeliveryFrom } : {}),
      ...(typeof body.pickupDiscountPercent === 'number'
        ? { pickupDiscountPercent: body.pickupDiscountPercent }
        : {}),
      ...(typeof body.deliveryNote === 'string' ? { deliveryNote: body.deliveryNote } : {}),

      ...(typeof body.allowDelivery === 'boolean' ? { allowDelivery: body.allowDelivery } : {}),
      ...(typeof body.allowPickup === 'boolean' ? { allowPickup: body.allowPickup } : {}),
      ...(typeof body.allowCardPayment === 'boolean' ? { allowCardPayment: body.allowCardPayment } : {}),
      ...(typeof body.allowCashPayment === 'boolean' ? { allowCashPayment: body.allowCashPayment } : {}),
      ...(typeof body.pickupNote === 'string' ? { pickupNote: body.pickupNote } : {}),

      ...(typeof body.phone === 'string' ? { phone: body.phone } : {}),
      ...(typeof body.vkUrl === 'string' ? { vkUrl: body.vkUrl } : {}),
      ...(typeof body.partnerUrl === 'string' ? { partnerUrl: body.partnerUrl } : {}),
      ...(typeof body.partnerLinkLabel === 'string' ? { partnerLinkLabel: body.partnerLinkLabel } : {}),
      ...(typeof body.promoNote === 'string' ? { promoNote: body.promoNote } : {}),

      ...(typeof body.telegramNotifyNewOrders === 'boolean'
        ? { telegramNotifyNewOrders: body.telegramNotifyNewOrders }
        : {}),
      ...(typeof body.telegramNotifyStatusChanges === 'boolean'
        ? { telegramNotifyStatusChanges: body.telegramNotifyStatusChanges }
        : {}),
      ...(typeof body.telegramDailyReportEnabled === 'boolean'
        ? { telegramDailyReportEnabled: body.telegramDailyReportEnabled }
        : {}),
      ...(typeof body.telegramDailyReportHour === 'number'
        ? { telegramDailyReportHour: body.telegramDailyReportHour }
        : {}),
      ...(typeof body.maxNotifyNewOrders === 'boolean'
        ? { maxNotifyNewOrders: body.maxNotifyNewOrders }
        : {}),
      ...(typeof body.maxNotifyStatusChanges === 'boolean'
        ? { maxNotifyStatusChanges: body.maxNotifyStatusChanges }
        : {}),
      ...(typeof body.maxReminderMinutes === 'number'
        ? { maxReminderMinutes: body.maxReminderMinutes }
        : {}),
      ...(typeof body.deliveryReminderEnabled === 'boolean'
        ? { deliveryReminderEnabled: body.deliveryReminderEnabled }
        : {}),
      ...(typeof body.vkNotifyNewOrders === 'boolean'
        ? { vkNotifyNewOrders: body.vkNotifyNewOrders }
        : {}),

      ...(typeof body.announcementEnabled === 'boolean'
        ? { announcementEnabled: body.announcementEnabled }
        : {}),
      ...(typeof body.announcementText === 'string' ? { announcementText: body.announcementText } : {}),
      ...(typeof body.announcementLinkText === 'string'
        ? { announcementLinkText: body.announcementLinkText }
        : {}),
      ...(typeof body.announcementLinkUrl === 'string'
        ? { announcementLinkUrl: body.announcementLinkUrl }
        : {}),
    };
    const updated = normalizeSettings(merged);
    db.settings = updated;
    saveStore(db);
    res.json(updated);
  });

  app.get('/api/admin/max-notifications', requireAdmin, (_req, res) => {
    const db = loadStore();
    const tokenInfo = getMaxBotTokenInfo();
    res.json({
      maxChatIds: typeof db.maxAdminChatIds === 'string' ? db.maxAdminChatIds : '',
      tokenInfo: {
        hasToken: tokenInfo.hasToken,
        maskedToken: tokenInfo.maskedToken,
        source: tokenInfo.source,
      },
    });
  });

  app.put('/api/admin/max-notifications', requireAdmin, (req, res) => {
    const db = loadStore();
    const body = (req.body || {}) as {
      maxChatIds?: unknown;
      maxBotToken?: unknown;
      clearToken?: unknown;
    };

    if (typeof body.maxChatIds === 'string') {
      const sanitized = parseChatIdList(body.maxChatIds)
        .slice(0, 20)
        .join(', ');
      db.maxAdminChatIds = sanitized;
      saveStore(db);
    }

    if (body.clearToken === true) {
      const auth = loadAuthConfig();
      delete auth.maxBotToken;
      saveAuthConfig(auth);
    } else if (typeof body.maxBotToken === 'string' && body.maxBotToken.trim()) {
      const cleanToken = body.maxBotToken.trim().slice(0, 512);
      const auth = loadAuthConfig();
      auth.maxBotToken = cleanToken;
      saveAuthConfig(auth);
    }

    const tokenInfo = getMaxBotTokenInfo();
    res.json({
      maxChatIds: typeof db.maxAdminChatIds === 'string' ? db.maxAdminChatIds : '',
      tokenInfo: {
        hasToken: tokenInfo.hasToken,
        maskedToken: tokenInfo.maskedToken,
        source: tokenInfo.source,
      },
    });
  });

  app.get('/api/admin/max-chats', requireAdmin, async (_req, res) => {
    const token = getMaxBotTokenInfo().token;
    if (!token) {
      res.json({
        configured: false,
        recipients: [],
        error: 'Сначала вставьте токен бота MAX и нажмите «Сохранить» (или «Сохранить уведомления»)',
      });
      return;
    }

    const recipientsMap = new Map<string, { id: string; label: string; kind: 'chat' | 'user' }>();
    const hosts = ['https://platform-api2.max.ru', 'https://platform-api.max.ru'];
    let fetched = false;
    let authRejected = false;

    for (const host of hosts) {
      try {
        const resp = await fetch(`${host}/updates?limit=50&timeout=0`, {
          headers: { Authorization: token },
          signal: AbortSignal.timeout(8000),
        });
        if (resp.status === 401 || resp.status === 403) {
          authRejected = true;
          continue;
        }
        if (!resp.ok) continue;
        fetched = true;
        const json = (await resp.json()) as {
          updates?: Array<{
            update_type?: string;
            chat_id?: number | string;
            chat?: { chat_id?: number | string; title?: string; type?: string };
            user?: {
              user_id?: number | string;
              first_name?: string;
              last_name?: string;
              name?: string;
              username?: string;
            };
            message?: {
              sender?: {
                user_id?: number | string;
                first_name?: string;
                last_name?: string;
                name?: string;
                username?: string;
              };
              recipient?: { chat_id?: number | string; chat_type?: string };
            };
          }>;
        };

        for (const upd of json.updates || []) {
          const chatId = upd.chat_id ?? upd.chat?.chat_id ?? upd.message?.recipient?.chat_id;
          const chatTitle = upd.chat?.title;
          const chatType = upd.chat?.type || upd.message?.recipient?.chat_type;
          const userObj = upd.user || upd.message?.sender;
          const userId = userObj?.user_id;
          const fullName =
            userObj?.name ||
            [userObj?.first_name, userObj?.last_name].filter(Boolean).join(' ').trim();
          const userLabel = [fullName, userObj?.username ? `@${userObj.username}` : '']
            .filter(Boolean)
            .join(' ');

          const isGroupOrChannel =
            chatType === 'chat' ||
            chatType === 'channel' ||
            upd.update_type === 'bot_added' ||
            Boolean(chatTitle);

          if (chatId !== undefined && chatId !== null && (isGroupOrChannel || userId === undefined)) {
            const idStr = `chat:${String(chatId)}`;
            if (!recipientsMap.has(idStr)) {
              recipientsMap.set(idStr, {
                id: idStr,
                label: chatTitle ? `${chatTitle} (чат)` : `Чат ${String(chatId)}`,
                kind: 'chat',
              });
            }
          }
          if (userId !== undefined && userId !== null) {
            const idStr = String(userId);
            if (!recipientsMap.has(idStr)) {
              recipientsMap.set(idStr, {
                id: idStr,
                label: userLabel || `Пользователь ${idStr}`,
                kind: 'user',
              });
            }
          }
        }
        break;
      } catch {
        // Try fallback host
      }
    }

    res.json({
      configured: true,
      recipients: Array.from(recipientsMap.values()),
      ...(!fetched
        ? {
            error: authRejected
              ? 'Токен бота MAX отклонён — проверьте правильность токена'
              : 'Не удалось связаться с API MAX',
          }
        : {}),
    });
  });

  app.post('/api/admin/max-test', requireAdmin, async (req, res) => {
    const db = loadStore();
    const token = getMaxBotTokenInfo().token;
    if (!token) {
      res.status(400).json({ ok: false, error: 'Сначала вставьте токен бота MAX и сохраните настройки' });
      return;
    }

    const body = (req.body || {}) as { maxChatIds?: unknown };
    const draftIds = parseChatIdList(typeof body.maxChatIds === 'string' ? body.maxChatIds : '');
    const envIds = parseChatIdList(process.env.MAX_CHAT_ID);
    const savedIds = parseChatIdList(db.maxAdminChatIds);
    const targets = Array.from(new Set([...draftIds, ...envIds, ...savedIds]));

    if (targets.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Укажите хотя бы один ID получателя (нажмите «Найти ID из сообщений боту»)',
      });
      return;
    }

    const text = '✅ <b>Тестовое уведомление от магазина «ПИКНИК»</b>\nСвязь с ботом MAX настроена — заказы, отмены и напоминания будут приходить сюда.';
    const results = await Promise.all(targets.map((id) => sendMaxMessage(id, text)));
    const sentTo = results.filter(Boolean).length;

    if (sentTo === 0) {
      res.status(502).json({
        ok: false,
        sentTo: 0,
        error: 'Не удалось отправить сообщение в MAX. Проверьте токен, ID получателя и что вы уже написали боту.',
      });
      return;
    }

    res.json({ ok: true, sentTo });
  });

  // --- VK Community Notifications + Interactive DM Buttons ---
  const buildVkNotificationsPayload = (db: StoreDatabase) => {
    const tokenInfo = getVkCommunityTokenInfo();
    const envChatIds = parseVkPeerIdList(process.env.VK_ADMIN_CHAT_ID);
    const savedChatIds = parseVkPeerIdList(db.vkAdminChatIds);
    const effectivePeerIds = Array.from(new Set([...envChatIds, ...savedChatIds]));
    return {
      vkChatIds: typeof db.vkAdminChatIds === 'string' ? db.vkAdminChatIds : '',
      envChatIds,
      effectivePeerIds,
      vkNotifyNewOrders: normalizeSettings(db.settings).vkNotifyNewOrders,
      diagnostics: db.vkNotifyDiagnostics || null,
      longPollStatus: vkBotsLongPollRunner.getStatus(),
      tokenInfo: {
        hasToken: tokenInfo.hasToken,
        maskedToken: tokenInfo.maskedToken,
        source: tokenInfo.source,
      },
    };
  };

  app.get('/api/admin/vk-notifications', requireAdmin, (_req, res) => {
    const db = loadStore();
    res.json(buildVkNotificationsPayload(db));
  });

  app.put('/api/admin/vk-notifications', requireAdmin, (req, res) => {
    const db = loadStore();
    const body = (req.body || {}) as {
      vkChatIds?: unknown;
      vkCommunityToken?: unknown;
      clearToken?: unknown;
      vkNotifyNewOrders?: unknown;
    };

    if (typeof body.vkChatIds === 'string') {
      const invalidEntries = findInvalidVkPeerIdEntries(body.vkChatIds);
      if (invalidEntries.length > 0) {
        res.status(400).json({
          error: invalidEntries.map((entry) => formatInvalidVkPeerError(entry)).join(' '),
        });
        return;
      }
      const sanitized = parseVkPeerIdList(body.vkChatIds).slice(0, 20).join(', ');
      db.vkAdminChatIds = sanitized;
      saveStore(db);
    }

    if (typeof body.vkNotifyNewOrders === 'boolean') {
      db.settings = normalizeSettings({
        ...normalizeSettings(db.settings),
        vkNotifyNewOrders: body.vkNotifyNewOrders,
      });
      saveStore(db);
    }

    let tokenChanged = false;
    if (body.clearToken === true) {
      const auth = loadAuthConfig();
      delete auth.vkCommunityToken;
      saveAuthConfig(auth);
      tokenChanged = true;
    } else if (typeof body.vkCommunityToken === 'string' && body.vkCommunityToken.trim()) {
      const cleanToken = normalizeVkTokenRaw(body.vkCommunityToken).slice(0, 512);
      if (cleanToken) {
        const auth = loadAuthConfig();
        auth.vkCommunityToken = cleanToken;
        saveAuthConfig(auth);
        tokenChanged = true;
      }
    }

    if (tokenChanged) {
      vkBotsLongPollRunner.notifyConfigChanged();
    }

    res.json(buildVkNotificationsPayload(loadStore()));
  });

  app.get('/api/admin/vk-chats', requireAdmin, async (_req, res) => {
    const token = getVkCommunityTokenInfo().token;
    if (!token) {
      res.json({
        configured: false,
        recipients: [],
        error: 'Сначала вставьте ключ доступа сообщества ВК выше и сохраните настройки',
      });
      return;
    }

    try {
      const params = new URLSearchParams();
      params.set('count', '40');
      params.set('extended', '1');
      params.set('access_token', token);
      params.set('v', '5.199');

      const resp = await fetch('https://api.vk.com/method/messages.getConversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(8000),
      });
      const json = (await resp.json()) as {
        response?: {
          items?: Array<{
            conversation?: {
              peer?: { id?: number; type?: string };
              can_write?: { allowed?: boolean; reason?: number };
              chat_settings?: { title?: string; state?: string };
            };
          }>;
          profiles?: Array<{
            id?: number;
            first_name?: string;
            last_name?: string;
            screen_name?: string;
          }>;
        };
        error?: { error_code?: number; error_msg?: string };
      };

      if (json.error) {
        const code = json.error.error_code;
        const msg =
          code === 5
            ? 'Ключ сообщества ВК недействителен — проверьте правильность ключа.'
            : code === 15 || code === 27
              ? 'У ключа нет прав на сообщения сообщества или в группе ВК выключены сообщения.'
              : `Ошибка VK API (${code}): ${json.error.error_msg || 'неизвестная ошибка'}`;
        res.json({ configured: true, recipients: [], error: msg });
        return;
      }

      const profilesMap = new Map<number, string>();
      for (const p of json.response?.profiles || []) {
        if (typeof p.id !== 'number') continue;
        const full = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
        const label = [full, p.screen_name ? `@${p.screen_name}` : ''].filter(Boolean).join(' ');
        if (label) profilesMap.set(p.id, label);
      }

      const recipients: Array<{
        id: string;
        label: string;
        kind: 'user' | 'chat';
        canWrite?: boolean;
      }> = [];
      const seen = new Set<string>();
      for (const item of json.response?.items || []) {
        const peer = item.conversation?.peer;
        if (!peer || typeof peer.id !== 'number') continue;
        const idStr = String(peer.id);
        if (seen.has(idStr)) continue;
        const kind: 'user' | 'chat' = peer.type === 'chat' || peer.id >= 2000000000 ? 'chat' : 'user';
        const chatState = item.conversation?.chat_settings?.state;
        if (kind === 'chat' && (chatState === 'left' || chatState === 'kicked')) {
          continue;
        }
        seen.add(idStr);
        const title = item.conversation?.chat_settings?.title;
        const canWrite = item.conversation?.can_write?.allowed !== false;
        const label =
          kind === 'chat'
            ? `${title || `Беседа ${idStr}`} (беседа${canWrite ? '' : ', нет прав писать'})`
            : profilesMap.get(peer.id) || `Пользователь ${idStr}`;
        recipients.push({ id: idStr, label, kind, canWrite });
      }

      // VK's messages.getConversations often omits group chats (20000000xx) for communities,
      // so also probe the sequential community chat peer IDs 2000000001..2000000025 cleanly.
      const probeChatPeer = async (peerId: number): Promise<void> => {
        const idStr = String(peerId);
        if (seen.has(idStr)) return;
        try {
          const p = new URLSearchParams();
          p.set('peer_ids', idStr);
          p.set('access_token', token);
          p.set('v', '5.199');
          const r = await fetch('https://api.vk.com/method/messages.getConversationsById', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: p.toString(),
            signal: AbortSignal.timeout(4000),
          });
          if (!r.ok) return;
          const d = (await r.json().catch(() => ({}))) as {
            response?: {
              items?: Array<{
                peer?: { id?: number; type?: string };
                can_write?: { allowed?: boolean; reason?: number };
                chat_settings?: { title?: string; state?: string };
              }>;
            };
          };
          const conv = d.response?.items?.[0];
          if (conv?.peer?.id) {
            const chatState = conv.chat_settings?.state;
            if (chatState === 'left' || chatState === 'kicked') return;
            const cid = String(conv.peer.id);
            if (!seen.has(cid)) {
              seen.add(cid);
              const title = conv.chat_settings?.title;
              const canWrite = conv.can_write?.allowed !== false;
              recipients.push({
                id: cid,
                label: `${title || `Беседа ${cid}`} (беседа${canWrite ? '' : ', нужен админ в беседе'})`,
                kind: 'chat',
                canWrite,
              });
            }
          }
        } catch {
          // Ignore unreachable/non-existent chat peer
        }
      };

      const batchSizes = [
        [2000000001, 2000000002, 2000000003, 2000000004, 2000000005],
        [2000000006, 2000000007, 2000000008, 2000000009, 2000000010],
        [2000000011, 2000000012, 2000000013, 2000000014, 2000000015],
        [2000000016, 2000000017, 2000000018, 2000000019, 2000000020],
        [2000000021, 2000000022, 2000000023, 2000000024, 2000000025],
      ];
      for (const batch of batchSizes) {
        const beforeCount = recipients.length;
        await Promise.all(batch.map((pid) => probeChatPeer(pid)));
        if (recipients.length === beforeCount && batch[0] > 2000000010) {
          break;
        }
        await new Promise((r) => setTimeout(r, 120));
      }

      const hasChat = recipients.some((r) => r.kind === 'chat');
      const hasReadOnlyChat = recipients.some((r) => r.kind === 'chat' && r.canWrite === false);
      const hint = hasReadOnlyChat
        ? 'У найденной беседы нет прав на отправку: назначьте вашу группу ВК «Администратором беседы» в настройках чата.'
        : !hasChat
          ? 'Если рабочая беседа не появилась в списке: откройте её в ВК, назначьте группу «Администратором беседы» и напишите в чат сообщение с @упоминанием группы (например, @piknik_knd привет), затем нажмите кнопку поиска ещё раз.'
          : undefined;

      res.json({ configured: true, recipients, ...(hint ? { hint } : {}) });
    } catch {
      res.json({ configured: true, recipients: [], error: 'Не удалось связаться с API ВКонтакте' });
    }
  });

  app.post('/api/admin/vk-test', requireAdmin, async (req, res) => {
    const db = loadStore();
    const token = getVkCommunityTokenInfo().token;
    if (!token) {
      res.status(400).json({ ok: false, error: 'Сначала вставьте ключ доступа сообщества ВК и сохраните' });
      return;
    }

    const body = (req.body || {}) as { vkChatIds?: unknown; mode?: unknown };
    const rawDraft = typeof body.vkChatIds === 'string' ? body.vkChatIds.trim() : '';
    const invalidDraftEntries = findInvalidVkPeerIdEntries(rawDraft);
    const draftIds = parseVkPeerIdList(rawDraft);
    const envIds = parseVkPeerIdList(process.env.VK_ADMIN_CHAT_ID);
    const savedIds = rawDraft ? [] : parseVkPeerIdList(db.vkAdminChatIds);
    const targets = Array.from(new Set([...draftIds, ...envIds, ...savedIds]));

    if (targets.length === 0 && invalidDraftEntries.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Укажите хотя бы один ID получателя (нажмите «Найти ID из сообщений группе»)',
      });
      return;
    }

    const isOrderMode = body.mode === 'order';
    const text = isOrderMode
      ? buildTelegramOrderText({
          id: 'test_order',
          orderNumber: 'ТЕСТ-001',
          createdAt: new Date().toISOString(),
          customerName: 'Тестовый клиент',
          phone: '+7 900 000-00-00',
          deliveryType: 'delivery',
          city: 'Кандалакша',
          address: 'ул. Советская, д. 5',
          deliveryDate: 'Сегодня',
          deliverySlot: '10:30 – 12:30',
          paymentMethod: 'card',
          comment: 'Тест уведомления о новом заказе ВКонтакте',
          consentAccepted: true,
          items: [
            {
              productId: 'test',
              name: 'Шашлык из свиной шеи (тест)',
              price: 890,
              unit: 'кг',
              quantity: 1,
              image: '',
            },
          ],
          subtotal: 890,
          deliveryFee: 0,
          total: 890,
          status: 'Новый',
        })
      : '✅ Тестовое уведомление от магазина «ПИКНИК»\nСвязь с сообществом ВКонтакте настроена — заказы, отмены и напоминания будут приходить сюда.';

    const results = await Promise.all(
      targets.map((id) => sendVkCommunityMessageDetailed(id, text)),
    );
    const succeeded = results.filter((r) => r.ok).map((r) => r.peerId);
    const failed = [
      ...invalidDraftEntries.map((entry) => ({
        peerId: entry,
        errorCode: undefined as number | undefined,
        error: formatInvalidVkPeerError(entry),
      })),
      ...results
        .filter((r) => !r.ok)
        .map((r) => ({
          peerId: r.peerId,
          errorCode: r.errorCode,
          error: r.friendlyError || `Не удалось отправить на ${r.peerId}`,
        })),
    ];

    const totalTargets = targets.length + invalidDraftEntries.length;
    const settings = normalizeSettings(db.settings);
    const vkNotifyNewOrders = settings.vkNotifyNewOrders;
    const notifyDisabledWarning = !vkNotifyNewOrders
      ? ' Внимание: галочка «Уведомлять в ВКонтакте о заказах» сейчас ВЫКЛЮЧЕНА на сервере — включите её и нажмите «Сохранить уведомления», иначе реальные заказы приходить не будут!'
      : '';

    const diagStatus: VkNotifyDiagnosticsRecord['status'] =
      succeeded.length === totalTargets && totalTargets > 0
        ? 'sent'
        : succeeded.length > 0
          ? 'partial'
          : 'error';
    const diagSummary =
      succeeded.length === 0
        ? `Тест ВК не доставлен: ${failed.map((f) => f.error).join(' ')}`
        : failed.length > 0
          ? `Тест ВК доставлен частично (${succeeded.length} из ${totalTargets}): ${failed.map((f) => f.error).join(' ')}`
          : `Тестовое сообщение доставлено (${succeeded.join(', ')}).${notifyDisabledWarning}`;
    const diagnostics: VkNotifyDiagnosticsRecord = {
      at: new Date().toISOString(),
      event: 'test',
      ...(isOrderMode ? { orderNumber: 'ТЕСТ-001' } : {}),
      status: diagStatus,
      summary: diagSummary,
      targets,
      succeeded,
      failed,
    };
    recordVkNotifyDiagnostics(diagnostics);

    if (succeeded.length === 0) {
      res.status(failed.some((f) => f.errorCode) ? 502 : 400).json({
        ok: false,
        sentTo: 0,
        total: totalTargets,
        succeeded: [],
        failed,
        vkNotifyNewOrders,
        diagnostics,
        error:
          failed.map((f) => f.error).join(' ') ||
          'Не удалось отправить сообщение в ВК. Проверьте права ключа (сообщения сообщества) и что вы уже написали в свою группу.',
      });
      return;
    }

    res.json({
      ok: failed.length === 0,
      sentTo: succeeded.length,
      total: totalTargets,
      succeeded,
      failed,
      vkNotifyNewOrders,
      diagnostics,
      ...(notifyDisabledWarning ? { warning: notifyDisabledWarning.trim() } : {}),
      ...(failed.length > 0
        ? {
            error: `Отправлено в ${succeeded.length} из ${totalTargets}. Не дошло: ${failed.map((f) => f.error).join(' ')}`,
          }
        : {}),
    });
  });

  // --- Broadcasts (Telegram + MAX with optional image attachment) ---
  function isPublicHttpsUrl(raw: string): boolean {
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host.endsWith('.local') ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        host.startsWith('169.254.') ||
        host === '::1'
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function resolveLocalBroadcastImage(imageUrl: string): {
    buffer: Buffer;
    mimeType: string;
    filename: string;
  } | null {
    const clean = imageUrl.trim();
    if (!clean.startsWith('/uploads/')) return null;
    const base = path.basename(clean);
    if (!base || base !== clean.slice('/uploads/'.length)) return null;
    const filePath = path.join(UPLOADS_DIR, base);
    if (!filePath.startsWith(UPLOADS_DIR) || !fs.existsSync(filePath)) return null;
    const buffer = fs.readFileSync(filePath);
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) return null;
    const ext = path.extname(base).toLowerCase();
    const mimeType =
      ext === '.png'
        ? 'image/png'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
            ? 'image/gif'
            : 'image/jpeg';
    return { buffer, mimeType, filename: base };
  }

  async function resolveBroadcastImageSource(imageUrl: string): Promise<{
    localFile: { buffer: Buffer; mimeType: string; filename: string } | null;
    externalUrl: string | null;
  }> {
    const clean = imageUrl.trim();
    if (!clean) return { localFile: null, externalUrl: null };
    const localFile = resolveLocalBroadcastImage(clean);
    if (localFile) return { localFile, externalUrl: null };
    if (isPublicHttpsUrl(clean)) {
      return { localFile: null, externalUrl: clean };
    }
    throw new Error('Некорректный URL изображения (загрузите файл или укажите публичную https:// ссылку)');
  }

  async function syncMaxBotUsersFromUpdates(): Promise<void> {
    const token = getMaxBotTokenInfo().token;
    if (!token) return;
    const hosts = ['https://platform-api2.max.ru', 'https://platform-api.max.ru'];
    for (const host of hosts) {
      try {
        const resp = await fetch(`${host}/updates?limit=100&timeout=0`, {
          headers: { Authorization: token },
          signal: AbortSignal.timeout(7000),
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as {
          updates?: Array<{
            user?: { user_id?: number | string };
            message?: { sender?: { user_id?: number | string } };
          }>;
        };
        const discovered = new Set<string>();
        for (const upd of json.updates || []) {
          const uid = upd.user?.user_id ?? upd.message?.sender?.user_id;
          if (uid !== undefined && uid !== null && /^-?\d+$/.test(String(uid))) {
            discovered.add(String(uid));
          }
        }
        if (discovered.size > 0) {
          const db = loadStore();
          const current = new Set(Array.isArray(db.maxBotUsers) ? db.maxBotUsers : []);
          let changed = false;
          for (const id of discovered) {
            if (!current.has(id)) {
              current.add(id);
              changed = true;
            }
          }
          if (changed) {
            db.maxBotUsers = Array.from(current).slice(-5000);
            saveStore(db);
          }
        }
        break;
      } catch {
        // Ignore transient errors
      }
    }
  }

  function collectBroadcastAudience(db: StoreDatabase) {
    const tgCfg = getTelegramConfig();
    const maxCfg = getMaxConfig(db);
    const customersDb = loadCustomersDb();

    const adminTgSet = new Set(tgCfg?.chatIds || []);
    const adminMaxRaw = maxCfg?.adminRecipientIds || [];
    const adminMaxNormalized = new Set<string>();
    for (const rawId of adminMaxRaw) {
      adminMaxNormalized.add(rawId);
      adminMaxNormalized.add(rawId.replace(/^(?:user|chat):/, ''));
    }

    const tgCustomers = new Set<string>();
    const addTg = (raw?: string | null) => {
      const id = typeof raw === 'string' ? raw.trim() : '';
      if (!id || !/^-?\d+$/.test(id)) return;
      if (adminTgSet.has(id)) return;
      tgCustomers.add(id);
    };

    for (const id of Object.values(db.phoneToTelegramChat || {})) addTg(id);
    for (const id of db.telegramBotUsers || []) addTg(id);
    for (const ord of db.orders || []) addTg(ord.customerTelegramChatId);
    for (const key of Object.keys(customersDb.profiles || {})) {
      if (key.startsWith('telegram:')) addTg(key.slice('telegram:'.length));
    }

    const maxCustomers = new Set<string>();
    const addMax = (raw?: string | null) => {
      const id = typeof raw === 'string' ? raw.trim() : '';
      if (!id || !/^(?:(?:chat|user):)?-?\d+$/.test(id)) return;
      if (id.startsWith('chat:')) return;
      const stripped = id.replace(/^(?:user|chat):/, '');
      if (adminMaxNormalized.has(id) || adminMaxNormalized.has(stripped)) return;
      maxCustomers.add(stripped);
    };

    for (const id of Object.values(db.phoneToMaxChat || {})) addMax(id);
    for (const id of db.maxBotUsers || []) addMax(id);
    for (const ord of db.orders || []) addMax(ord.customerMaxChatId);
    for (const key of Object.keys(customersDb.profiles || {})) {
      if (key.startsWith('max:')) addMax(key.slice('max:'.length));
    }

    return {
      telegramCustomers: Array.from(tgCustomers),
      maxCustomers: Array.from(maxCustomers),
      adminTelegramIds: tgCfg?.chatIds || [],
      adminMaxIds: maxCfg?.adminRecipientIds || [],
      telegramConfigured: Boolean(tgCfg),
      maxConfigured: Boolean(getMaxBotTokenInfo().token),
    };
  }

  async function uploadImageToMax(
    maxToken: string,
    file: { buffer: Buffer; mimeType: string; filename: string },
  ): Promise<Record<string, unknown> | null> {
    const hosts = ['https://platform-api2.max.ru', 'https://platform-api.max.ru'];
    for (const host of hosts) {
      try {
        const initRes = await fetch(`${host}/uploads?type=image`, {
          method: 'POST',
          headers: { Authorization: maxToken },
          signal: AbortSignal.timeout(10000),
        });
        if (!initRes.ok) continue;
        const initData = (await initRes.json()) as { url?: string; token?: string };
        if (!initData.url) continue;

        const form = new FormData();
        const blob = new Blob([new Uint8Array(file.buffer)], { type: file.mimeType });
        form.append('data', blob, file.filename);

        const uploadRes = await fetch(initData.url, {
          method: 'POST',
          headers: { Authorization: maxToken },
          body: form,
          signal: AbortSignal.timeout(15000),
        });
        if (!uploadRes.ok) continue;
        const uploadJson = (await uploadRes.json().catch(() => ({}))) as Record<string, unknown>;
        if (uploadJson && (uploadJson.photos || uploadJson.token)) {
          return uploadJson;
        }
        if (initData.token) {
          return { token: initData.token };
        }
      } catch (err) {
        console.error('MAX image upload failed:', err);
      }
    }
    return null;
  }

  async function fetchExternalImageAsFile(url: string): Promise<{
    buffer: Buffer;
    mimeType: string;
    filename: string;
  } | null> {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!resp.ok) return null;
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) return null;
      const arr = await resp.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > 8 * 1024 * 1024) return null;
      const mimeType = contentType.split(';')[0].trim();
      const ext =
        mimeType === 'image/png'
          ? 'png'
          : mimeType === 'image/webp'
            ? 'webp'
            : mimeType === 'image/gif'
              ? 'gif'
              : 'jpg';
      return { buffer: Buffer.from(arr), mimeType, filename: `broadcast.${ext}` };
    } catch {
      return null;
    }
  }

  async function sendMaxMessageWithOptionalAttachment(
    recipientId: string,
    rawText: string,
    attachmentPayload: Record<string, unknown> | null,
  ): Promise<boolean> {
    const maxToken = getMaxBotTokenInfo().token;
    const rawTarget = (recipientId || '').trim();
    if (!maxToken || !rawTarget) return false;
    if (!attachmentPayload) {
      return sendMaxMessage(rawTarget, escapeHtml(rawText));
    }

    let paramOrder: Array<'user_id' | 'chat_id'> = ['user_id', 'chat_id'];
    let cleanId = rawTarget;
    if (rawTarget.startsWith('chat:')) {
      cleanId = rawTarget.slice(5).trim();
      paramOrder = ['chat_id'];
    } else if (rawTarget.startsWith('user:')) {
      cleanId = rawTarget.slice(5).trim();
      paramOrder = ['user_id'];
    } else if (rawTarget.startsWith('-')) {
      paramOrder = ['chat_id', 'user_id'];
    }
    if (!cleanId) return false;

    const baseUrls = ['https://platform-api2.max.ru/messages', 'https://platform-api.max.ru/messages'];
    const htmlBody = rawText ? escapeHtml(rawText) : '';

    for (const paramName of paramOrder) {
      let sawNetworkFailure = false;
      for (const baseUrl of baseUrls) {
        const url = `${baseUrl}?${paramName}=${encodeURIComponent(cleanId)}`;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch(url, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: maxToken,
              },
              signal: AbortSignal.timeout(10000),
              body: JSON.stringify({
                ...(htmlBody ? { text: htmlBody, format: 'html' } : {}),
                attachments: [{ type: 'image', payload: attachmentPayload }],
              }),
            });
            if (res.ok) return true;
            const errText = await res.text().catch(() => '');
            if (res.status === 400 && errText.includes('attachment.not.ready') && attempt < 2) {
              await new Promise((r) => setTimeout(r, 1500));
              continue;
            }
            if (res.status === 400 && htmlBody) {
              const plainRes = await fetch(url, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: maxToken,
                },
                signal: AbortSignal.timeout(10000),
                body: JSON.stringify({
                  text: rawText,
                  attachments: [{ type: 'image', payload: attachmentPayload }],
                }),
              });
              if (plainRes.ok) return true;
            }
            if (res.status >= 400 && res.status < 500) {
              break;
            }
          } catch {
            sawNetworkFailure = true;
          }
          break;
        }
      }
      if (!sawNetworkFailure && paramOrder.length === 1) break;
    }
    return false;
  }

  app.get('/api/admin/broadcast/recipients', requireAdmin, async (_req, res) => {
    await syncMaxBotUsersFromUpdates();
    const db = loadStore();
    const audience = collectBroadcastAudience(db);
    res.json({
      telegramCount: audience.telegramCustomers.length,
      maxCount: audience.maxCustomers.length,
      totalCount: audience.telegramCustomers.length + audience.maxCustomers.length,
      adminTelegramCount: audience.adminTelegramIds.length,
      adminMaxCount: audience.adminMaxIds.length,
      telegramConfigured: audience.telegramConfigured,
      maxConfigured: audience.maxConfigured,
      history: Array.isArray(db.broadcastHistory) ? db.broadcastHistory.slice(0, 10) : [],
    });
  });

  app.post('/api/admin/broadcast', requireAdmin, async (req, res) => {
    const body = (req.body || {}) as {
      text?: unknown;
      imageUrl?: unknown;
      channels?: { telegram?: unknown; max?: unknown };
      mode?: unknown;
      includeAdmins?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim().slice(0, 3500) : '';
    const rawImageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim().slice(0, 1000) : '';
    const sendToTelegram = body.channels?.telegram !== false;
    const sendToMax = body.channels?.max !== false;
    const isTest = body.mode === 'test';
    const includeAdmins = body.includeAdmins === true;

    if (!rawText && !rawImageUrl) {
      res.status(400).json({ error: 'Введите текст сообщения или прикрепите изображение' });
      return;
    }
    if (!sendToTelegram && !sendToMax) {
      res.status(400).json({ error: 'Выберите хотя бы один канал: Telegram или MAX' });
      return;
    }

    let imageSource: {
      localFile: { buffer: Buffer; mimeType: string; filename: string } | null;
      externalUrl: string | null;
    };
    try {
      imageSource = await resolveBroadcastImageSource(rawImageUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Не удалось обработать изображение',
      });
      return;
    }

    if (!isTest) {
      await syncMaxBotUsersFromUpdates();
    }
    const db = loadStore();
    const audience = collectBroadcastAudience(db);
    const tgCfg = getTelegramConfig();
    const maxToken = getMaxBotTokenInfo().token;

    const tgTargets = sendToTelegram && tgCfg
      ? isTest
        ? audience.adminTelegramIds
        : Array.from(
            new Set([
              ...audience.telegramCustomers,
              ...(includeAdmins ? audience.adminTelegramIds : []),
            ]),
          )
      : [];

    const maxTargets = sendToMax && maxToken
      ? isTest
        ? audience.adminMaxIds
        : Array.from(
            new Set([
              ...audience.maxCustomers,
              ...(includeAdmins ? audience.adminMaxIds : []),
            ]),
          )
      : [];

    if (tgTargets.length === 0 && maxTargets.length === 0) {
      res.status(400).json({
        error: isTest
          ? 'Нет настроенных чатов администраторов для тестовой отправки'
          : 'Пока нет ни одного получателя с привязанным Telegram или MAX',
      });
      return;
    }

    const htmlText = rawText ? escapeHtml(rawText) : '';
    let telegramSent = 0;
    let cachedTgFileId: string | null = null;

    if (tgTargets.length > 0 && tgCfg) {
      for (const chatId of tgTargets) {
        let ok = false;
        try {
          if (imageSource.localFile || imageSource.externalUrl) {
            const captionFits = htmlText.length <= 1024;
            if (cachedTgFileId || imageSource.externalUrl) {
              const photoRef = cachedTgFileId || imageSource.externalUrl!;
              const photoRes = await fetch(`https://api.telegram.org/bot${tgCfg.token}/sendPhoto`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: AbortSignal.timeout(12000),
                body: JSON.stringify({
                  chat_id: chatId,
                  photo: photoRef,
                  ...(htmlText && captionFits ? { caption: htmlText, parse_mode: 'HTML' } : {}),
                }),
              });
              if (photoRes.ok) {
                const payload = (await photoRes.json().catch(() => ({}))) as {
                  result?: { photo?: Array<{ file_id?: string }> };
                };
                const photos = payload.result?.photo;
                if (Array.isArray(photos) && photos.length > 0 && photos[photos.length - 1]?.file_id) {
                  cachedTgFileId = photos[photos.length - 1].file_id!;
                }
                ok = true;
              }
            } else if (imageSource.localFile) {
              const form = new FormData();
              form.append('chat_id', chatId);
              form.append(
                'photo',
                new Blob([new Uint8Array(imageSource.localFile.buffer)], {
                  type: imageSource.localFile.mimeType,
                }),
                imageSource.localFile.filename,
              );
              if (htmlText && captionFits) {
                form.append('caption', htmlText);
                form.append('parse_mode', 'HTML');
              }
              const photoRes = await fetch(`https://api.telegram.org/bot${tgCfg.token}/sendPhoto`, {
                method: 'POST',
                body: form,
                signal: AbortSignal.timeout(15000),
              });
              if (photoRes.ok) {
                const payload = (await photoRes.json().catch(() => ({}))) as {
                  result?: { photo?: Array<{ file_id?: string }> };
                };
                const photos = payload.result?.photo;
                if (Array.isArray(photos) && photos.length > 0 && photos[photos.length - 1]?.file_id) {
                  cachedTgFileId = photos[photos.length - 1].file_id!;
                }
                ok = true;
              }
            }
            if (ok && htmlText && !captionFits) {
              await sendTelegramMessage(chatId, htmlText);
            }
          } else if (htmlText) {
            ok = await sendTelegramMessage(chatId, htmlText);
          }
        } catch {
          ok = false;
        }
        if (ok) telegramSent += 1;
        if (tgTargets.length > 1) {
          await new Promise((r) => setTimeout(r, 45));
        }
      }
    }

    let maxSent = 0;
    if (maxTargets.length > 0 && maxToken) {
      let maxAttachmentPayload: Record<string, unknown> | null = null;
      if (imageSource.localFile) {
        maxAttachmentPayload = await uploadImageToMax(maxToken, imageSource.localFile);
      } else if (imageSource.externalUrl) {
        const fetched = await fetchExternalImageAsFile(imageSource.externalUrl);
        maxAttachmentPayload = fetched
          ? await uploadImageToMax(maxToken, fetched)
          : { url: imageSource.externalUrl };
      }

      if ((imageSource.localFile || imageSource.externalUrl) && !maxAttachmentPayload) {
        // Fallback: do not silently drop if MAX upload fails, abort MAX with helpful error if only MAX selected
        if (tgTargets.length === 0) {
          res.status(502).json({
            error: 'Не удалось загрузить изображение на серверы MAX. Попробуйте другое фото или отправьте только текст.',
          });
          return;
        }
      } else {
        for (const recipientId of maxTargets) {
          const ok = await sendMaxMessageWithOptionalAttachment(
            recipientId,
            rawText,
            maxAttachmentPayload,
          );
          if (ok) maxSent += 1;
          if (maxTargets.length > 1) {
            await new Promise((r) => setTimeout(r, 45));
          }
        }
      }
    }

    const record: BroadcastHistoryRecord = {
      id: `bc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      isTest,
      text: rawText,
      ...(rawImageUrl ? { imageUrl: rawImageUrl } : {}),
      channels: { telegram: sendToTelegram, max: sendToMax },
      telegramTargeted: tgTargets.length,
      telegramSent,
      maxTargeted: maxTargets.length,
      maxSent,
    };

    const latestDb = loadStore();
    latestDb.broadcastHistory = [
      record,
      ...(Array.isArray(latestDb.broadcastHistory) ? latestDb.broadcastHistory : []),
    ].slice(0, 15);
    saveStore(latestDb);

    res.json({
      ok: true,
      mode: isTest ? 'test' : 'all',
      telegram: {
        targeted: tgTargets.length,
        sent: telegramSent,
        failed: Math.max(0, tgTargets.length - telegramSent),
      },
      max: {
        targeted: maxTargets.length,
        sent: maxSent,
        failed: Math.max(0, maxTargets.length - maxSent),
      },
      record,
      history: latestDb.broadcastHistory.slice(0, 10),
    });
  });

  async function sendTelegramContestDrawReport(draw: ContestDrawHistoryRecord): Promise<number> {
    const tg = getTelegramConfig();
    if (!tg) return 0;

    const winnersLines = draw.winners.map(
      (w) =>
        `${w.place}. 🏆 <b>Заказ ${escapeHtml(w.orderNumber)}</b> — ${escapeHtml(w.customerName)} · <code>${escapeHtml(w.phone)}</code> (${escapeHtml(formatMoney(w.total))})`,
    );

    const text = [
      `🎉 <b>ПИКНИК · Итоги розыгрыша</b>`,
      `📌 <b>${escapeHtml(draw.title)}</b>`,
      `📅 Период: ${escapeHtml(draw.startDate)} — ${escapeHtml(draw.endDate)}`,
      `🎟 Участвовало выполненных заказов: <b>${draw.eligibleOrdersCount}</b>`,
      '',
      `<b>Победители (${draw.winners.length}):</b>`,
      ...winnersLines,
    ].join('\n');

    let sent = 0;
    await Promise.all(
      tg.chatIds.map(async (chatId) => {
        const ok = await sendTelegramMessage(chatId, text);
        if (ok) sent++;
      }),
    );
    return sent;
  }

  function buildAdminContestPayload(db: StoreDatabase) {
    const contest = normalizeContestConfig(db.contest);
    const eligible = getEligibleContestOrders(db, contest);
    const totalTickets = eligible.reduce((s, e) => s + e.tickets, 0);
    return {
      contest,
      eligibleOrdersCount: eligible.length,
      totalTickets,
      eligiblePreview: eligible.slice(0, 50).map((e) => ({
        id: e.order.id,
        orderNumber: e.order.orderNumber,
        customerName: e.order.customerName,
        phone: e.order.phone,
        total: e.order.total,
        status: e.order.status,
        createdAt: e.order.createdAt,
        tickets: e.tickets,
      })),
    };
  }

  app.get('/api/admin/contest', requireAdmin, (_req, res) => {
    const db = loadStore();
    res.json(buildAdminContestPayload(db));
  });

  app.put('/api/admin/contest', requireAdmin, (req, res) => {
    const db = loadStore();
    const current = normalizeContestConfig(db.contest);
    const body = (req.body || {}) as Partial<ContestConfigRecord>;
    const merged = normalizeContestConfig({
      ...current,
      ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
      ...(typeof body.title === 'string' ? { title: body.title } : {}),
      ...(typeof body.prizeDescription === 'string' ? { prizeDescription: body.prizeDescription } : {}),
      ...(typeof body.startDate === 'string' ? { startDate: body.startDate } : {}),
      ...(typeof body.endDate === 'string' ? { endDate: body.endDate } : {}),
      ...(typeof body.winnersCount === 'number' ? { winnersCount: body.winnersCount } : {}),
      ...(typeof body.minOrderTotal === 'number' ? { minOrderTotal: body.minOrderTotal } : {}),
      ...(body.ticketMode === 'per_order' || body.ticketMode === 'per_step'
        ? { ticketMode: body.ticketMode }
        : {}),
      ...(typeof body.ticketStepAmount === 'number'
        ? { ticketStepAmount: body.ticketStepAmount }
        : {}),
      ...(typeof body.showPublicWinners === 'boolean'
        ? { showPublicWinners: body.showPublicWinners }
        : {}),
    });
    db.contest = merged;
    saveStore(db);
    res.json(buildAdminContestPayload(db));
  });

  app.post('/api/admin/contest/draw', requireAdmin, async (req, res) => {
    const db = loadStore();
    const current = normalizeContestConfig(db.contest);
    const body = (req.body || {}) as Partial<ContestConfigRecord> & { sendToTelegram?: boolean };
    const effective = normalizeContestConfig({
      ...current,
      ...(typeof body.title === 'string' ? { title: body.title } : {}),
      ...(typeof body.startDate === 'string' ? { startDate: body.startDate } : {}),
      ...(typeof body.endDate === 'string' ? { endDate: body.endDate } : {}),
      ...(typeof body.winnersCount === 'number' ? { winnersCount: body.winnersCount } : {}),
      ...(typeof body.minOrderTotal === 'number' ? { minOrderTotal: body.minOrderTotal } : {}),
      ...(body.ticketMode === 'per_order' || body.ticketMode === 'per_step'
        ? { ticketMode: body.ticketMode }
        : {}),
      ...(typeof body.ticketStepAmount === 'number'
        ? { ticketStepAmount: body.ticketStepAmount }
        : {}),
    });

    const eligible = getEligibleContestOrders(db, effective);
    if (eligible.length === 0) {
      res.status(400).json({
        error: 'За выбранные даты нет ни одного выполненного/завершённого заказа, подходящего под условия конкурса.',
      });
      return;
    }

    // Build weighted ticket pool & draw unique orders fairly via crypto.randomInt
    let pool: OrderRecord[] = [];
    for (const entry of eligible) {
      for (let t = 0; t < entry.tickets; t++) {
        pool.push(entry.order);
      }
    }

    const targetWinners = Math.min(effective.winnersCount, eligible.length);
    const winners: ContestWinnerRecord[] = [];
    for (let place = 1; place <= targetWinners && pool.length > 0; place++) {
      const idx = crypto.randomInt(0, pool.length);
      const picked = pool[idx];
      winners.push({
        place,
        orderId: picked.id,
        orderNumber: picked.orderNumber,
        customerName: picked.customerName,
        maskedName: maskCustomerForContest(picked.customerName, picked.phone),
        phone: picked.phone,
        total: picked.total,
        createdAt: picked.createdAt,
      });
      pool = pool.filter((o) => o.id !== picked.id);
    }

    const drawRecord: ContestDrawHistoryRecord = {
      id: `draw_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      drawnAt: new Date().toISOString(),
      title: effective.title,
      startDate: effective.startDate,
      endDate: effective.endDate,
      winnersCount: winners.length,
      eligibleOrdersCount: eligible.length,
      winners,
    };

    const nextHistory = [drawRecord, ...(current.drawHistory || [])].slice(0, 20);
    db.contest = {
      ...effective,
      lastDraw: drawRecord,
      drawHistory: nextHistory,
    };
    saveStore(db);

    let telegramSentTo = 0;
    if (body.sendToTelegram) {
      telegramSentTo = await sendTelegramContestDrawReport(drawRecord);
    }

    res.json({
      ...buildAdminContestPayload(db),
      telegramSentTo,
    });
  });

  app.post('/api/admin/contest/reset-draw', requireAdmin, (_req, res) => {
    const db = loadStore();
    const current = normalizeContestConfig(db.contest);
    db.contest = {
      ...current,
      lastDraw: null,
    };
    saveStore(db);
    res.json(buildAdminContestPayload(db));
  });

  app.post('/api/admin/contest/notify-telegram', requireAdmin, async (_req, res) => {
    const db = loadStore();
    const current = normalizeContestConfig(db.contest);
    if (!current.lastDraw || current.lastDraw.winners.length === 0) {
      res.status(400).json({ error: 'Сначала проведите розыгрыш' });
      return;
    }
    const sentTo = await sendTelegramContestDrawReport(current.lastDraw);
    res.json({ ok: sentTo > 0, sentTo });
  });

  // VK Community Wall Feed (server-side cached integration)
  const VK_CACHE_TTL_MS = 10 * 60 * 1000;
  interface VkFeedCacheEntry {
    cacheKey: string;
    fetchedAt: number;
    groupName: string;
    groupAvatar?: string;
    groupUrl: string;
    rawPosts: VkPostRecord[];
    lastError?: string;
  }
  let vkFeedCache: VkFeedCacheEntry | null = null;
  let vkFetchInFlight: Promise<VkFeedCacheEntry> | null = null;

  function getVkServiceTokenInfo(): {
    token: string;
    source: 'env' | 'saved' | 'none';
    maskedToken: string;
  } {
    const envToken = process.env.VK_SERVICE_TOKEN?.trim() || '';
    const auth = loadAuthConfig();
    const savedToken = auth.vkServiceToken?.trim() || '';
    const token = envToken || savedToken;
    const source: 'env' | 'saved' | 'none' = envToken ? 'env' : savedToken ? 'saved' : 'none';
    const maskedToken =
      token.length >= 10
        ? `${token.slice(0, 4)}••••${token.slice(-4)}`
        : token
          ? '••••'
          : '';
    return { token, source, maskedToken };
  }

  function safeHttpsImageUrl(raw: unknown): string | undefined {
    if (typeof raw !== 'string' || !raw.trim()) return undefined;
    try {
      const u = new URL(raw.trim());
      if (u.protocol === 'https:') return u.toString();
    } catch {
      return undefined;
    }
    return undefined;
  }

  function pickLargestVkImage(
    items: Array<{ url?: string; width?: number; height?: number; type?: string }> | undefined,
  ): string | undefined {
    if (!Array.isArray(items) || items.length === 0) return undefined;
    const priority: Record<string, number> = { w: 9, z: 8, y: 7, r: 6, q: 5, p: 4, x: 3, m: 2, s: 1 };
    const sorted = [...items].sort((a, b) => {
      const areaA = (Number(a.width) || 0) * (Number(a.height) || 0);
      const areaB = (Number(b.width) || 0) * (Number(b.height) || 0);
      if (areaA !== areaB) return areaB - areaA;
      return (priority[b.type || ''] || 0) - (priority[a.type || ''] || 0);
    });
    for (const candidate of sorted) {
      const safe = safeHttpsImageUrl(candidate.url);
      if (safe) return safe;
    }
    return undefined;
  }

  function extractVkAttachments(
    attachments: Array<Record<string, any>> | undefined,
  ): { photos: string[]; hasVideo: boolean; videoPreview?: string } {
    const photos: string[] = [];
    let hasVideo = false;
    let videoPreview: string | undefined;
    let linkPreview: string | undefined;

    if (!Array.isArray(attachments)) {
      return { photos, hasVideo };
    }

    for (const att of attachments) {
      if (!att || typeof att !== 'object') continue;
      if (att.type === 'photo' && att.photo) {
        const best =
          pickLargestVkImage(att.photo.sizes) ||
          safeHttpsImageUrl(att.photo.orig_photo?.url);
        if (best && !photos.includes(best)) {
          photos.push(best);
        }
      } else if (att.type === 'video' && att.video) {
        hasVideo = true;
        if (!videoPreview) {
          videoPreview =
            pickLargestVkImage(att.video.image) ||
            pickLargestVkImage(att.video.first_frame);
        }
      } else if (att.type === 'link' && att.link?.photo?.sizes) {
        if (!linkPreview) {
          linkPreview = pickLargestVkImage(att.link.photo.sizes);
        }
      }
    }

    if (photos.length === 0 && !videoPreview && linkPreview) {
      photos.push(linkPreview);
    }

    return {
      photos,
      hasVideo,
      ...(videoPreview ? { videoPreview } : {}),
    };
  }

  async function fetchVkWallPosts(
    cfg: VkFeedConfigRecord,
    forceRefresh = false,
  ): Promise<VkFeedCacheEntry> {
    const { token } = getVkServiceTokenInfo();
    const fallbackGroupUrl = `https://vk.com/${cfg.groupDomain}`;
    const cacheKey = `${cfg.groupDomain}:${token ? crypto.createHash('sha256').update(token).digest('hex').slice(0, 12) : 'none'}`;

    if (
      !forceRefresh &&
      vkFeedCache &&
      vkFeedCache.cacheKey === cacheKey &&
      Date.now() - vkFeedCache.fetchedAt < VK_CACHE_TTL_MS
    ) {
      return vkFeedCache;
    }

    if (!token) {
      const emptyEntry: VkFeedCacheEntry = {
        cacheKey,
        fetchedAt: Date.now(),
        groupName: 'ПИКНИК · ВКонтакте',
        groupUrl: fallbackGroupUrl,
        rawPosts: [],
        lastError: 'Не задан сервисный ключ доступа ВКонтакте',
      };
      vkFeedCache = emptyEntry;
      return emptyEntry;
    }

    if (!forceRefresh && vkFetchInFlight) {
      return vkFetchInFlight;
    }

    const runFetch = async (): Promise<VkFeedCacheEntry> => {
      try {
        const params = new URLSearchParams();
        const clubMatch = cfg.groupDomain.match(/^(?:club|public)(-?\d+)$/i);
        if (clubMatch) {
          params.set('owner_id', `-${Math.abs(Number(clubMatch[1]))}`);
        } else if (/^-?\d+$/.test(cfg.groupDomain)) {
          params.set('owner_id', `-${Math.abs(Number(cfg.groupDomain))}`);
        } else {
          params.set('domain', cfg.groupDomain);
        }
        params.set('count', '25');
        params.set('extended', '1');
        params.set('filter', 'owner');
        params.set('v', '5.199');
        params.set('access_token', token);

        const resp = await fetch('https://api.vk.com/method/wall.get', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
          signal: AbortSignal.timeout(10000),
        });

        const data = (await resp.json()) as {
          response?: {
            items?: Array<Record<string, any>>;
            groups?: Array<Record<string, any>>;
          };
          error?: { error_code?: number; error_msg?: string };
        };

        if (!resp.ok || data.error || !data.response) {
          const errMsg = data.error?.error_msg
            ? `Ошибка VK API (${data.error.error_code || resp.status}): ${data.error.error_msg}`
            : `Ошибка соединения с VK API (${resp.status})`;
          if (vkFeedCache && vkFeedCache.cacheKey === cacheKey && vkFeedCache.rawPosts.length > 0) {
            return { ...vkFeedCache, fetchedAt: Date.now(), lastError: errMsg };
          }
          const failedEntry: VkFeedCacheEntry = {
            cacheKey,
            fetchedAt: Date.now(),
            groupName: 'ПИКНИК · ВКонтакте',
            groupUrl: fallbackGroupUrl,
            rawPosts: [],
            lastError: errMsg,
          };
          vkFeedCache = failedEntry;
          return failedEntry;
        }

        const primaryGroup = Array.isArray(data.response.groups)
          ? data.response.groups.find(
              (g) =>
                typeof g?.screen_name === 'string' &&
                g.screen_name.toLowerCase() === cfg.groupDomain.toLowerCase(),
            ) || data.response.groups[0]
          : undefined;

        const groupName =
          typeof primaryGroup?.name === 'string' && primaryGroup.name.trim()
            ? primaryGroup.name.trim()
            : 'ПИКНИК · ВКонтакте';
        const groupAvatar =
          safeHttpsImageUrl(primaryGroup?.photo_200) ||
          safeHttpsImageUrl(primaryGroup?.photo_100) ||
          safeHttpsImageUrl(primaryGroup?.photo_50);
        const resolvedDomain =
          typeof primaryGroup?.screen_name === 'string' && primaryGroup.screen_name.trim()
            ? primaryGroup.screen_name.trim()
            : cfg.groupDomain;
        const groupUrl = `https://vk.com/${resolvedDomain}`;

        const items = Array.isArray(data.response.items) ? data.response.items : [];
        const rawPosts: VkPostRecord[] = [];

        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          if (Number(item.marked_as_ads) === 1) continue;

          const ownerId = Number(item.owner_id);
          const postId = Number(item.id);
          if (!Number.isFinite(ownerId) || !Number.isFinite(postId)) continue;

          const isRepost = Array.isArray(item.copy_history) && item.copy_history.length > 0;
          const repostOriginal = isRepost ? item.copy_history[0] : null;
          const ownText = typeof item.text === 'string' ? item.text.trim() : '';
          const repostText =
            repostOriginal && typeof repostOriginal.text === 'string'
              ? repostOriginal.text.trim()
              : '';
          const combinedText = [ownText, repostText].filter(Boolean).join('\n\n');

          const ownMedia = extractVkAttachments(item.attachments);
          const repostMedia = repostOriginal
            ? extractVkAttachments(repostOriginal.attachments)
            : { photos: [], hasVideo: false };

          const photos = ownMedia.photos.length > 0 ? ownMedia.photos : repostMedia.photos;
          const hasVideo = ownMedia.hasVideo || repostMedia.hasVideo;
          const videoPreview = ownMedia.videoPreview || repostMedia.videoPreview;

          if (!combinedText && photos.length === 0 && !videoPreview) continue;

          rawPosts.push({
            id: `${ownerId}_${postId}`,
            postId,
            ownerId,
            date: Number(item.date) || Math.floor(Date.now() / 1000),
            text: combinedText,
            isPinned: Number(item.is_pinned) === 1,
            isRepost,
            url: `https://vk.com/wall${ownerId}_${postId}`,
            photos,
            ...(hasVideo ? { hasVideo: true } : {}),
            ...(videoPreview ? { videoPreview } : {}),
            ...(typeof item.likes?.count === 'number' ? { likesCount: item.likes.count } : {}),
            ...(typeof item.views?.count === 'number' ? { viewsCount: item.views.count } : {}),
            ...(typeof item.reposts?.count === 'number' ? { repostsCount: item.reposts.count } : {}),
          });
        }

        const entry: VkFeedCacheEntry = {
          cacheKey,
          fetchedAt: Date.now(),
          groupName,
          ...(groupAvatar ? { groupAvatar } : {}),
          groupUrl,
          rawPosts,
        };
        vkFeedCache = entry;
        return entry;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Сетевая ошибка при обращении к VK API';
        if (vkFeedCache && vkFeedCache.cacheKey === cacheKey && vkFeedCache.rawPosts.length > 0) {
          return { ...vkFeedCache, fetchedAt: Date.now(), lastError: msg };
        }
        return {
          cacheKey,
          fetchedAt: Date.now(),
          groupName: 'ПИКНИК · ВКонтакте',
          groupUrl: fallbackGroupUrl,
          rawPosts: [],
          lastError: msg,
        };
      } finally {
        vkFetchInFlight = null;
      }
    };

    const promise = runFetch();
    if (!forceRefresh) {
      vkFetchInFlight = promise;
    }
    return promise;
  }

  function filterVkPostsForStorefront(
    rawPosts: VkPostRecord[],
    cfg: VkFeedConfigRecord,
  ): VkPostRecord[] {
    const hiddenSet = new Set(cfg.hiddenPostIds);
    return rawPosts
      .filter((post) => {
        if (hiddenSet.has(post.id)) return false;
        if (!cfg.includeReposts && post.isRepost) return false;
        if (cfg.onlyWithPhotos && post.photos.length === 0 && !post.videoPreview) return false;
        return true;
      })
      .slice(0, cfg.postsCount);
  }

  async function buildAdminVkPayload(forceRefresh = false) {
    const db = loadStore();
    const config = normalizeVkFeedConfig(db.vkFeed);
    const tokenInfo = getVkServiceTokenInfo();
    const cache = await fetchVkWallPosts(config, forceRefresh);
    const previewPosts = cache.rawPosts.filter((post) => {
      if (!config.includeReposts && post.isRepost) return false;
      if (config.onlyWithPhotos && post.photos.length === 0 && !post.videoPreview) return false;
      return true;
    });
    return {
      config,
      tokenInfo: {
        hasToken: Boolean(tokenInfo.token),
        maskedToken: tokenInfo.maskedToken,
        source: tokenInfo.source,
      },
      groupName: cache.groupName,
      groupAvatar: cache.groupAvatar,
      groupUrl: cache.groupUrl,
      previewPosts,
      updatedAt: new Date(cache.fetchedAt).toISOString(),
      ...(cache.lastError ? { lastError: cache.lastError } : {}),
    };
  }

  app.get('/api/vk/posts', async (_req, res) => {
    const db = loadStore();
    const config = normalizeVkFeedConfig(db.vkFeed);
    const tokenInfo = getVkServiceTokenInfo();

    if (!config.enabled || !tokenInfo.token) {
      res.json({
        enabled: config.enabled,
        configured: Boolean(tokenInfo.token),
        groupDomain: config.groupDomain,
        groupName: 'ПИКНИК · ВКонтакте',
        groupUrl: `https://vk.com/${config.groupDomain}`,
        sectionTitle: config.sectionTitle,
        posts: [],
      });
      return;
    }

    const cache = await fetchVkWallPosts(config, false);
    const posts = filterVkPostsForStorefront(cache.rawPosts, config);

    res.json({
      enabled: config.enabled,
      configured: true,
      groupDomain: config.groupDomain,
      groupName: cache.groupName,
      ...(cache.groupAvatar ? { groupAvatar: cache.groupAvatar } : {}),
      groupUrl: cache.groupUrl,
      sectionTitle: config.sectionTitle,
      posts,
      updatedAt: new Date(cache.fetchedAt).toISOString(),
    });
  });

  app.get('/api/admin/vk', requireAdmin, async (_req, res) => {
    res.json(await buildAdminVkPayload(false));
  });

  app.put('/api/admin/vk', requireAdmin, async (req, res) => {
    const db = loadStore();
    const current = normalizeVkFeedConfig(db.vkFeed);
    const body = (req.body || {}) as Partial<VkFeedConfigRecord> & {
      vkServiceToken?: string;
      clearToken?: boolean;
    };

    const nextConfig = normalizeVkFeedConfig({
      ...current,
      ...(typeof body.enabled === 'boolean' ? { enabled: body.enabled } : {}),
      ...(typeof body.groupDomain === 'string' ? { groupDomain: body.groupDomain } : {}),
      ...(typeof body.sectionTitle === 'string' ? { sectionTitle: body.sectionTitle } : {}),
      ...(typeof body.postsCount === 'number' ? { postsCount: body.postsCount } : {}),
      ...(typeof body.includeReposts === 'boolean' ? { includeReposts: body.includeReposts } : {}),
      ...(typeof body.onlyWithPhotos === 'boolean' ? { onlyWithPhotos: body.onlyWithPhotos } : {}),
      ...(Array.isArray(body.hiddenPostIds) ? { hiddenPostIds: body.hiddenPostIds } : {}),
    });

    if (body.clearToken === true) {
      const auth = loadAuthConfig();
      delete auth.vkServiceToken;
      saveAuthConfig(auth);
      vkFeedCache = null;
    } else if (typeof body.vkServiceToken === 'string' && body.vkServiceToken.trim()) {
      const cleanToken = body.vkServiceToken.trim().slice(0, 512);
      const auth = loadAuthConfig();
      auth.vkServiceToken = cleanToken;
      saveAuthConfig(auth);
      vkFeedCache = null;
    }

    db.vkFeed = nextConfig;
    saveStore(db);
    res.json(await buildAdminVkPayload(true));
  });

  app.post('/api/admin/vk/refresh', requireAdmin, async (_req, res) => {
    vkFeedCache = null;
    res.json(await buildAdminVkPayload(true));
  });

  // Admin authentication endpoints
  app.get('/api/admin/status', (req, res) => {
    res.json({
      authenticated: isAdminRequest(req),
      passwordConfigured: isAdminPasswordConfigured(),
      envManaged: Boolean(process.env.ADMIN_PASSWORD?.trim()),
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (isAdminPasswordConfigured()) {
      res.status(403).json({ error: 'Пароль владельца уже задан. Выполните вход.' });
      return;
    }
    const { password } = req.body as { password?: string };
    const trimmed = typeof password === 'string' ? password.trim() : '';
    if (trimmed.length < 4) {
      res.status(400).json({ error: 'Пароль должен содержать минимум 4 символа' });
      return;
    }
    const cfg = loadAuthConfig();
    const salt = crypto.randomBytes(16).toString('hex');
    cfg.passwordSalt = salt;
    cfg.passwordHash = hashPasswordScrypt(trimmed, salt);
    saveAuthConfig(cfg);
    const token = setAdminSessionCookie(req, res);
    res.json({ ok: true, authenticated: true, passwordConfigured: true, token });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!isAdminPasswordConfigured()) {
      res.status(400).json({ error: 'Сначала задайте пароль владельца' });
      return;
    }
    const { password } = req.body as { password?: string };
    const candidate = typeof password === 'string' ? password.trim() : '';
    if (!candidate || !verifyAdminPassword(candidate)) {
      res.status(401).json({ error: 'Неверный пароль' });
      return;
    }
    const token = setAdminSessionCookie(req, res);
    res.json({ ok: true, authenticated: true, token });
  });

  app.post('/api/admin/logout', (req, res) => {
    clearAdminSessionCookie(req, res);
    res.json({ ok: true, authenticated: false });
  });

  // Categories CRUD (Admin only)
  app.post('/api/categories', requireAdmin, (req, res) => {
    const db = loadStore();
    const { name, subtitle, image } = req.body as Partial<CategoryRecord>;
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Название категории обязательно' });
      return;
    }
    const maxOrder = db.categories.reduce((m, c) => Math.max(m, c.order), 0);
    const created: CategoryRecord = {
      id: `cat_${Date.now()}`,
      name: name.trim(),
      subtitle: (subtitle || '').trim(),
      image: (image || '/assets/piknik/bgm.webp').trim(),
      order: maxOrder + 1,
    };
    db.categories.push(created);
    saveStore(db);
    res.status(201).json(created);
  });

  app.put('/api/categories/:id', requireAdmin, (req, res) => {
    const db = loadStore();
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Категория не найдена' });
      return;
    }
    const current = db.categories[idx];
    const body = req.body as Partial<CategoryRecord>;
    const updated: CategoryRecord = {
      ...current,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : current.name,
      subtitle: typeof body.subtitle === 'string' ? body.subtitle.trim() : current.subtitle,
      image: typeof body.image === 'string' && body.image.trim() ? body.image.trim() : current.image,
      order: typeof body.order === 'number' ? body.order : current.order,
    };
    db.categories[idx] = updated;
    // Propagate categoryName updates to products
    db.products = db.products.map((p) =>
      p.categoryId === updated.id ? { ...p, categoryName: updated.name } : p,
    );
    saveStore(db);
    res.json(updated);
  });

  app.delete('/api/categories/:id', requireAdmin, (req, res) => {
    const db = loadStore();
    const exists = db.categories.some((c) => c.id === req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Категория не найдена' });
      return;
    }
    db.categories = db.categories.filter((c) => c.id !== req.params.id);
    saveStore(db);
    res.json({ ok: true });
  });

  // Hero Slides CRUD (Admin only)
  app.post('/api/hero-slides', requireAdmin, (req, res) => {
    const db = loadStore();
    const body = (req.body || {}) as Partial<HeroSlideRecord>;
    if (!body.title || !String(body.title).trim()) {
      res.status(400).json({ error: 'Заголовок слайда обязателен' });
      return;
    }
    const existing = db.heroSlides || [];
    const maxOrder = existing.reduce((m, s) => Math.max(m, s.order), 0);
    const created = normalizeHeroSlideRecord(
      {
        ...body,
        id: `slide_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        order:
          typeof body.order === 'number' && Number.isFinite(body.order) && body.order > 0
            ? body.order
            : maxOrder + 1,
      },
      maxOrder + 1,
    );
    db.heroSlides = [...existing, created].sort((a, b) => a.order - b.order);
    saveStore(db);
    res.status(201).json(created);
  });

  app.put('/api/hero-slides/reorder', requireAdmin, (req, res) => {
    const db = loadStore();
    const { orderedIds } = (req.body || {}) as { orderedIds?: unknown };
    if (!Array.isArray(orderedIds)) {
      res.status(400).json({ error: 'Передайте orderedIds' });
      return;
    }
    const current = db.heroSlides || [];
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => {
      if (typeof id === 'string') orderMap.set(id, idx + 1);
    });
    let nextOrder = orderMap.size + 1;
    db.heroSlides = current
      .map((slide) => {
        const assigned = orderMap.get(slide.id);
        return {
          ...slide,
          order: assigned ?? nextOrder++,
        };
      })
      .sort((a, b) => a.order - b.order);
    saveStore(db);
    res.json(db.heroSlides);
  });

  app.post('/api/hero-slides/sync-categories', requireAdmin, (_req, res) => {
    const db = loadStore();
    const existing = db.heroSlides || [];
    const settings = normalizeSettings(db.settings);
    const sortedCats = [...db.categories].sort((a, b) => a.order - b.order);
    const existingCatTargets = new Set(
      existing.filter((s) => s.actionType === 'category').map((s) => s.actionValue),
    );
    let maxOrder = existing.reduce((m, s) => Math.max(m, s.order), 0);
    const added: HeroSlideRecord[] = [];
    sortedCats.forEach((cat, idx) => {
      if (!existingCatTargets.has(cat.id)) {
        maxOrder += 1;
        added.push({
          id: `cat-slide-${cat.id}`,
          enabled: true,
          order: maxOrder,
          eyebrow: 'Магазин «Пикник» · Раздел каталога',
          title: cat.name,
          subtitle:
            cat.subtitle ||
            'Свежие продукты и полуфабрикаты собственного производства с доставкой на дом.',
          location: 'г. Кандалакша, ул. Советская, д. 5',
          image: resolveCategoryHeroPreset(cat, idx),
          imageLayout: 'backdrop',
          actionType: 'category',
          actionValue: cat.id,
          ctaLabel: `Выбрать «${cat.name}»`,
        });
      }
    });
    db.heroSlides = [...existing, ...added].sort((a, b) => a.order - b.order);
    if (db.heroSlides.length === 0) {
      db.heroSlides = buildDefaultHeroSlides(sortedCats, settings);
    }
    saveStore(db);
    res.json({ addedCount: added.length, heroSlides: db.heroSlides });
  });

  app.put('/api/hero-slides/:id', requireAdmin, (req, res) => {
    const db = loadStore();
    const list = db.heroSlides || [];
    const idx = list.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Слайд не найден' });
      return;
    }
    const current = list[idx];
    const body = (req.body || {}) as Partial<HeroSlideRecord>;
    const updated = normalizeHeroSlideRecord(
      {
        ...current,
        ...body,
        id: current.id,
      },
      current.order,
    );
    list[idx] = updated;
    db.heroSlides = list.sort((a, b) => a.order - b.order);
    saveStore(db);
    res.json(updated);
  });

  app.delete('/api/hero-slides/:id', requireAdmin, (req, res) => {
    const db = loadStore();
    const list = db.heroSlides || [];
    if (!list.some((s) => s.id === req.params.id)) {
      res.status(404).json({ error: 'Слайд не найден' });
      return;
    }
    db.heroSlides = list
      .filter((s) => s.id !== req.params.id)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    saveStore(db);
    res.json({ ok: true });
  });

  // Products CRUD (Admin only)
  app.post('/api/products', requireAdmin, (req, res) => {
    const db = loadStore();
    const body = req.body as Partial<ProductRecord>;
    if (!body.name || !body.name.trim()) {
      res.status(400).json({ error: 'Название товара обязательно' });
      return;
    }
    const cat = db.categories.find((c) => c.id === body.categoryId) || db.categories[0];
    const unit = (body.unit || 'кг').trim();
    const minOrder =
      typeof body.minOrder === 'number' && body.minOrder > 0
        ? body.minOrder
        : unit === 'кг'
          ? 0.5
          : 1;
    const isHit = Boolean(body.isHit);
    const isNew = Boolean(body.isNew);
    const derivedTag = body.tag?.trim() || (isHit ? 'Хит продаж' : isNew ? 'Новинка' : undefined);

    const sanitizeVariants = (raw: unknown): ProductVariantRecord[] | undefined => {
      if (!Array.isArray(raw)) return undefined;
      const cleaned = raw
        .map((v, i) => {
          const obj = v as Partial<ProductVariantRecord>;
          const label = typeof obj.label === 'string' ? obj.label.trim() : '';
          const price = Math.max(0, Math.round(Number(obj.price) || 0));
          const id =
            typeof obj.id === 'string' && obj.id.trim()
              ? obj.id.trim()
              : `var_${Date.now()}_${i}`;
          return label ? { id, label, price } : null;
        })
        .filter((v): v is ProductVariantRecord => v !== null);
      return cleaned.length > 0 ? cleaned : undefined;
    };

    const variants = sanitizeVariants(body.variants);
    const basePrice = variants
      ? Math.min(...variants.map((v) => v.price))
      : Math.max(0, Math.round(Number(body.price) || 0));

    const created: ProductRecord = {
      id: `item_${Date.now()}`,
      name: body.name.trim(),
      categoryId: cat ? cat.id : '19216',
      categoryName: cat ? cat.name : 'Мясо',
      subcategory: body.subcategory?.trim() || undefined,
      price: basePrice,
      unit,
      minOrder,
      description: (body.description || '').trim(),
      image: (body.image || (cat ? cat.image : '/assets/piknik/bgm.webp')).trim(),
      tag: derivedTag,
      isHit,
      isNew,
      inStock: body.inStock !== false,
      popularScore: Number(body.popularScore) || 120,
      ...(variants ? { variants } : {}),
    };
    db.products.unshift(created);
    saveStore(db);
    res.status(201).json(created);
  });

  app.put('/api/products/:id', requireAdmin, (req, res) => {
    const db = loadStore();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Товар не найден' });
      return;
    }
    const current = db.products[idx];
    const body = req.body as Partial<ProductRecord>;
    const cat = body.categoryId
      ? db.categories.find((c) => c.id === body.categoryId)
      : undefined;

    const isHit = typeof body.isHit === 'boolean' ? body.isHit : current.isHit;
    const isNew = typeof body.isNew === 'boolean' ? body.isNew : current.isNew;
    let nextTag =
      body.tag === ''
        ? undefined
        : typeof body.tag === 'string'
          ? body.tag.trim()
          : current.tag;
    if (typeof body.isHit === 'boolean' || typeof body.isNew === 'boolean') {
      if (isHit) nextTag = 'Хит продаж';
      else if (isNew) nextTag = 'Новинка';
      else if (nextTag === 'Хит продаж' || nextTag === 'Новинка') nextTag = undefined;
    }

    let nextVariants = current.variants;
    if (Array.isArray(body.variants)) {
      const cleaned = body.variants
        .map((v, i) => {
          const label = typeof v.label === 'string' ? v.label.trim() : '';
          const price = Math.max(0, Math.round(Number(v.price) || 0));
          const id =
            typeof v.id === 'string' && v.id.trim() ? v.id.trim() : `var_${Date.now()}_${i}`;
          return label ? { id, label, price } : null;
        })
        .filter((v): v is ProductVariantRecord => v !== null);
      nextVariants = cleaned.length > 0 ? cleaned : undefined;
    }

    const nextPrice =
      nextVariants && nextVariants.length > 0
        ? Math.min(...nextVariants.map((v) => v.price))
        : typeof body.price === 'number' && body.price >= 0
          ? Math.round(body.price)
          : current.price;

    const updated: ProductRecord = {
      ...current,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : current.name,
      categoryId: cat ? cat.id : current.categoryId,
      categoryName: cat ? cat.name : current.categoryName,
      subcategory:
        typeof body.subcategory === 'string'
          ? body.subcategory.trim() || undefined
          : current.subcategory,
      price: nextPrice,
      unit: typeof body.unit === 'string' && body.unit.trim() ? body.unit.trim() : current.unit,
      minOrder:
        typeof body.minOrder === 'number' && body.minOrder > 0 ? body.minOrder : current.minOrder,
      description:
        typeof body.description === 'string' ? body.description.trim() : current.description,
      image: typeof body.image === 'string' ? body.image.trim() : current.image,
      tag: nextTag,
      isHit,
      isNew,
      inStock: typeof body.inStock === 'boolean' ? body.inStock : current.inStock,
      variants: nextVariants,
    };
    if (!updated.variants) {
      delete updated.variants;
    }

    db.products[idx] = updated;
    saveStore(db);
    res.json(updated);
  });

  app.delete('/api/products/:id', requireAdmin, (req, res) => {
    const db = loadStore();
    const exists = db.products.some((p) => p.id === req.params.id);
    if (!exists) {
      res.status(404).json({ error: 'Товар не найден' });
      return;
    }
    db.products = db.products.filter((p) => p.id !== req.params.id);
    saveStore(db);
    res.json({ ok: true });
  });

  // Upload image (Admin only)
  app.post('/api/upload', requireAdmin, (req, res) => {
    const { filename, dataUrl } = req.body as { filename?: string; dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Файл не передан' });
      return;
    }
    const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
    if (!match) {
      res.status(400).json({ error: 'Поддерживаются только изображения PNG, JPG, WEBP или GIF' });
      return;
    }
    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      res.status(400).json({ error: 'Размер изображения превышает 8 МБ' });
      return;
    }
    const safeBase = (filename || 'upload')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    const outName = `${safeBase || 'photo'}_${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, outName), buffer);
    res.json({ url: `/uploads/${outName}` });
  });

  // Live SSE stream for real-time order updates and keeping server responsive while storefront is open
  app.get('/api/live-events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    liveEventClients.add(res);
    if (!syncUpdatesInFlight) {
      void pullTelegramUpdates(0);
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(heartbeat);
        liveEventClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      liveEventClients.delete(res);
    });
  });

  // Optional Telegram webhook endpoint (verified with HMAC secret_token)
  app.post('/api/telegram/webhook', async (req, res) => {
    const cfg = getTelegramConfig();
    if (!cfg) {
      res.status(404).json({ ok: false });
      return;
    }
    const receivedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const expectedSecret = getTelegramWebhookSecret(cfg.token);
    if (!receivedSecret || !safeEqualString(receivedSecret, expectedSecret)) {
      res.status(403).json({ ok: false });
      return;
    }
    const update = req.body as {
      update_id?: number;
      callback_query?: TelegramCallbackQuery;
      message?: {
        chat?: { id?: number | string };
        text?: string;
      };
    };
    if (update?.callback_query) {
      await processTelegramCallbackQuery(update.callback_query, cfg);
    } else if (update?.message?.text) {
      const chatId = update.message.chat?.id !== undefined ? String(update.message.chat.id) : '';
      await processTelegramTextMessage(chatId, update.message.text, cfg);
    }
    res.json({ ok: true });
  });

  function appendActivityEvent(
    analyticsDb: AnalyticsDatabase,
    event: Omit<ActivityEventRecord, 'id' | 'ts' | 'dateIso' | 'hourMsk'>,
  ): void {
    const now = Date.now();
    const msk = getMoscowDateTimeParts(new Date(now));
    if (!Array.isArray(analyticsDb.activityEvents)) {
      analyticsDb.activityEvents = [];
    }
    analyticsDb.activityEvents.push({
      ...event,
      id: `ev_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      ts: now,
      dateIso: msk.dateIso,
      hourMsk: msk.hour,
    });

    const cutoffTs = now - 45 * 24 * 60 * 60 * 1000;
    analyticsDb.activityEvents = analyticsDb.activityEvents.filter((item) => item && item.ts >= cutoffTs);
    if (analyticsDb.activityEvents.length > 2500) {
      analyticsDb.activityEvents = analyticsDb.activityEvents.slice(analyticsDb.activityEvents.length - 2500);
    }
  }

  function resolveAnalyticsVisitorKey(req: Request, rawVisitorId?: unknown): string {
    const rawVisitor = typeof rawVisitorId === 'string' ? rawVisitorId.trim() : '';
    if (rawVisitor && /^[a-zA-Z0-9_-]{6,64}$/.test(rawVisitor)) {
      return rawVisitor;
    }
    const ua = String(req.headers['user-agent'] || '');
    const clientIp =
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
        .split(',')[0]
        .trim();
    return crypto.createHash('sha256').update(`${clientIp}|${ua}`).digest('hex').slice(0, 16);
  }

  function isAnalyticsBotRequest(req: Request): boolean {
    const ua = String(req.headers['user-agent'] || '');
    return /bot|crawler|spider|slurp|yandexbot|googlebot|bingbot|headless|lighthouse|curl|wget|python-requests|uptime|monitoring|pingdom|facebookexternalhit/i.test(
      ua,
    );
  }

  // Visit analytics endpoints
  app.post('/api/analytics/visit', (req, res) => {
    if (isAnalyticsBotRequest(req)) {
      res.json({ ok: true, ignored: true });
      return;
    }

    const body = req.body as { visitorId?: string; platform?: string };
    const rawPlatform = String(body?.platform || 'web').toLowerCase();
    const platform: 'web' | 'pwa' | 'telegram' | 'max' =
      rawPlatform === 'telegram' || rawPlatform === 'max' || rawPlatform === 'pwa'
        ? rawPlatform
        : 'web';

    const visitorKey = resolveAnalyticsVisitorKey(req, body?.visitorId);

    const analyticsDb = loadAnalytics();
    const todayIso = getMoscowDateTimeParts().dateIso;
    if (!analyticsDb.visitAnalytics) {
      analyticsDb.visitAnalytics = {};
    }

    const current = analyticsDb.visitAnalytics[todayIso] || {
      dateIso: todayIso,
      views: 0,
      visitorIds: [],
      platforms: { web: 0, pwa: 0, telegram: 0, max: 0 },
    };

    current.views = (Number(current.views) || 0) + 1;
    if (!Array.isArray(current.visitorIds)) {
      current.visitorIds = [];
    }
    if (!current.platforms) {
      current.platforms = { web: 0, pwa: 0, telegram: 0, max: 0 };
    }

    if (!current.visitorIds.includes(visitorKey)) {
      if (current.visitorIds.length < 50000) {
        current.visitorIds.push(visitorKey);
      }
      current.platforms[platform] = (Number(current.platforms[platform]) || 0) + 1;
    }

    analyticsDb.visitAnalytics[todayIso] = current;

    // Record visit in activity timeline (deduplicate reloads within 10 minutes for same visitor)
    const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
    const recentVisitExists = (analyticsDb.activityEvents || []).some(
      (ev) => ev.type === 'visit' && ev.visitorId === visitorKey && ev.ts >= tenMinutesAgo,
    );
    if (!recentVisitExists) {
      appendActivityEvent(analyticsDb, {
        visitorId: visitorKey,
        platform,
        type: 'visit',
      });
    }

    // Keep last 365 days
    const keys = Object.keys(analyticsDb.visitAnalytics).sort();
    if (keys.length > 365) {
      for (const oldKey of keys.slice(0, keys.length - 365)) {
        delete analyticsDb.visitAnalytics[oldKey];
      }
    }

    saveAnalytics(analyticsDb);
    res.json({ ok: true });
  });

  app.post('/api/analytics/event', (req, res) => {
    if (isAnalyticsBotRequest(req)) {
      res.json({ ok: true, ignored: true });
      return;
    }

    const body = req.body as {
      visitorId?: string;
      platform?: string;
      type?: string;
      productId?: string;
      productName?: string;
      categoryId?: string;
      categoryName?: string;
      quantity?: number;
      unit?: string;
      amount?: number;
      query?: string;
    };

    const allowedTypes = new Set<ActivityEventType>([
      'category_select',
      'search',
      'product_view',
      'add_to_cart',
      'remove_from_cart',
      'open_cart',
      'start_checkout',
      'order_submit',
    ]);
    const evType = String(body?.type || '') as ActivityEventType;
    if (!allowedTypes.has(evType)) {
      res.status(400).json({ error: 'Invalid event type' });
      return;
    }

    const rawPlatform = String(body?.platform || 'web').toLowerCase();
    const platform: 'web' | 'pwa' | 'telegram' | 'max' =
      rawPlatform === 'telegram' || rawPlatform === 'max' || rawPlatform === 'pwa'
        ? rawPlatform
        : 'web';

    const trimOpt = (v: unknown, maxLen = 120): string | undefined => {
      if (typeof v !== 'string') return undefined;
      const t = v.trim().slice(0, maxLen);
      return t || undefined;
    };

    const visitorKey = resolveAnalyticsVisitorKey(req, body?.visitorId);
    const analyticsDb = loadAnalytics();
    const isCartPositionEvent = evType === 'add_to_cart' || evType === 'remove_from_cart';
    appendActivityEvent(analyticsDb, {
      visitorId: visitorKey,
      platform,
      type: evType,
      productId: trimOpt(body?.productId, 64),
      productName: trimOpt(body?.productName, 120),
      categoryId: trimOpt(body?.categoryId, 64),
      categoryName: trimOpt(body?.categoryName, 80),
      query: trimOpt(body?.query, 100),
      ...(!isCartPositionEvent && trimOpt(body?.unit, 16) ? { unit: trimOpt(body?.unit, 16) } : {}),
      ...(!isCartPositionEvent &&
      typeof body?.quantity === 'number' &&
      Number.isFinite(body.quantity) &&
      body.quantity > 0
        ? { quantity: Math.round(body.quantity * 10) / 10 }
        : {}),
      ...(!isCartPositionEvent &&
      typeof body?.amount === 'number' &&
      Number.isFinite(body.amount) &&
      body.amount >= 0
        ? { amount: Math.round(body.amount) }
        : {}),
    });

    saveAnalytics(analyticsDb);
    res.json({ ok: true });
  });

  app.get('/api/admin/analytics', requireAdmin, (req, res) => {
    const db = loadStore();
    const analyticsDb = loadAnalytics();
    const from = typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
      ? req.query.from
      : undefined;
    const to = typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
      ? req.query.to
      : undefined;
    res.json(computeVisitAnalyticsSummary(db, analyticsDb, from, to));
  });

  // Orders API: full list requires Admin auth; buyers use /api/orders/my with per-order viewToken
  app.post('/api/admin/telegram-daily-report', requireAdmin, async (_req, res) => {
    const result = await sendTelegramDailyReport({ markAsSent: false });
    if (!result.ok) {
      res.status(502).json({ error: 'Не удалось отправить отчёт в Telegram' });
      return;
    }
    res.json(result);
  });

  app.get('/api/orders', requireAdmin, async (_req, res) => {
    if (!syncUpdatesInFlight) {
      await pullTelegramUpdates(0);
    }
    const db = loadStore();
    res.json(
      [...db.orders]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(sanitizePublicOrder),
    );
  });

  app.post('/api/orders/my', async (req, res) => {
    if (!syncUpdatesInFlight) {
      await pullTelegramUpdates(0);
    }
    const db = loadStore();
    const { orders } = req.body as {
      orders?: Array<{ id?: string; viewToken?: string }>;
    };
    if (!Array.isArray(orders) || orders.length === 0) {
      res.json([]);
      return;
    }
    const matched = db.orders
      .filter((order) =>
        orders.some(
          (ref) =>
            typeof ref.id === 'string' &&
            typeof ref.viewToken === 'string' &&
            ref.id === order.id &&
            order.viewToken &&
            safeEqualString(ref.viewToken, order.viewToken),
        ),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(sanitizePublicOrder);
    res.json(matched);
  });

  // Server-side customer profile & saved addresses endpoints
  app.get('/api/customer/profile', (req, res) => {
    const cookies = parseCookies(req);
    let cookieClientId = verifySignedClientCookieValue(cookies[CUSTOMER_COOKIE_NAME]);
    if (!cookieClientId) {
      cookieClientId = `c_${crypto.randomBytes(12).toString('hex')}`;
      setCustomerClientCookie(req, res, cookieClientId);
    }

    const { lookupKeys } = resolveCustomerLookupKeys({
      platform: req.query.platform,
      miniAppUserId: req.query.userId,
      visitorId: req.query.visitorId || req.headers['x-piknik-visitor-id'],
      cookieClientId,
    });

    const cdb = loadCustomersDb();
    let merged: CustomerProfileRecord | null = null;
    for (const key of lookupKeys) {
      const rec = cdb.profiles[key];
      if (!rec) continue;
      if (!merged) {
        merged = { ...rec, savedAddresses: [...(rec.savedAddresses || [])] };
      } else {
        merged.customerName = merged.customerName || rec.customerName;
        merged.phone = merged.phone || rec.phone;
        merged.address = merged.address || rec.address;
        merged.apartment = merged.apartment || rec.apartment;
        merged.savedAddresses = mergeServerSavedAddresses(
          merged.savedAddresses,
          rec.savedAddresses || [],
        );
      }
    }

    res.json({
      customerName: merged?.customerName || '',
      phone: merged?.phone || '+7',
      address: merged?.address || '',
      apartment: merged?.apartment || '',
      savedAddresses: merged?.savedAddresses || [],
    });
  });

  app.put('/api/customer/profile', (req, res) => {
    const cookies = parseCookies(req);
    let cookieClientId = verifySignedClientCookieValue(cookies[CUSTOMER_COOKIE_NAME]);
    if (!cookieClientId) {
      cookieClientId = `c_${crypto.randomBytes(12).toString('hex')}`;
      setCustomerClientCookie(req, res, cookieClientId);
    }

    const body = (req.body || {}) as {
      platform?: string;
      userId?: string;
      visitorId?: string;
      customerName?: string;
      phone?: string;
      address?: string;
      apartment?: string;
      savedAddresses?: SavedAddressRecord[];
      replaceAddresses?: boolean;
    };

    const { lookupKeys } = resolveCustomerLookupKeys({
      platform: body.platform,
      miniAppUserId: body.userId,
      visitorId: body.visitorId || req.headers['x-piknik-visitor-id'],
      cookieClientId,
    });

    const updated = upsertCustomerProfileRecord(lookupKeys, {
      customerName: body.customerName,
      phone: body.phone,
      address: body.address,
      apartment: body.apartment,
      savedAddresses: body.savedAddresses,
      replaceAddresses: body.replaceAddresses === true,
    });

    res.json({
      customerName: updated?.customerName || '',
      phone: updated?.phone || '+7',
      address: updated?.address || '',
      apartment: updated?.apartment || '',
      savedAddresses: updated?.savedAddresses || [],
    });
  });

  app.post('/api/orders/finish-tracking', async (req, res) => {
    const db = loadStore();
    const { id, viewToken } = req.body as { id?: string; viewToken?: string };
    if (typeof id !== 'string' || typeof viewToken !== 'string' || !id || !viewToken) {
      res.status(400).json({ error: 'Некорректные данные заказа' });
      return;
    }
    const idx = db.orders.findIndex((o) => o.id === id);
    if (idx === -1 || !db.orders[idx].viewToken || !safeEqualString(viewToken, db.orders[idx].viewToken!)) {
      res.status(403).json({ error: 'Нет доступа к отслеживанию этого заказа' });
      return;
    }
    const nowIso = new Date().toISOString();
    const prevStatus = db.orders[idx].status;
    if (db.orders[idx].status !== 'Отменён') {
      if (db.orders[idx].status !== 'Выполнен') {
        db.orders[idx].status = 'Завершён';
      }
      db.orders[idx].statusUpdatedAt = nowIso;
      db.orders[idx].completedByCustomer = true;
    }
    db.orders[idx].trackingFinished = true;
    db.orders[idx].trackingFinishedAt = nowIso;
    saveStore(db);
    broadcastOrderUpdate(db.orders[idx].id);
    await Promise.allSettled([
      syncTelegramOrderMessages(db.orders[idx]),
      syncVkOrderMessages(db.orders[idx]),
    ]);
    if (
      prevStatus !== db.orders[idx].status &&
      (db.orders[idx].status === 'Выполнен' || db.orders[idx].status === 'Завершён')
    ) {
      void notifyCustomerOrderStatusChange(db.orders[idx]);
    }
    res.json({ ok: true, order: sanitizePublicOrder(db.orders[idx]) });
  });

  app.post('/api/orders/cancel', async (req, res) => {
    const db = loadStore();
    const { id, viewToken } = req.body as { id?: string; viewToken?: string };
    if (typeof id !== 'string' || typeof viewToken !== 'string' || !id || !viewToken) {
      res.status(400).json({ error: 'Некорректные данные заказа' });
      return;
    }
    const idx = db.orders.findIndex((o) => o.id === id);
    if (idx === -1 || !db.orders[idx].viewToken || !safeEqualString(viewToken, db.orders[idx].viewToken!)) {
      res.status(403).json({ error: 'Нет доступа к управлению этим заказом' });
      return;
    }

    const currentStatus = db.orders[idx].status;
    if (currentStatus === 'Выполнен' || currentStatus === 'Завершён') {
      res.status(400).json({ error: 'Заказ уже завершён и не может быть отменён' });
      return;
    }
    if (currentStatus === 'Отменён') {
      res.json({ ok: true, order: sanitizePublicOrder(db.orders[idx]) });
      return;
    }

    const nowIso = new Date().toISOString();
    db.orders[idx].status = 'Отменён';
    db.orders[idx].statusUpdatedAt = nowIso;
    db.orders[idx].cancelledByCustomer = true;
    db.orders[idx].trackingFinished = true;
    db.orders[idx].trackingFinishedAt = nowIso;
    saveStore(db);
    broadcastOrderUpdate(db.orders[idx].id);

    // Send separate alerts to Telegram, MAX & VK admins, and update existing Telegram & VK order cards
    await Promise.allSettled([
      sendTelegramCustomerCancellationAlert(db.orders[idx]),
      sendMaxCancellationAlert(db.orders[idx], 'customer'),
      sendVkCancellationAlert(db.orders[idx], 'customer'),
      syncTelegramOrderMessages(db.orders[idx]),
      syncVkOrderMessages(db.orders[idx]),
    ]);
    void notifyCustomerOrderStatusChange(db.orders[idx]);

    res.json({ ok: true, order: sanitizePublicOrder(db.orders[idx]) });
  });

  app.post('/api/orders', (req, res) => {
    const db = loadStore();
    const body = req.body as Partial<OrderRecord> & { visitorId?: string };

    if (!body.customerName || !body.phone || !Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'Заполните имя, телефон и выберите товары' });
      return;
    }
    if (!body.address || !body.address.trim()) {
      res.status(400).json({ error: 'Укажите адрес доставки или пункт самовывоза' });
      return;
    }
    if (!body.consentAccepted) {
      res.status(400).json({ error: 'Требуется согласие на обработку персональных данных' });
      return;
    }

    const liveSettings = normalizeSettings(db.settings);
    if (liveSettings.ordersPaused) {
      res.status(400).json({ error: liveSettings.ordersPausedReason });
      return;
    }

    // Check operating hours in Europe/Moscow using configurable cutoff & Sunday rules
    const mskParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const mskGet = (t: string) => Number(mskParts.find((p) => p.type === t)?.value || '0');
    const rawMskHour = mskGet('hour');
    const mskHour = rawMskHour === 24 ? 0 : rawMskHour;
    const mskMinute = mskGet('minute');
    const mskDateIso = `${mskGet('year')}-${String(mskGet('month')).padStart(2, '0')}-${String(mskGet('day')).padStart(2, '0')}`;
    const deliveryDateStr = String(body.deliveryDate || '').trim();
    const isOrderForToday =
      !deliveryDateStr ||
      deliveryDateStr.toLowerCase().startsWith('сегодня') ||
      deliveryDateStr === mskDateIso;

    const deliveryType = body.deliveryType === 'pickup' ? 'pickup' : 'delivery';
    if (deliveryType === 'delivery' && !liveSettings.allowDelivery) {
      res.status(400).json({ error: 'Курьерская доставка сейчас временно отключена. Выберите самовывоз.' });
      return;
    }
    if (deliveryType === 'pickup' && !liveSettings.allowPickup) {
      res.status(400).json({ error: 'Самовывоз сейчас временно отключён. Выберите доставку курьером.' });
      return;
    }

    const paymentMethod = body.paymentMethod === 'cash' ? 'cash' : 'card';
    if (paymentMethod === 'card' && !liveSettings.allowCardPayment) {
      res.status(400).json({ error: 'Оплата картой при получении сейчас отключена.' });
      return;
    }
    if (paymentMethod === 'cash' && !liveSettings.allowCashPayment) {
      res.status(400).json({ error: 'Оплата наличными при получении сейчас отключена.' });
      return;
    }

    // Disallow Sunday for delivery unless explicitly enabled in settings
    if (deliveryType === 'delivery' && !liveSettings.sundayDeliveryEnabled) {
      let isSunday = false;
      const lowerDate = deliveryDateStr.toLowerCase();
      if (
        lowerDate.includes('воскресень') ||
        lowerDate.includes('(вс)') ||
        lowerDate.includes('вс,') ||
        lowerDate.startsWith('вс ')
      ) {
        isSunday = true;
      }
      const isoCandidate = String(body.deliveryDateIso || (isOrderForToday ? mskDateIso : '')).trim();
      if (isoCandidate && /^\d{4}-\d{2}-\d{2}$/.test(isoCandidate)) {
        const [y, m, d] = isoCandidate.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        if (dt.getUTCDay() === 0) isSunday = true;
      } else if (isOrderForToday) {
        const todayNoon = new Date(Date.UTC(mskGet('year'), mskGet('month') - 1, mskGet('day'), 12, 0, 0));
        if (todayNoon.getUTCDay() === 0) isSunday = true;
      }

      if (isSunday) {
        res.status(400).json({
          error:
            'По воскресеньям доставка не осуществляется (выходной день). Выберите доставку на понедельник или оформите самовывоз — в воскресенье самовывоз работает!',
        });
        return;
      }
    }

    const cutoffInfo = parseServerTimeHHMM(liveSettings.orderCutoffTime, '18:00');
    const isAfterCutoff = mskHour * 60 + mskMinute >= cutoffInfo.totalMinutes;
    if (isAfterCutoff && isOrderForToday) {
      const todayNoon = new Date(Date.UTC(mskGet('year'), mskGet('month') - 1, mskGet('day'), 12, 0, 0));
      const nextDayPrompt =
        deliveryType === 'delivery' && !liveSettings.sundayDeliveryEnabled && todayNoon.getUTCDay() === 6
          ? 'Прием заказов на сегодня завершен, а в воскресенье доставки нет. Выберите доставку на понедельник или самовывоз на воскресенье!'
          : `Прием заказов на сегодня завершен (работаем до ${liveSettings.orderCutoffTime} МСК). Выберите дату ${
              deliveryType === 'pickup' ? 'самовывоза' : 'доставки'
            } на завтра!`;
      res.status(400).json({
        error: nextDayPrompt,
      });
      return;
    }

    const sanitizedItems: OrderItemRecord[] = body.items.map((item) => {
      const liveProduct = db.products.find((p) => p.id === item.productId);
      const matchedVariant =
        item.variantId && liveProduct?.variants?.length
          ? liveProduct.variants.find((v) => v.id === item.variantId)
          : undefined;
      const price = matchedVariant
        ? matchedVariant.price
        : liveProduct
          ? liveProduct.price
          : Math.max(0, Number(item.price) || 0);
      const qty = Math.max(0.1, Math.round((Number(item.quantity) || 1) * 10) / 10);
      return {
        productId: String(item.productId),
        name: liveProduct ? liveProduct.name : String(item.name || ''),
        price,
        unit: liveProduct ? liveProduct.unit : String(item.unit || 'кг'),
        quantity: qty,
        image: liveProduct ? liveProduct.image : String(item.image || ''),
        ...(matchedVariant
          ? { variantId: matchedVariant.id, variantLabel: matchedVariant.label }
          : item.variantLabel
            ? { variantId: item.variantId, variantLabel: String(item.variantLabel) }
            : {}),
      };
    });

    const subtotal = Math.round(
      sanitizedItems.reduce((sum, it) => sum + it.price * it.quantity, 0),
    );
    if (deliveryType === 'delivery' && subtotal < liveSettings.minDeliveryOrder) {
      res.status(400).json({
        error: `Минимальная сумма доставки по городу — ${formatMoney(liveSettings.minDeliveryOrder)}`,
      });
      return;
    }

    const discount =
      deliveryType === 'pickup' && liveSettings.pickupDiscountPercent > 0
        ? Math.round((subtotal * liveSettings.pickupDiscountPercent) / 100)
        : 0;
    const isFreeDelivery =
      deliveryType === 'pickup' ||
      (liveSettings.freeDeliveryFrom > 0 && subtotal >= liveSettings.freeDeliveryFrom);
    const deliveryFee = isFreeDelivery ? 0 : liveSettings.deliveryFee;
    const total = Math.max(0, subtotal - discount) + deliveryFee;

    const rawCustomerTgId =
      typeof body.customerTelegramChatId === 'string' && body.customerTelegramChatId.trim()
        ? body.customerTelegramChatId.trim()
        : '';
    const rawCustomerMaxId =
      typeof body.customerMaxChatId === 'string' && body.customerMaxChatId.trim()
        ? body.customerMaxChatId.trim()
        : '';

    const normalizedPhone = normalizePhone(body.phone || '');
    db.phoneToTelegramChat = db.phoneToTelegramChat || {};
    db.phoneToMaxChat = db.phoneToMaxChat || {};

    if (rawCustomerTgId && normalizedPhone) {
      db.phoneToTelegramChat[normalizedPhone] = rawCustomerTgId;
    }
    if (rawCustomerMaxId && normalizedPhone) {
      db.phoneToMaxChat[normalizedPhone] = rawCustomerMaxId;
    }

    const resolvedTelegramChatId = rawCustomerTgId || (normalizedPhone ? db.phoneToTelegramChat[normalizedPhone] : undefined);
    const resolvedMaxChatId = rawCustomerMaxId || (normalizedPhone ? db.phoneToMaxChat[normalizedPhone] : undefined);

    if (resolvedTelegramChatId && /^-?\d+$/.test(resolvedTelegramChatId)) {
      const tgUsers = Array.isArray(db.telegramBotUsers) ? db.telegramBotUsers : [];
      if (!tgUsers.includes(resolvedTelegramChatId)) {
        db.telegramBotUsers = [...tgUsers, resolvedTelegramChatId].slice(-5000);
      }
    }
    if (resolvedMaxChatId && /^(?:(?:chat|user):)?-?\d+$/.test(resolvedMaxChatId)) {
      const strippedMax = resolvedMaxChatId.replace(/^(?:chat|user):/, '');
      const maxUsers = Array.isArray(db.maxBotUsers) ? db.maxBotUsers : [];
      if (!maxUsers.includes(strippedMax)) {
        db.maxBotUsers = [...maxUsers, strippedMax].slice(-5000);
      }
    }

    const orderNumber = `П-${1001 + db.orders.length}`;
    const createdIso = new Date().toISOString();
    const newOrder: OrderRecord = {
      id: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderNumber,
      createdAt: createdIso,
      statusUpdatedAt: createdIso,
      customerName: body.customerName.trim(),
      phone: body.phone.trim(),
      email: body.email?.trim() || '',
      deliveryType,
      city: 'Кандалакша',
      address: body.address.trim(),
      apartment: body.apartment?.trim() || '',
      deliveryDate: body.deliveryDate || '',
      deliveryDateIso: body.deliveryDateIso || '',
      deliverySlot: body.deliverySlot || liveSettings.deliverySlots[0] || '10:30 – 12:30',
      paymentMethod,
      cashChange: paymentMethod === 'cash' && typeof body.cashChange === 'string' ? body.cashChange.trim() : '',
      comment: body.comment?.trim() || '',
      consentAccepted: true,
      items: sanitizedItems,
      subtotal,
      deliveryFee,
      ...(discount > 0 ? { discount } : {}),
      total,
      status: 'Новый',
      trackingFinished: false,
      viewToken: crypto.randomBytes(16).toString('hex'),
      sourcePlatform: (body.sourcePlatform === 'telegram' || body.sourcePlatform === 'max' ? body.sourcePlatform : 'web'),
      customerTelegramChatId: resolvedTelegramChatId,
      customerMaxChatId: resolvedMaxChatId,
      customerUsername: typeof body.customerUsername === 'string' ? body.customerUsername.trim() : '',
    };

    db.orders.unshift(newOrder);
    saveStore(db);
    broadcastOrderUpdate(newOrder.id);

    // Also persist customer profile and delivery address on the server
    try {
      const cookies = parseCookies(req);
      let cookieClientId = verifySignedClientCookieValue(cookies[CUSTOMER_COOKIE_NAME]);
      if (!cookieClientId) {
        cookieClientId = `c_${crypto.randomBytes(12).toString('hex')}`;
        setCustomerClientCookie(req, res, cookieClientId);
      }
      const miniId =
        newOrder.sourcePlatform === 'telegram'
          ? newOrder.customerTelegramChatId
          : newOrder.sourcePlatform === 'max'
            ? newOrder.customerMaxChatId
            : undefined;
      const { lookupKeys } = resolveCustomerLookupKeys({
        platform: newOrder.sourcePlatform,
        miniAppUserId: miniId,
        visitorId: body.visitorId || req.headers['x-piknik-visitor-id'],
        cookieClientId,
      });
      upsertCustomerProfileRecord(lookupKeys, {
        customerName: newOrder.customerName,
        phone: newOrder.phone,
        ...(deliveryType === 'delivery'
          ? {
              address: newOrder.address,
              apartment: newOrder.apartment || '',
              upsertAddress: {
                address: newOrder.address,
                apartment: newOrder.apartment || '',
              },
            }
          : {}),
      });
    } catch {
      // Non-fatal customer profile save error
    }

    // Fire Telegram Bot notification asynchronously without delaying order confirmation
    void notifyNewOrder(newOrder);

    res.status(201).json(newOrder);
  });

  app.patch('/api/orders/:id', requireAdmin, async (req, res) => {
    const db = loadStore();
    const idx = db.orders.findIndex((o) => o.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Заказ не найден' });
      return;
    }
    const ALLOWED_STATUSES: OrderStatus[] = [
      'Новый',
      'Принят',
      'В сборке',
      'В доставке',
      'Доставляется',
      'Выполнен',
      'Завершён',
      'Отменён',
    ];
    const { status, total } = req.body as { status?: OrderStatus; total?: number };
    let changed = false;
    const nowIso = new Date().toISOString();
    const prevStatus = db.orders[idx].status;
    const prevTotal = db.orders[idx].total;
    if (status && ALLOWED_STATUSES.includes(status)) {
      db.orders[idx].status = status;
      db.orders[idx].statusUpdatedAt = nowIso;
      if (status === 'Выполнен' || status === 'Завершён') {
        db.orders[idx].trackingFinished = true;
        db.orders[idx].trackingFinishedAt = nowIso;
      }
      changed = true;
    }
    if (typeof total === 'number' && Number.isFinite(total) && total >= 0) {
      db.orders[idx].total = Math.round(total);
      db.orders[idx].statusUpdatedAt = nowIso;
      changed = true;
    }
    if (changed) {
      saveStore(db);
      broadcastOrderUpdate(db.orders[idx].id);
      await Promise.allSettled([
        syncTelegramOrderMessages(db.orders[idx]),
        syncVkOrderMessages(db.orders[idx]),
      ]);
      if (status && status !== prevStatus) {
        void notifyCustomerOrderStatusChange(db.orders[idx]);
        if (status === 'Отменён') {
          void sendMaxCancellationAlert(db.orders[idx], 'admin');
          void sendVkCancellationAlert(db.orders[idx], 'admin');
        }
      }
      if (typeof total === 'number' && Math.round(total) !== prevTotal) {
        void notifyCustomerPriceChange(db.orders[idx], prevTotal);
      }
    }
    res.json(sanitizePublicOrder(db.orders[idx]));
  });

  // Strict Kandalaksha-only Nominatim proxy (never returns other cities like Naberezhnye Chelny)
  app.get('/api/geocode/kandalaksha', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const lat = req.query.lat ? Number(req.query.lat) : null;
    const lng = req.query.lng ? Number(req.query.lng) : null;
    const apiKey = 'fa360888-bbc0-4d2b-beea-67af1a4a4780';

    try {
      if (lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng)) {
        const toRad = (deg: number) => (deg * Math.PI) / 180;
        const dLat = toRad(lat - 67.1566);
        const dLng = toRad(lng - 32.4113);
        const a =
          Math.sin(dLat / 2) ** 2 +
          Math.cos(toRad(67.1566)) * Math.cos(toRad(lat)) * Math.sin(dLng / 2) ** 2;
        const distanceKm = 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));

        if (distanceKm > 25) {
          res.json({
            outsideCity: true,
            results: [],
          });
          return;
        }

        const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${apiKey}&format=json&geocode=${lng},${lat}&results=1&lang=ru_RU`;
        const r = await fetch(url);
        if (!r.ok) {
          res.json({ results: [] });
          return;
        }
        const data = (await r.json()) as any;
        const member = data.response?.GeoObjectCollection?.featureMember?.[0];
        const geoObj = member?.GeoObject;
        const addressText = geoObj?.name || geoObj?.description || 'г. Кандалакша';
        const label = `г. Кандалакша, ${addressText}`.replace(/г\. Кандалакша,\s*г\. Кандалакша/, 'г. Кандалакша');
        res.json({
          outsideCity: false,
          results: [{ label, lat, lng }],
        });
        return;
      }

      if (!q) {
        res.json({ results: [] });
        return;
      }

      const fullQuery = `Кандалакша, ${q}`;
      const url = `https://geocode-maps.yandex.ru/1.x/?apikey=${apiKey}&format=json&geocode=${encodeURIComponent(fullQuery)}&results=6&lang=ru_RU`;
      const r = await fetch(url);
      if (!r.ok) {
        res.json({ results: [] });
        return;
      }
      const data = (await r.json()) as any;
      const members = data.response?.GeoObjectCollection?.featureMember || [];
      const results = members.map((m: any) => {
        const posStr = m.GeoObject?.Point?.pos || '';
        const [lon, latNum] = posStr.split(' ').map(Number);
        const name = m.GeoObject?.name || '';
        const desc = m.GeoObject?.description || '';
        const label = `г. Кандалакша, ${name}${desc ? `, ${desc}` : ''}`.replace(/Кандалакша,\s*Кандалакша/, 'Кандалакша');
        return {
          label,
          lat: latNum || 67.1566,
          lng: lon || 32.4113,
        };
      });

      res.json({ results });
    } catch {
      res.json({ results: [] });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Piknik51 server running on http://0.0.0.0:${PORT}`);
    startTelegramCallbackPoller();
    vkBotsLongPollRunner.start();
    startDailyTelegramReportScheduler();
    startMaxOrderReminderScheduler();
  });
}

startServer();
