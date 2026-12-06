import { useEffect, useState, FormEvent, useMemo, useRef } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  ShoppingBag,
  CreditCard,
  Banknote,
  Calendar,
  Clock,
  RotateCcw,
  AlertCircle,
  PauseCircle,
} from 'lucide-react';
import {
  CartItem,
  DEFAULT_STORE_SETTINGS,
  DELIVERY_TIME_SLOTS,
  Order,
  STORE_INFO,
  SavedAddress,
  StoreSettings,
  fetchServerCustomerProfile,
  formatPrice,
  formatQuantity,
  getCartItemUnitPrice,
  getMoscowTimeInfo,
  getNextDeliveryDays,
  getProductStep,
  getWholeFishAvgWeight,
  isWholeFishSizeProduct,
  loadSavedAddresses,
  mergeSavedAddresses,
  pluralizeRu,
  saveSavedAddressesList,
  saveServerCustomerProfile,
  upsertSavedAddress,
} from '../types/store';
import { getOrCreateVisitorId } from '../utils/analytics';
import { CONSENT_PAGE_CONTENT, CONSENT_PAGE_TITLE } from '../data/legalTexts';
import { ResilientImage } from './ResilientImage';
import { CheckoutMapPicker } from './CheckoutMapPicker';
import { OrderTrackerTimeline } from './OrderTrackerTimeline';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  settings?: StoreSettings;
  liveOrders?: Order[];
  finishingOrderId?: string | null;
  cancellingOrderId?: string | null;
  defaultCustomerName?: string;
  miniAppPlatform?: string;
  miniAppUserId?: string;
  miniAppUserHandle?: string;
  onUpdateQuantity: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: Order) => void;
  onRepeatOrder?: (order: Order) => void;
  onFinishTracking?: (orderId: string) => void;
  onCancelOrder?: (orderId: string) => void;
  onRefreshOrders?: () => void;
  onStartCheckout?: (subtotal: number, itemCount: number) => void;
}

const CUSTOMER_PROFILE_KEY = 'piknik51_customer_profile_v1';

interface SavedCustomerProfile {
  customerName: string;
  phone: string;
  address: string;
  apartment: string;
}

function loadSavedProfile(): SavedCustomerProfile {
  try {
    const raw = localStorage.getItem(CUSTOMER_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedCustomerProfile>;
      return {
        customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
        phone: typeof parsed.phone === 'string' && parsed.phone.trim() ? parsed.phone : '+7',
        address: typeof parsed.address === 'string' ? parsed.address : '',
        apartment: typeof parsed.apartment === 'string' ? parsed.apartment : '',
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { customerName: '', phone: '+7', address: '', apartment: '' };
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  settings,
  liveOrders = [],
  finishingOrderId = null,
  cancellingOrderId = null,
  defaultCustomerName = '',
  miniAppPlatform = '',
  miniAppUserId = '',
  miniAppUserHandle = '',
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
  onRepeatOrder,
  onFinishTracking,
  onCancelOrder,
  onRefreshOrders,
  onStartCheckout,
}: CartDrawerProps) {
  const cfg = settings || DEFAULT_STORE_SETTINGS;
  const timeSlots = cfg.deliverySlots.length > 0 ? cfg.deliverySlots : DELIVERY_TIME_SLOTS;

  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>(() =>
    cfg.allowDelivery ? 'delivery' : 'pickup',
  );
  const mskTime = getMoscowTimeInfo(cfg.orderCutoffTime);
  const days = useMemo(
    () =>
      getNextDeliveryDays(deliveryType, 4, {
        orderCutoffTime: cfg.orderCutoffTime,
        sundayDeliveryEnabled: cfg.sundayDeliveryEnabled,
      }),
    [
      deliveryType,
      mskTime.dateIso,
      mskTime.isAfterCutoff,
      cfg.orderCutoffTime,
      cfg.sundayDeliveryEnabled,
    ],
  );
  const initialProfile = loadSavedProfile();
  const firstAvailableDay = useMemo(() => days.find((d) => !d.disabled) || days[0], [days]);

  const [address, setAddress] = useState(initialProfile.address);
  const [apartment, setApartment] = useState(initialProfile.apartment);
  const [deliveryDate, setDeliveryDate] = useState(firstAvailableDay.value);
  const [deliverySlot, setDeliverySlot] = useState(timeSlots[0]);
  const [customerName, setCustomerName] = useState(
    initialProfile.customerName || defaultCustomerName,
  );
  const [phone, setPhone] = useState(initialProfile.phone);
  const [email, setEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'cash'>(() =>
    cfg.allowCardPayment ? 'card' : 'cash',
  );
  const [cashChange, setCashChange] = useState('');
  const [comment, setComment] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  useEffect(() => {
    if (deliveryType === 'delivery' && !cfg.allowDelivery && cfg.allowPickup) {
      setDeliveryType('pickup');
    } else if (deliveryType === 'pickup' && !cfg.allowPickup && cfg.allowDelivery) {
      setDeliveryType('delivery');
    }
  }, [deliveryType, cfg.allowDelivery, cfg.allowPickup]);

  useEffect(() => {
    if (paymentMethod === 'card' && !cfg.allowCardPayment && cfg.allowCashPayment) {
      setPaymentMethod('cash');
    } else if (paymentMethod === 'cash' && !cfg.allowCashPayment && cfg.allowCardPayment) {
      setPaymentMethod('card');
    }
  }, [paymentMethod, cfg.allowCardPayment, cfg.allowCashPayment]);

  useEffect(() => {
    if (!timeSlots.includes(deliverySlot)) {
      setDeliverySlot(timeSlots[0]);
    }
  }, [timeSlots, deliverySlot]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    let digits = val.replace(/\D/g, '');
    if (digits.startsWith('8')) {
      digits = '7' + digits.slice(1);
    } else if (digits.length > 0 && !digits.startsWith('7')) {
      digits = '7' + digits;
    }

    let formatted = '+7';
    if (digits.length > 1) {
      const d = digits.slice(1, 11);
      if (d.length > 0) formatted += ` (${d.slice(0, 3)}`;
      if (d.length > 3) formatted += `) ${d.slice(3, 6)}`;
      if (d.length > 6) formatted += `-${d.slice(6, 8)}`;
      if (d.length > 8) formatted += `-${d.slice(8, 10)}`;
    }
    setPhone(formatted);
  };

  useEffect(() => {
    try {
      const prev = loadSavedProfile();
      const isPickupAddr = STORE_INFO.addresses.some((a) => a.street === address);
      const next: SavedCustomerProfile = {
        customerName,
        phone,
        address: deliveryType === 'delivery' && !isPickupAddr ? address : prev.address,
        apartment: deliveryType === 'delivery' ? apartment : prev.apartment,
      };
      localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, [customerName, phone, address, apartment, deliveryType]);

  const [isConsentOpen, setIsConsentOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [savedAddressesVersion, setSavedAddressesVersion] = useState(0);
  const serverSyncDoneRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  const customerIdentity = useMemo(
    () => ({
      visitorId: getOrCreateVisitorId(),
      platform: miniAppPlatform || undefined,
      userId: miniAppUserId || undefined,
    }),
    [miniAppPlatform, miniAppUserId],
  );

  // Hydrate customer profile and saved addresses from server
  useEffect(() => {
    let active = true;
    void fetchServerCustomerProfile(customerIdentity).then((remote) => {
      if (!active || !remote) return;
      serverSyncDoneRef.current = true;

      if (remote.customerName) {
        setCustomerName((prev) => (prev.trim() ? prev : remote.customerName));
      }
      if (remote.phone && remote.phone !== '+7') {
        setPhone((prev) => (!prev.trim() || prev.trim() === '+7' ? remote.phone : prev));
      }
      if (remote.address) {
        setAddress((prev) => (prev.trim() ? prev : remote.address));
      }
      if (remote.apartment) {
        setApartment((prev) => (prev.trim() ? prev : remote.apartment));
      }

      const localAddrs = loadSavedAddresses();
      const merged = mergeSavedAddresses(remote.savedAddresses || [], localAddrs);
      if (merged.length > 0) {
        saveSavedAddressesList(merged);
        setSavedAddressesVersion((v) => v + 1);
      }

      // If local had addresses/fields not yet on server, sync them back
      const localProfile = loadSavedProfile();
      const needsUpload =
        merged.length > (remote.savedAddresses?.length || 0) ||
        (!remote.customerName && localProfile.customerName) ||
        ((!remote.phone || remote.phone === '+7') && localProfile.phone && localProfile.phone !== '+7') ||
        (!remote.address && localProfile.address);

      if (needsUpload) {
        void saveServerCustomerProfile(customerIdentity, {
          customerName: localProfile.customerName || remote.customerName,
          phone: localProfile.phone !== '+7' ? localProfile.phone : remote.phone,
          address: localProfile.address || remote.address,
          apartment: localProfile.apartment || remote.apartment,
          savedAddresses: merged,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [customerIdentity, isOpen]);

  // Debounced server sync when customer edits checkout profile fields
  useEffect(() => {
    if (!serverSyncDoneRef.current) return;
    const isPickupAddr = STORE_INFO.addresses.some((a) => a.street === address);
    const hasAnyValue =
      customerName.trim().length >= 2 ||
      phone.replace(/\D/g, '').length >= 11 ||
      (!isPickupAddr && deliveryType === 'delivery' && address.trim().length >= 3);
    if (!hasAnyValue) return;

    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      void saveServerCustomerProfile(customerIdentity, {
        ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
        ...(phone.replace(/\D/g, '').length >= 4 ? { phone: phone.trim() } : {}),
        ...(deliveryType === 'delivery' && !isPickupAddr && address.trim()
          ? { address: address.trim(), apartment: apartment.trim() }
          : {}),
      });
    }, 900);

    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [customerName, phone, address, apartment, deliveryType, customerIdentity]);

  const handleClose = () => {
    if (step === 'confirmed') {
      setStep('cart');
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConsentOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isConsentOpen, step, onClose]);

  useEffect(() => {
    if (items.length > 0 && step === 'confirmed') {
      setStep('cart');
    } else if (items.length === 0 && step === 'checkout') {
      setStep('cart');
    }
  }, [items.length, step]);

  useEffect(() => {
    if (defaultCustomerName && !customerName.trim()) {
      setCustomerName(defaultCustomerName);
    }
  }, [defaultCustomerName, customerName]);

  const todayDayObj = days.find((d) => d.isToday);
  const todayIsSunday = todayDayObj?.isSunday ?? false;
  const isSaturdayAfterCutoff = Boolean(
    !cfg.sundayDeliveryEnabled &&
      todayDayObj &&
      !todayIsSunday &&
      new Date(todayDayObj.value + 'T12:00:00Z').getUTCDay() === 6 &&
      mskTime.isAfterCutoff,
  );

  const prevDeliveryTypeRef = useRef<'delivery' | 'pickup'>(deliveryType);
  useEffect(() => {
    if (!isOpen) {
      prevDeliveryTypeRef.current = deliveryType;
      return;
    }
    const switchedToPickup =
      prevDeliveryTypeRef.current !== 'pickup' && deliveryType === 'pickup';
    prevDeliveryTypeRef.current = deliveryType;

    const currentDay = days.find((d) => d.value === deliveryDate);
    if (
      !currentDay ||
      currentDay.disabled ||
      (switchedToPickup && todayDayObj?.isSunday && !todayDayObj.disabled)
    ) {
      setDeliveryDate(firstAvailableDay.value);
    }
  }, [isOpen, deliveryType, days, deliveryDate, firstAvailableDay.value, todayDayObj]);

  if (!isOpen) return null;

  const subtotal = Math.round(
    items.reduce((sum, item) => sum + getCartItemUnitPrice(item) * item.quantity, 0),
  );
  const isPickup = deliveryType === 'pickup';
  const meetsMinOrder = isPickup || subtotal >= cfg.minDeliveryOrder;
  const deliveryFee =
    isPickup || cfg.freeDeliveryFrom === 0 || subtotal >= cfg.freeDeliveryFrom
      ? 0
      : cfg.deliveryFee;
  const discount =
    isPickup && cfg.pickupDiscountPercent > 0
      ? Math.round((subtotal * cfg.pickupDiscountPercent) / 100)
      : 0;
  const total = Math.max(0, subtotal - discount + deliveryFee);
  const remainingForMin = Math.max(0, cfg.minDeliveryOrder - subtotal);
  const remainingForFree =
    cfg.freeDeliveryFrom > 0 ? Math.max(0, cfg.freeDeliveryFrom - subtotal) : 0;

  const handleCheckoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (cfg.ordersPaused) {
      setFormError(cfg.ordersPausedReason);
      return;
    }
    if (!address.trim()) {
      setFormError('Укажите адрес доставки на карте Кандалакши или выберите пункт самовывоза.');
      return;
    }
    if (!customerName.trim()) {
      setFormError('Укажите ФИО получателя.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 11) {
      setFormError('Введите корректный номер телефона (например, +7 (911) 000-00-00).');
      return;
    }
    if (!consentAccepted) {
      setFormError('Необходимо отметить согласие на обработку персональных данных.');
      return;
    }

    const selectedDayObj = days.find((d) => d.value === deliveryDate) || days[0];
    if (deliveryType === 'delivery' && selectedDayObj.isSunday && !cfg.sundayDeliveryEnabled) {
      setFormError(
        'По воскресеньям доставка не осуществляется (выходной). Выберите доставку на понедельник или переключитесь на «Самовывоз» — в воскресенье самовывоз работает!',
      );
      return;
    }

    const normalizedAddress =
      deliveryType === 'delivery' && !address.toLowerCase().includes('кандалакша')
        ? `г. Кандалакша, ${address.trim()}`
        : address.trim();

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          deliveryType,
          city: 'Кандалакша',
          address: normalizedAddress,
          apartment: apartment.trim(),
          deliveryDate: selectedDayObj.label,
          deliveryDateIso: selectedDayObj.value,
          deliverySlot,
          paymentMethod,
          cashChange: paymentMethod === 'cash' ? cashChange.trim() : '',
          comment: comment.trim(),
          consentAccepted: true,
          items: items.map((i) => ({
            productId: i.product.id,
            name: i.product.name,
            price: getCartItemUnitPrice(i),
            unit: i.product.unit,
            quantity: i.quantity,
            image: i.product.image,
            ...(i.variantId ? { variantId: i.variantId, variantLabel: i.variantLabel } : {}),
          })),
          subtotal,
          discount,
          deliveryFee,
          total,
          sourcePlatform: miniAppPlatform || 'web',
          visitorId: customerIdentity.visitorId || undefined,
          customerTelegramChatId: miniAppPlatform === 'telegram' ? miniAppUserId : undefined,
          customerMaxChatId: miniAppPlatform === 'max' ? miniAppUserId : undefined,
          customerUsername: miniAppUserHandle || undefined,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        setFormError(errData.error || 'Не удалось оформить заказ. Попробуйте ещё раз.');
        setSubmitting(false);
        return;
      }

      const createdOrder = (await res.json()) as Order;
      if (deliveryType === 'delivery') {
        const nextSaved = upsertSavedAddress({
          address: normalizedAddress,
          apartment: apartment.trim(),
        });
        setSavedAddressesVersion((v) => v + 1);
        void saveServerCustomerProfile(customerIdentity, {
          customerName: customerName.trim(),
          phone: phone.trim(),
          address: normalizedAddress,
          apartment: apartment.trim(),
          savedAddresses: nextSaved,
        });
      } else {
        void saveServerCustomerProfile(customerIdentity, {
          customerName: customerName.trim(),
          phone: phone.trim(),
        });
      }
      setConfirmedOrder(createdOrder);
      onOrderCreated(createdOrder);
      onClearCart();
      setStep('confirmed');
    } catch {
      setFormError('Ошибка соединения с сервером. Попробуйте ещё раз.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="Корзина и оформление заказа"
        onClick={handleClose}
      >
        <div
          className={`bg-[#121313] text-white w-full ${
            step === 'checkout' ? 'max-w-xl' : 'max-w-lg'
          } h-full flex flex-col border-l border-white/15 shadow-2xl transition-all`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-2 sm:gap-4 bg-[#0C0D0D]">
            <h2 className="font-display text-lg sm:text-xl font-semibold text-white truncate">
              {step === 'cart' && 'Корзина'}
              {step === 'checkout' && 'Оформление заказа'}
              {step === 'confirmed' && 'Заказ оформлен'}
            </h2>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {step === 'cart' && items.length > 0 && (
                <button
                  type="button"
                  onClick={onClearCart}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[36px] rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/75 hover:text-red-400 hover:border-red-400/50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden xs:inline sm:inline">Очистить корзину</span>
                  <span className="sm:hidden">Очистить</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                aria-label="Закрыть корзину"
                className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
            {step === 'confirmed' && confirmedOrder ? (
              (() => {
                const liveConfirmedOrder =
                  liveOrders.find((o) => o.id === confirmedOrder.id) || confirmedOrder;
                return (
              <div className="py-4 space-y-4">
                <div className="flex items-center gap-3 text-[#FACC15]">
                  <CheckCircle2 className="w-8 h-8 shrink-0" strokeWidth={1.75} />
                  <div>
                    <div className="text-lg font-semibold text-white tabular-nums">
                      Заказ {liveConfirmedOrder.orderNumber} принят
                    </div>
                    <div className="text-xs text-white/65">
                      Сохранён в вашей истории заказов · статус обновляется автоматически
                    </div>
                  </div>
                </div>

                <OrderTrackerTimeline
                  order={liveConfirmedOrder}
                  finishing={finishingOrderId === liveConfirmedOrder.id}
                  cancelling={cancellingOrderId === liveConfirmedOrder.id}
                  onFinishTracking={onFinishTracking}
                  onCancelOrder={onCancelOrder}
                  onRefresh={onRefreshOrders}
                />

                <div className="bg-[#171918] border border-white/10 rounded-xl p-4 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="text-white/60">Получатель</span>
                    <span className="font-medium text-white text-right">
                      {liveConfirmedOrder.customerName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/60">Телефон</span>
                    <span className="font-medium text-white tabular-nums">
                      {liveConfirmedOrder.phone}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/60">
                      {liveConfirmedOrder.deliveryType === 'pickup' ? 'Самовывоз' : 'Адрес'}
                    </span>
                    <span className="font-medium text-white text-right">
                      {liveConfirmedOrder.address}
                      {liveConfirmedOrder.apartment ? `, ${liveConfirmedOrder.apartment}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/60">Дата и время</span>
                    <span className="font-medium text-white text-right tabular-nums">
                      {liveConfirmedOrder.deliveryDate} · {liveConfirmedOrder.deliverySlot}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-white/60">Оплата</span>
                    <span className="font-medium text-[#FACC15]">
                      {liveConfirmedOrder.paymentMethod === 'card'
                        ? 'Картой при получении'
                        : `Наличными при получении${liveConfirmedOrder.cashChange ? ` (сдача с ${liveConfirmedOrder.cashChange})` : ''}`}
                    </span>
                  </div>

                  <div className="pt-2.5 border-t border-white/10 space-y-1.5 text-xs text-white/75">
                    {liveConfirmedOrder.items.map((it) => (
                      <div
                        key={`${it.productId}_${it.variantId || 'base'}`}
                        className="flex justify-between gap-2"
                      >
                        <span>
                          {it.name}
                          {it.variantLabel ? ` (${it.variantLabel})` : ''} ×{' '}
                          {formatQuantity(it.quantity, it.unit)}
                        </span>
                        <span className="tabular-nums font-medium text-white">
                          {formatPrice(Math.round(it.price * it.quantity))}
                        </span>
                      </div>
                    ))}
                  </div>

                  {typeof liveConfirmedOrder.discount === 'number' && liveConfirmedOrder.discount > 0 && (
                    <div className="pt-2 border-t border-white/10 flex justify-between text-xs text-emerald-400">
                      <span>Скидка за самовывоз</span>
                      <span className="tabular-nums font-semibold">
                        −{formatPrice(liveConfirmedOrder.discount)}
                      </span>
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-white/10 flex justify-between items-baseline">
                    <span className="font-semibold text-white">Итого</span>
                    <span className="text-lg font-semibold text-[#FACC15] tabular-nums">
                      {formatPrice(liveConfirmedOrder.total)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full h-11 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
                >
                  Вернуться в магазин
                </button>
              </div>
                );
              })()
            ) : items.length === 0 ? (
              <div className="space-y-6 py-4">
                <div className="flex flex-col items-center justify-center text-center py-6 px-4 rounded-2xl border border-white/10 bg-[#171918]">
                  <ShoppingBag className="w-9 h-9 text-[#FACC15]/75 mb-2.5" strokeWidth={1.5} />
                  <p className="text-base font-medium text-white">Корзина пока пуста</p>
                  <p className="text-xs sm:text-sm text-white/65 mt-1 max-w-[280px]">
                    Добавьте свежее мясо, северную рыбу или пельмени из каталога
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-4 px-5 py-2.5 min-h-[40px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs sm:text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
                  >
                    Перейти в каталог
                  </button>
                </div>

                {liveOrders.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white">История заказов</h3>
                      <span className="text-xs text-white/55 tabular-nums">
                        Всего: {liveOrders.length}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {liveOrders.map((order) => {
                        const createdLabel = new Intl.DateTimeFormat('ru-RU', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(order.createdAt));

                        return (
                          <div
                            key={order.id}
                            className="border border-white/10 rounded-xl p-4 bg-[#171918] space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs sm:text-sm font-semibold text-white tabular-nums">
                                Заказ {order.orderNumber}{' '}
                                <span className="font-normal text-white/55">· {createdLabel}</span>
                              </div>
                              <span className="text-xs font-semibold text-[#FACC15]">
                                {order.status}
                              </span>
                            </div>

                            {!order.trackingFinished && (
                              <OrderTrackerTimeline
                                order={order}
                                compact
                                finishing={finishingOrderId === order.id}
                                cancelling={cancellingOrderId === order.id}
                                onFinishTracking={onFinishTracking}
                                onCancelOrder={onCancelOrder}
                                onRefresh={onRefreshOrders}
                              />
                            )}

                            <div className="text-xs text-white/65 space-y-0.5">
                              <div>
                                {order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка'}:{' '}
                                <span className="text-white">{order.address}</span>
                                {order.apartment ? `, ${order.apartment}` : ''}
                              </div>
                              <div>
                                Слот:{' '}
                                <span className="text-white tabular-nums">
                                  {order.deliveryDate} · {order.deliverySlot}
                                </span>{' '}
                                <span aria-hidden="true">·</span> Оплата:{' '}
                                <span className="text-white">
                                  {order.paymentMethod === 'card'
                                    ? 'Картой'
                                    : `Наличными${order.cashChange ? ` (сдача с ${order.cashChange})` : ''}`}
                                </span>
                              </div>
                            </div>

                            <ul className="pt-2 border-t border-white/10 space-y-1 text-xs text-white/80">
                              {order.items.map((item) => (
                                <li
                                  key={`${item.productId}_${item.variantId || 'base'}`}
                                  className="flex justify-between gap-2"
                                >
                                  <span>
                                    {item.name}
                                    {item.variantLabel ? ` (${item.variantLabel})` : ''} ×{' '}
                                    {formatQuantity(item.quantity, item.unit)}
                                  </span>
                                  <span className="tabular-nums font-medium text-white shrink-0">
                                    {formatPrice(Math.round(item.price * item.quantity))}
                                  </span>
                                </li>
                              ))}
                            </ul>

                            <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
                              <div className="text-sm font-semibold text-[#FACC15] tabular-nums">
                                Итого: {formatPrice(order.total)}
                              </div>
                              {onRepeatOrder && (
                                <button
                                  type="button"
                                  onClick={() => onRepeatOrder(order)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Повторить</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : step === 'cart' ? (
              <div className="space-y-4">
                {cfg.ordersPaused && (
                  <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2.5">
                    <PauseCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>{cfg.ordersPausedReason}</span>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-[#171918] border border-white/10">
                  <div className="flex items-center justify-between text-xs font-medium text-white mb-2">
                    {remainingForMin > 0 && cfg.allowDelivery ? (
                      <span>
                        До мин. доставки ({formatPrice(cfg.minDeliveryOrder)}) осталось{' '}
                        <strong className="tabular-nums text-[#FACC15]">
                          {formatPrice(remainingForMin)}
                        </strong>
                      </span>
                    ) : remainingForFree > 0 && cfg.allowDelivery ? (
                      <span>
                        До бесплатной доставки ({formatPrice(cfg.freeDeliveryFrom)}) осталось{' '}
                        <strong className="tabular-nums text-[#FACC15]">
                          {formatPrice(remainingForFree)}
                        </strong>
                      </span>
                    ) : (
                      <span className="text-[#FACC15] font-semibold">
                        {cfg.allowDelivery
                          ? 'Доступна бесплатная доставка по городу'
                          : 'Доступен самовывоз из магазина'}
                      </span>
                    )}
                    {cfg.freeDeliveryFrom > 0 && (
                      <span className="text-white/60 tabular-nums">
                        {Math.min(100, Math.round((subtotal / cfg.freeDeliveryFrom) * 100))}%
                      </span>
                    )}
                  </div>
                  {cfg.freeDeliveryFrom > 0 && (
                    <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#FACC15] transition-all duration-300"
                        style={{
                          width: `${Math.min(100, (subtotal / cfg.freeDeliveryFrom) * 100)}%`,
                        }}
                      />
                    </div>
                  )}
                  <p className="text-[11px] text-white/60 mt-2">
                    {cfg.allowDelivery && (
                      <>
                        Доставка по городу —{' '}
                        {cfg.deliveryFee === 0 ? 'бесплатно' : formatPrice(cfg.deliveryFee)}
                        {cfg.freeDeliveryFrom > 0
                          ? ` (бесплатно от ${formatPrice(cfg.freeDeliveryFrom)})`
                          : ''}
                      </>
                    )}
                    {cfg.allowDelivery && cfg.allowPickup ? ' · ' : ''}
                    {cfg.allowPickup && (
                      <>
                        Самовывоз от любой суммы
                        {cfg.pickupDiscountPercent > 0
                          ? ` (скидка ${cfg.pickupDiscountPercent}%)`
                          : ''}
                      </>
                    )}
                  </p>
                </div>

                <ul className="divide-y divide-white/10">
                  {items.map((item) => {
                    const isWholeFish = isWholeFishSizeProduct(item.product);
                    const matchedVariant = item.variantId
                      ? item.product.variants?.find((v) => v.id === item.variantId)
                      : undefined;
                    const fishAvgWeight = isWholeFish
                      ? getWholeFishAvgWeight(
                          matchedVariant || {
                            id: item.variantId || '',
                            label: item.variantLabel || '',
                          },
                        )
                      : 1;
                    const fishCount = isWholeFish
                      ? Math.max(1, Math.round(item.quantity / fishAvgWeight))
                      : 0;
                    const qtyStep = isWholeFish ? fishAvgWeight : getProductStep(item.product);
                    const unitPrice = getCartItemUnitPrice(item);
                    return (
                      <li key={item.key} className="py-4 flex gap-3.5">
                        <div className="w-16 h-16 rounded-lg bg-[#0C0D0D] overflow-hidden shrink-0 border border-white/10">
                          <ResilientImage
                            src={item.product.image}
                            alt={item.product.name}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-white leading-snug truncate">
                                {item.product.name}
                              </h3>
                              {item.variantLabel && (
                                <span className="inline-block text-[11px] font-medium text-[#FACC15] mt-0.5">
                                  {isWholeFish ? `Размер: ${item.variantLabel}` : `Вариант: ${item.variantLabel}`}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.key)}
                              aria-label={`Удалить ${item.product.name}`}
                              className="p-1 text-white/50 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="text-xs text-white/60 mt-0.5 tabular-nums">
                            {formatPrice(unitPrice)} / {item.product.unit}
                            {isWholeFish ? ` · точный вес при сборке` : ''}
                          </div>

                          <div className="flex items-center justify-between mt-3">
                            <div className="inline-flex items-center border border-white/15 rounded-lg bg-[#171918]">
                              <button
                                type="button"
                                onClick={() => onUpdateQuantity(item.key, -qtyStep)}
                                aria-label="Уменьшить количество"
                                className="w-8 h-8 flex items-center justify-center text-white hover:text-[#FACC15] rounded-l-lg cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="min-w-[52px] px-1.5 text-center text-xs font-semibold tabular-nums text-white">
                                {isWholeFish
                                  ? `${fishCount} ${pluralizeRu(fishCount, 'рыбина', 'рыбины', 'рыбин')} (~${formatQuantity(item.quantity, 'кг')})`
                                  : formatQuantity(item.quantity, item.product.unit)}
                              </span>
                              <button
                                type="button"
                                onClick={() => onUpdateQuantity(item.key, qtyStep)}
                                aria-label="Увеличить количество"
                                className="w-8 h-8 flex items-center justify-center text-white hover:text-[#FACC15] rounded-r-lg cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <span className="text-sm font-semibold text-[#FACC15] tabular-nums">
                              {isWholeFish ? '~' : ''}
                              {formatPrice(Math.round(unitPrice * item.quantity))}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              /* Checkout Form with map immediately visible at top */
              <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-5">
                {cfg.ordersPaused && (
                  <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2.5">
                    <PauseCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-amber-300">Приём заказов на паузе</div>
                      <div className="mt-0.5">{cfg.ordersPausedReason}</div>
                    </div>
                  </div>
                )}

                <CheckoutMapPicker
                  deliveryType={deliveryType}
                  address={address}
                  apartment={apartment}
                  savedAddressesVersion={savedAddressesVersion}
                  allowDelivery={cfg.allowDelivery}
                  allowPickup={cfg.allowPickup}
                  pickupDiscountPercent={cfg.pickupDiscountPercent}
                  workHoursLabel={cfg.workHoursLabel}
                  onChangeDeliveryType={setDeliveryType}
                  onChangeAddress={(val) => {
                    setAddress(val);
                    setFormError('');
                  }}
                  onChangeApartment={setApartment}
                  onSavedAddressesChange={(next: SavedAddress[]) => {
                    void saveServerCustomerProfile(customerIdentity, {
                      savedAddresses: next,
                      replaceAddresses: true,
                    });
                  }}
                />

                {!meetsMinOrder && (
                  <div className="p-3 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/40 text-xs text-[#FACC15]">
                    Минимальная сумма доставки —{' '}
                    <strong className="tabular-nums">{formatPrice(cfg.minDeliveryOrder)}</strong>.
                    Добавьте товары{cfg.allowPickup ? ' или переключитесь на «Самовывоз» на карте выше.' : '.'}
                  </div>
                )}

                {/* Delivery Day (up to 4 days ahead) */}
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-white/75">
                    <Calendar className="w-3.5 h-3.5 text-[#FACC15]" />
                    <span>День {isPickup ? 'получения' : 'доставки'}</span>
                  </span>

                  {!isPickup && !cfg.sundayDeliveryEnabled && todayIsSunday && (
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 leading-relaxed flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-2">
                        <div>
                          <div className="font-semibold text-amber-300">Сегодня воскресенье — курьерской доставки нет</div>
                          <div className="text-[11px] text-amber-200/90 mt-0.5">
                            Доставка работает Пн–Сб, а <strong className="text-white">самовывоз в воскресенье работает</strong> ({cfg.workStartTime}–{cfg.workEndTime}). Выберите доставку на понедельник или заберите заказ сегодня самовывозом.
                          </div>
                        </div>
                        {cfg.allowPickup && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryType('pickup');
                              setFormError('');
                            }}
                            className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-[11px] font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
                          >
                            Оформить самовывоз на сегодня
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!isPickup && !todayIsSunday && isSaturdayAfterCutoff && (
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 leading-relaxed flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-2">
                        <div>
                          <div className="font-semibold text-amber-300">Приём заказов на сегодня завершён</div>
                          <div className="text-[11px] text-amber-200/90 mt-0.5">
                            В воскресенье доставки нет (выходной), ближайшая доставка — в <strong>понедельник</strong> ({cfg.workStartTime}–{cfg.workEndTime}). Зато завтра в воскресенье работает <strong className="text-white">самовывоз</strong>.
                          </div>
                        </div>
                        {cfg.allowPickup && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryType('pickup');
                              setFormError('');
                            }}
                            className="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-[11px] font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
                          >
                            Выбрать самовывоз на воскресенье
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {mskTime.isAfterCutoff && !todayIsSunday && (isPickup || !isSaturdayAfterCutoff) && (
                    <div className="p-2.5 rounded-lg bg-[#FACC15]/10 border border-[#FACC15]/35 text-[11px] text-[#FACC15] leading-relaxed">
                      После {cfg.orderCutoffTime} МСК приём заказов на сегодня завершён — выберите дату на завтра или другой день.
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {days.map((day) => {
                      const active = deliveryDate === day.value;
                      return (
                        <button
                          key={day.value}
                          type="button"
                          disabled={day.disabled}
                          onClick={() => {
                            if (day.disabled) {
                              if (day.isSunday && !isPickup && !cfg.sundayDeliveryEnabled) {
                                setFormError(
                                  'По воскресеньям доставка не осуществляется (выходной). Выберите доставку на понедельник или переключитесь на «Самовывоз» — в воскресенье самовывоз работает!',
                                );
                              } else if (day.isToday && mskTime.isAfterCutoff) {
                                setFormError(
                                  `После ${cfg.orderCutoffTime} МСК приём заказов на сегодня завершён. Выберите другой день.`,
                                );
                              }
                              return;
                            }
                            setDeliveryDate(day.value);
                            setFormError('');
                          }}
                          className={`px-2 py-2.5 rounded-lg border text-xs font-medium text-center transition-colors ${
                            day.disabled
                              ? 'border-white/10 bg-[#121313] text-white/30 cursor-not-allowed opacity-65'
                              : active
                                ? 'border-[#FACC15] bg-[#FACC15] text-[#0C0D0D] font-semibold cursor-pointer'
                                : 'border-white/15 bg-[#171918] text-white/80 hover:border-white/30 cursor-pointer'
                          }`}
                        >
                          <div className="truncate font-semibold">{day.label.split(',')[0]}</div>
                          <div
                            className={`text-[10px] sm:text-[11px] mt-0.5 tabular-nums ${
                              day.disabled
                                ? day.isSunday && !isPickup
                                  ? 'text-amber-400/90 font-medium'
                                  : 'text-white/30'
                                : active
                                  ? 'text-[#0C0D0D]/80'
                                  : 'text-white/55'
                            }`}
                          >
                            {day.subLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-[11px] text-white/55 flex items-center gap-1.5 pt-0.5">
                    <Clock className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                    <span>
                      {isPickup
                        ? `График самовывоза: ${cfg.workHoursLabel} (включая воскресенье)`
                        : `График доставки: ${cfg.deliveryHoursLabel}`}
                    </span>
                  </div>
                </div>

                {/* Delivery Time Slot */}
                <div>
                  <span className="flex items-center gap-1.5 text-xs font-medium text-white/75 mb-2">
                    <Clock className="w-3.5 h-3.5 text-[#FACC15]" />
                    <span>
                      Интервал времени (с {cfg.workStartTime} до {cfg.workEndTime})
                    </span>
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {timeSlots.map((slot) => {
                      const active = deliverySlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setDeliverySlot(slot)}
                          className={`h-10 px-3 rounded-lg border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                            active
                              ? 'border-[#FACC15] bg-[#FACC15] text-[#0C0D0D] font-semibold'
                              : 'border-white/15 bg-[#171918] text-white hover:border-white/30'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Customer Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="customer-name"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      ФИО
                    </label>
                    <input
                      id="customer-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Иванов Алексей"
                      className="w-full h-11 px-3.5 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FACC15]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="customer-phone"
                      className="block text-xs font-medium text-white/75 mb-1.5"
                    >
                      Контактный телефон
                    </label>
                    <input
                      id="customer-phone"
                      type="tel"
                      required
                      value={phone}
                      onFocus={() => {
                        if (!phone.trim()) setPhone('+7');
                      }}
                      onChange={handlePhoneChange}
                      placeholder="+7 (911) 000-00-00"
                      className="w-full h-11 px-3.5 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/40 tabular-nums focus:outline-none focus:border-[#FACC15]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="customer-email"
                    className="block text-xs font-medium text-white/75 mb-1.5"
                  >
                    Электронная почта (по желанию)
                  </label>
                  <input
                    id="customer-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.ru"
                    className="w-full h-11 px-3.5 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FACC15]"
                  />
                </div>

                {/* Payment Methods: Strictly Card or Cash upon receipt */}
                <div>
                  <span className="block text-xs font-medium text-white/75 mb-2">
                    Оплата при получении
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {cfg.allowCardPayment && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('card')}
                        className={`h-11 px-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          paymentMethod === 'card'
                            ? 'border-[#FACC15] bg-[#FACC15] text-[#0C0D0D] font-semibold'
                            : 'border-white/15 bg-[#171918] text-white hover:border-white/30'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 shrink-0" />
                        <span>Картой при получении</span>
                      </button>
                    )}
                    {cfg.allowCashPayment && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cash')}
                        className={`h-11 px-3 rounded-lg border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          paymentMethod === 'cash'
                            ? 'border-[#FACC15] bg-[#FACC15] text-[#0C0D0D] font-semibold'
                            : 'border-white/15 bg-[#171918] text-white hover:border-white/30'
                        }`}
                      >
                        <Banknote className="w-4 h-4 shrink-0" />
                        <span>Наличными при получении</span>
                      </button>
                    )}
                  </div>
                  {paymentMethod === 'cash' && (
                    <div className="mt-3 p-3 rounded-xl border border-white/15 bg-[#171918] space-y-1.5 animate-fadeIn">
                      <label
                        htmlFor="cash-change"
                        className="block text-xs font-medium text-white/80"
                      >
                        Сдача с какой суммы требуется? (необязательно)
                      </label>
                      <input
                        id="cash-change"
                        type="text"
                        value={cashChange}
                        onChange={(e) => setCashChange(e.target.value)}
                        placeholder="Напр. 2000 или без сдачи"
                        className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs sm:text-sm text-white placeholder:text-white/40 tabular-nums focus:outline-none focus:border-[#FACC15]"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="customer-comment"
                    className="block text-xs font-medium text-white/75 mb-1.5"
                  >
                    Комментарий (по желанию)
                  </label>
                  <textarea
                    id="customer-comment"
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Пожелания по заказу или домофон"
                    className="w-full p-3 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FACC15]"
                  />
                </div>

                {/* Required Consent Checkbox with link to exclusive Consent Page */}
                <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-white/30 accent-[#FACC15] cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-white/75 leading-relaxed">
                    Я даю{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setIsConsentOpen(true);
                      }}
                      className="text-[#FACC15] font-semibold underline underline-offset-2 hover:text-white cursor-pointer"
                    >
                      согласие на обработку персональных данных
                    </button>{' '}
                    для оформления и доставки заказа.
                  </span>
                </label>

                {formError && (
                  <p className="text-xs text-red-400 font-medium" role="alert">
                    {formError}
                  </p>
                )}
              </form>
            )}
          </div>

          {/* Footer */}
          {items.length > 0 && step !== 'confirmed' && (
            <div className="px-4 sm:px-6 py-4 border-t border-white/10 bg-[#0C0D0D] space-y-3">
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-white/70">
                  <span>Позиций в корзине ({items.length})</span>
                  <span className="tabular-nums text-white">{formatPrice(subtotal)}</span>
                </div>
                {step === 'checkout' && discount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Скидка за самовывоз (−{cfg.pickupDiscountPercent}%)</span>
                    <span className="tabular-nums font-medium">−{formatPrice(discount)}</span>
                  </div>
                )}
                {step === 'checkout' && (
                  <div className="flex justify-between text-white/70">
                    <span>{isPickup ? 'Самовывоз' : 'Доставка'}</span>
                    <span className="tabular-nums text-white">
                      {deliveryFee === 0 ? 'Бесплатно' : formatPrice(deliveryFee)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-base font-semibold text-white pt-1">
                  <span>Итого</span>
                  <span className="tabular-nums text-[#FACC15]">
                    {formatPrice(step === 'checkout' ? total : subtotal)}
                  </span>
                </div>
              </div>

              {step === 'cart' ? (
                <button
                  type="button"
                  onClick={() => {
                    onStartCheckout?.(subtotal, items.length);
                    setStep('checkout');
                  }}
                  className="w-full h-11 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
                >
                  Перейти к оформлению
                </button>
              ) : (
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep('cart')}
                    className="h-11 px-4 rounded-lg border border-white/15 bg-[#171918] text-sm font-medium text-white hover:border-white/30 transition-colors cursor-pointer"
                  >
                    Назад
                  </button>
                  <button
                    type="submit"
                    form="checkout-form"
                    disabled={cfg.ordersPaused || !meetsMinOrder || submitting}
                    className="flex-1 h-11 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {cfg.ordersPaused
                      ? 'Приём на паузе'
                      : submitting
                        ? 'Оформляем...'
                        : 'Оформить заказ'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Exclusive Consent Page — ONLY reachable from Checkout */}
      {isConsentOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="consent-modal-title"
          onClick={() => setIsConsentOpen(false)}
        >
          <div
            className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-xl w-full max-h-[85vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
              <h2
                id="consent-modal-title"
                className="font-display text-lg font-semibold text-[#FACC15]"
              >
                {CONSENT_PAGE_TITLE}
              </h2>
              <button
                type="button"
                onClick={() => setIsConsentOpen(false)}
                aria-label="Закрыть документ"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-sm text-white/80 leading-relaxed">
              <p className="font-medium text-white">{CONSENT_PAGE_CONTENT.intro}</p>

              <ul className="list-disc pl-5 space-y-1">
                {CONSENT_PAGE_CONTENT.fields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>

              <div>
                <p className="font-semibold text-[#FACC15] mb-1.5">
                  {CONSENT_PAGE_CONTENT.purposesTitle}
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  {CONSENT_PAGE_CONTENT.purposes.map((purpose) => (
                    <li key={purpose}>{purpose}</li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="font-semibold text-[#FACC15] mb-1.5">
                  {CONSENT_PAGE_CONTENT.revocationTitle}
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  {CONSENT_PAGE_CONTENT.revocationMethods.map((method) => (
                    <li key={method}>{method}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-white/10 bg-[#0C0D0D] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setConsentAccepted(true);
                  setIsConsentOpen(false);
                }}
                className="px-5 py-2.5 min-h-[40px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
              >
                Принять и закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
