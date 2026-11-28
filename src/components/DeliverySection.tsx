import { useState } from 'react';
import { MapPin, Phone, Clock } from 'lucide-react';
import { DELIVERY_OPTIONS, STORE_INFO, formatPrice } from '../types/store';

export function DeliverySection() {
  const [selectedOptionId, setSelectedOptionId] = useState<'city' | 'pickup'>('city');
  const activeOption =
    DELIVERY_OPTIONS.find((z) => z.id === selectedOptionId) || DELIVERY_OPTIONS[0];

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
                    <span>{addr.hours}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 text-sm">
              <a
                href={STORE_INFO.phoneHref}
                className="inline-flex items-center gap-2 font-medium text-white hover:text-[#FACC15] transition-colors tabular-nums"
              >
                <Phone className="w-4 h-4 text-[#FACC15]" />
                <span>{STORE_INFO.phone}</span>
              </a>

              <a
                href={STORE_INFO.vkUrl}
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
                  Доставка: Пн–Сб с 10:30 до 18:30 (вс — выходной) · Самовывоз: ежедневно
                </p>
              </div>
              <MapPin className="w-5 h-5 text-[#FACC15] shrink-0" strokeWidth={1.75} />
            </div>

            <div className="grid grid-cols-2 gap-2.5 mb-6">
              {DELIVERY_OPTIONS.map((option) => {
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

            <div className="bg-[#0C0D0D] border border-white/10 rounded-xl p-5 space-y-4 text-sm">
              <div className="text-white/85 leading-relaxed">{activeOption.note}</div>

              {selectedOptionId === 'city' && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200/90 leading-relaxed">
                  <strong>Важно:</strong> в воскресенье курьерская доставка не работает. Заказы, оформленные в воскресенье, доставляются в понедельник с 10:30 до 18:30.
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
                      : formatPrice(activeOption.freeFrom || 1500)}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 text-xs text-white/70">
                График {selectedOptionId === 'city' ? 'доставки' : 'работы'}:{' '}
                <span className="text-[#FACC15] font-semibold">{activeOption.timing}</span>
              </div>
            </div>

            <p className="text-xs text-white/70 mt-5 leading-relaxed">
              <span className="text-[#FACC15] font-semibold">Оплата при получении</span> — картой
              или наличными. Карта для выбора адреса или самовывоза сразу открывается при оформлении
              заказа.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
