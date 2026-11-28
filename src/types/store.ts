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
    timing: 'Ежедневно с 10:30 до 18:30 · на 3 дня вперёд',
    note: 'Доставка по г. Кандалакша — 200 ₽, бесплатно при заказе от 1 500 ₽.',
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

export function getNextThreeDeliveryDays(): Array<{
  value: string;
  label: string;
  subLabel: string;
  isToday: boolean;
  disabled: boolean;
}> {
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

  const results: Array<{
    value: string;
    label: string;
    subLabel: string;
    isToday: boolean;
    disabled: boolean;
  }> = [];

  // Base UTC noon of Moscow calendar date to step days safely without DST/timezone drift
  const baseNoonUtc = Date.UTC(msk.year, msk.month - 1, msk.day, 12, 0, 0);

  for (let offset = 0; offset < 3; offset++) {
    const d = new Date(baseNoonUtc + offset * 24 * 60 * 60 * 1000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const localIso = `${yyyy}-${mm}-${dd}`;
    const dateText = formatter.format(d);
    const prefix = offset === 0 ? 'Сегодня' : offset === 1 ? 'Завтра' : weekdayFmt.format(d);
    const isToday = offset === 0;
    results.push({
      value: localIso,
      label: `${prefix}, ${dateText}`,
      subLabel: dateText,
      isToday,
      disabled: isToday && msk.isAfter18,
    });
  }
  return results;
}

export function formatPrice(value: number): string {
  return `${new Intl.NumberFormat('ru-RU').format(value)} ₽`;
}
