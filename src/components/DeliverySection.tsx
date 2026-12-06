import { useEffect, useMemo, useState } from 'react';
import { MapPin, Phone, Clock, Sparkles } from 'lucide-react';
import {
  DEFAULT_STORE_SETTINGS,
  DeliveryOption,
  STORE_INFO,
  StoreSettings,
  formatPrice,
  phoneToTelHref,
  safeExternalHttpUrl,
} from '../types/store';

interface DeliverySectionProps {
  settings?: StoreSettings;
}

export function DeliverySection({ settings }: DeliverySectionProps) {
  const cfg = settings || DEFAULT_STORE_SETTINGS;
  const phoneHref = phoneToTelHref(cfg.phone);
  const vkUrl = safeExternalHttpUrl(cfg.vkUrl, DEFAULT_STORE_SETTINGS.vkUrl);

  const deliveryOptions = useMemo<DeliveryOption[]>(() => {
    const list: DeliveryOption[] = [];
    if (cfg.allowDelivery) {
      list.push({
        id: 'city',
        name: 'Доставка по городу',
        minOrder: cfg.minDeliveryOrder,
        deliveryFee: cfg.deliveryFee,
        freeFrom: cfg.freeDeliveryFrom,
        timing: cfg.deliveryHoursLabel,
        note: cfg.deliveryNote,
      });
    }
    if (cfg.allowPickup) {
      list.push({
        id: 'pickup',
        name:
          cfg.pickupDiscountPercent > 0
            ? `Самовывоз (−${cfg.pickupDiscountPercent}%)`
            : 'Самовывоз',
        minOrder: 0,
        deliveryFee: 0,
        freeFrom: 0,
        timing: cfg.workHoursLabel,
        note: cfg.pickupNote,
      });
    }
    return list;
  }, [cfg]);

  const [selectedOptionId, setSelectedOptionId] = useState<'city' | 'pickup'>(() =>
    cfg.allowDelivery ? 'city' : 'pickup',
  );

  useEffect(() => {
    if (!deliveryOptions.some((o) => o.id === selectedOptionId) && deliveryOptions[0]) {
      setSelectedOptionId(deliveryOptions[0].id);
    }
  }, [deliveryOptions, selectedOptionId]);

  const activeOption =
    deliveryOptions.find((z) => z.id === selectedOptionId) || deliveryOptions[0];

  const paymentSummary =
    cfg.allowCardPayment && cfg.allowCashPayment
      ? 'картой или наличными'
      : cfg.allowCardPayment
        ? 'картой при получении'
        : 'наличными при получении';

  return (
    <section
      id="delivery"
      className="bg-[#0C0D0D] text-white py-16 lg:py-24 border-t border-white/10"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
          {/* Left: Store Heritage & Locations */}
          <div id="about" className="lg:col-span-6 space-y-8">
            <div>
              <p className="text-xs font-semibold text-[#FACC15] tracking-wide mb-3">
                О магазине <span aria-hidden="true">·</span> Работаем в Кандалакше с 1995 года
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight leading-[1.15]">
                Свежие продукты без переплат и лишних посредников
              </h2>
              <p className="text-[15px] text-white/75 leading-relaxed mt-4 max-w-[54ch]">
                Магазин «Пикник» отбирает мясо и северную рыбу напрямую у проверенных хозяйств,
                белорусских производителей и мурманских промысловиков. Мы сами готовим фарш, лепим
                пельмени и маринуем шашлык небольшими партиями каждый день.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {STORE_INFO.addresses.map((addr) => (
                <div
                  key={addr.street}
                  className="p-5 rounded-xl bg-[#171918] border border-white/10"
                >
                  <div className="text-xs font-medium text-[#FACC15] mb-1.5">{addr.title}</div>
                  <div className="text-base font-semibold text-white">{addr.shortStreet}</div>
                  <div className="text-xs text-white/70 mt-2 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                    <span>{cfg.workHoursLabel}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 text-sm">
              <a
                href={phoneHref}
                className="inline-flex items-center gap-2 font-medium text-white hover:text-[#FACC15] transition-colors tabular-nums"
              >
                <Phone className="w-4 h-4 text-[#FACC15]" />
                <span>{cfg.phone}</span>
              </a>

              <a
                href={vkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#FACC15] font-medium hover:underline underline-offset-4"
              >
                ВКонтакте
              </a>
            </div>
          </div>

          {/* Right: Simple Delivery by City & Pickup */}
          <div className="lg:col-span-6 bg-[#171918] border border-white/10 rounded-2xl p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div>
                <h3 className="font-display text-2xl font-semibold text-white">
                  Условия доставки и самовывоза
                </h3>
                <p className="text-xs text-white/65 mt-1">
                  Доставка: {cfg.deliveryHoursLabel} · Самовывоз: {cfg.workHoursLabel}
                </p>
              </div>
              <MapPin className="w-5 h-5 text-[#FACC15] shrink-0" strokeWidth={1.75} />
            </div>

            {deliveryOptions.length > 1 && (
              <div className="grid grid-cols-2 gap-2.5 mb-6">
                {deliveryOptions.map((option) => {
                  const isSelected = option.id === activeOption.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setSelectedOptionId(option.id)}
                      className={`px-4 py-3 min-h-[46px] rounded-lg text-center text-sm font-medium transition-colors cursor-pointer border ${
                        isSelected
                          ? 'bg-[#FACC15] text-[#0C0D0D] border-[#FACC15] font-semibold'
                          : 'bg-[#0C0D0D] text-white/80 border-white/10 hover:border-[#FACC15]/45'
                      }`}
                    >
                      {option.name}
                    </button>
                  );
                })}
              </div>
            )}

            {activeOption && (
              <div className="bg-[#0C0D0D] border border-white/10 rounded-xl p-5 space-y-4 text-sm">
                <div className="text-white/85 leading-relaxed">{activeOption.note}</div>

                {activeOption.id === 'city' && !cfg.sundayDeliveryEnabled && (
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200/90 leading-relaxed">
                    <strong>Важно:</strong> в воскресенье курьерская доставка не работает — заказы на
                    доставку доставляются с понедельника. Самовывоз из магазинов в воскресенье
                    работает в обычном режиме.
                  </div>
                )}

                {activeOption.id === 'pickup' && (
                  <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200/90 leading-relaxed">
                    <strong>Работаем без выходных:</strong> самовывоз доступен ежедневно, включая
                    воскресенье ({cfg.workHoursLabel}).
                  </div>
                )}

                {activeOption.id === 'pickup' && cfg.pickupDiscountPercent > 0 && (
                  <div className="p-3 rounded-lg bg-[#FACC15]/10 border border-[#FACC15]/30 text-xs text-[#FACC15] leading-relaxed">
                    При выборе самовывоза действует скидка{' '}
                    <strong className="tabular-nums">{cfg.pickupDiscountPercent}%</strong> на сумму заказа.
                  </div>
                )}

                <div className="grid grid-cols-3 gap-4 pt-3 border-t border-white/10">
                  <div>
                    <div className="text-xs text-white/60">Мин. заказ</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5">
                      {activeOption.minOrder === 0 ? 'Любой' : formatPrice(activeOption.minOrder)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-white/60">Стоимость</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5">
                      {activeOption.deliveryFee === 0
                        ? 'Бесплатно'
                        : formatPrice(activeOption.deliveryFee)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-white/60">Бесплатно от</div>
                    <div className="text-base font-semibold text-[#FACC15] tabular-nums mt-0.5">
                      {activeOption.freeFrom === 0
                        ? 'Всегда'
                        : formatPrice(activeOption.freeFrom || cfg.freeDeliveryFrom)}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 text-xs text-white/70">
                  График {activeOption.id === 'city' ? 'доставки' : 'работы'}:{' '}
                  <span className="text-[#FACC15] font-semibold">{activeOption.timing}</span>
                </div>
              </div>
            )}

            {cfg.promoNote && (
              <div className="mt-4 p-3.5 rounded-xl bg-[#FACC15]/10 border border-[#FACC15]/30 flex items-start gap-2.5 text-xs text-[#FACC15] leading-relaxed">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{cfg.promoNote}</span>
              </div>
            )}

            <p className="text-xs text-white/70 mt-5 leading-relaxed">
              <span className="text-[#FACC15] font-semibold">Оплата при получении</span> —{' '}
              {paymentSummary}. Карта для выбора адреса или самовывоза сразу открывается при
              оформлении заказа.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
