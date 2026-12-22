import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, MapPin, Phone } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Category,
  DEFAULT_STORE_SETTINGS,
  HeroSlide,
  Product,
  STORE_INFO,
  StoreSettings,
  formatPrice,
  phoneToTelHref,
  safeExternalHttpUrl,
} from '../types/store';
import { ResilientImage } from './ResilientImage';
import { resolveHeroSlideImage } from '../lib/heroSlideAssets';

interface HeroCategorySliderProps {
  categories: Category[];
  products?: Product[];
  slides?: HeroSlide[];
  settings?: StoreSettings;
  isPwaInstalled?: boolean;
  onSelectCategory: (categoryId: string) => void;
}

const SLIDE_INTERVAL_MS = 5500;

export function HeroCategorySlider({
  categories,
  slides,
  settings,
  isPwaInstalled = false,
  onSelectCategory,
}: HeroCategorySliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const cfg = settings || DEFAULT_STORE_SETTINGS;
  const partnerUrl = safeExternalHttpUrl(cfg.partnerUrl, DEFAULT_STORE_SETTINGS.partnerUrl);

  const fallbackSlides: HeroSlide[] = [
    {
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
    },
    {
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
      actionValue: partnerUrl,
      ctaLabel: 'Заказать на edaknd.ru',
    },
    ...(categories.length > 0
      ? categories.map((cat, idx) => ({
          id: `cat-slide-${cat.id}`,
          enabled: true,
          order: idx + 3,
          eyebrow: 'Магазин «Пикник» · Раздел каталога',
          title: cat.name,
          subtitle:
            cat.subtitle ||
            'Свежие продукты и полуфабрикаты собственного производства с доставкой на дом.',
          location: 'г. Кандалакша, ул. Советская, д. 5',
          image: resolveHeroSlideImage(undefined, cat.name),
          imageLayout: 'backdrop' as const,
          actionType: 'category' as const,
          actionValue: cat.id,
          ctaLabel: `Выбрать «${cat.name}»`,
        }))
      : [
          {
            id: '19216',
            enabled: true,
            order: 3,
            eyebrow: 'Магазин «Пикник» · Раздел каталога',
            title: 'Мясо и северная рыба',
            subtitle: 'Доставка свежих продуктов по г. Кандалакша в день заказа',
            location: 'г. Кандалакша, ул. Советская, д. 5',
            image: 'preset:meat',
            imageLayout: 'backdrop' as const,
            actionType: 'category' as const,
            actionValue: '19216',
            ctaLabel: 'Выбрать «Мясо и северная рыба»',
          },
        ]),
  ];

  const sourceSlides =
    slides && slides.length > 0
      ? [...slides].filter((s) => s.enabled !== false).sort((a, b) => a.order - b.order)
      : fallbackSlides;

  const hasSlides = sourceSlides.length > 0;
  const currentIdx = hasSlides ? activeIndex % sourceSlides.length : 0;
  const activeSlide = hasSlides ? sourceSlides[currentIdx] : null;

  useEffect(() => {
    if (sourceSlides.length <= 1 || isHovered) return;

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % sourceSlides.length);
    }, SLIDE_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [activeIndex, sourceSlides.length, isHovered]);

  const handlePrev = () => {
    if (!hasSlides) return;
    setActiveIndex((prev) => (prev - 1 + sourceSlides.length) % sourceSlides.length);
  };

  const handleNext = () => {
    if (!hasSlides) return;
    setActiveIndex((prev) => (prev + 1) % sourceSlides.length);
  };

  const handleSlideAction = (slide: HeroSlide) => {
    if (slide.actionType === 'url') {
      const safeUrl = safeExternalHttpUrl(slide.actionValue, partnerUrl);
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (slide.actionType === 'phone') {
      window.location.href = phoneToTelHref(slide.actionValue || cfg.phone);
      return;
    }
    if (slide.actionType === 'category' && slide.actionValue) {
      onSelectCategory(slide.actionValue);
      const el = document.getElementById('catalog');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const pad2 = (n: number) => String(n).padStart(2, '0');

  if (!activeSlide) {
    if (isPwaInstalled) return null;
    return (
      <section className="bg-[#0C0D0D] text-white border-b border-white/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {STORE_INFO.addresses.map((addr) => (
              <div
                key={addr.id}
                className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#141615] px-4 py-2.5 sm:px-5 sm:py-3"
              >
                <div className="w-8 h-8 rounded-lg bg-[#FACC15]/15 border border-[#FACC15]/35 flex items-center justify-center text-[#FACC15] shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-white/55">
                    г. Кандалакша · Магазин «Пикник»
                  </div>
                  <div className="font-display text-base sm:text-lg font-bold text-[#FACC15] tracking-tight leading-snug">
                    {addr.shortStreet}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  const resolvedImg = resolveHeroSlideImage(activeSlide.image, activeSlide.title);
  const isPosterMode = activeSlide.imageLayout === 'poster';
  const showPrimaryCta =
    activeSlide.actionType !== 'none' && Boolean(activeSlide.ctaLabel?.trim() || activeSlide.actionValue);

  return (
    <section
      className="bg-[#0C0D0D] text-white border-b border-white/10"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Full-bleed atmospheric slide hero */}
      <div className="relative overflow-hidden border-b border-white/10">
        {/* Background Photo */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeSlide.id}_${isPosterMode ? 'poster' : 'bg'}`}
            initial={{ opacity: 0.2, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0.2 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className={`absolute inset-0 pointer-events-none ${
              isPosterMode ? 'opacity-25 blur-xl scale-110' : ''
            }`}
          >
            <ResilientImage
              src={resolvedImg || STORE_INFO.heroFallback}
              alt={activeSlide.title}
              fallbackLabel={activeSlide.title}
              className="w-full h-full object-cover object-center"
            />
          </motion.div>
        </AnimatePresence>

        {/* Dark vignette overlays so text stays crisp over any photo */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none ${
            isPosterMode
              ? 'bg-gradient-to-r from-[#0C0D0D]/95 via-[#0C0D0D]/88 to-[#0C0D0D]/75'
              : 'bg-gradient-to-r from-[#0C0D0D] via-[#0C0D0D]/80 to-[#0C0D0D]/35'
          }`}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0C0D0D] via-transparent to-[#0C0D0D]/60 pointer-events-none"
        />

        {/* Foreground Slide Copy & Controls */}
        <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8 sm:pt-14 sm:pb-10 lg:pt-16 lg:pb-12">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSlide.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              className={
                isPosterMode
                  ? 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_310px] lg:grid-cols-[minmax(0,1fr)_360px] gap-6 lg:gap-10 items-center'
                  : 'max-w-2xl'
              }
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
                  <span className="text-[#FACC15] font-semibold">
                    {activeSlide.eyebrow || 'Магазин «Пикник»'}
                  </span>
                  {(activeSlide.location || !isPosterMode) && (
                    <span className="inline-flex items-center gap-1 text-white/65">
                      <MapPin className="w-3.5 h-3.5 text-[#FACC15]/80 shrink-0" />
                      <span>{activeSlide.location || 'г. Кандалакша, ул. Советская, д. 5'}</span>
                    </span>
                  )}
                </div>

                <h1
                  className="font-display text-white font-bold tracking-tight leading-[1.08]"
                  style={{
                    fontSize: 'clamp(1.8rem, 3.8vw, 3.1rem)',
                    textWrap: 'balance',
                  }}
                >
                  {activeSlide.title}
                </h1>

                {activeSlide.subtitle && (
                  <p className="text-sm sm:text-base text-white/85 leading-relaxed max-w-[54ch] whitespace-pre-line">
                    {activeSlide.subtitle}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
                  {showPrimaryCta && (
                    <button
                      type="button"
                      onClick={() => handleSlideAction(activeSlide)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
                    >
                      {activeSlide.actionType === 'phone' && (
                        <Phone className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                      )}
                      <span>
                        {activeSlide.ctaLabel ||
                          (activeSlide.actionType === 'url'
                            ? 'Подробнее'
                            : activeSlide.actionType === 'phone'
                              ? 'Позвонить'
                              : `Выбрать «${activeSlide.title}»`)}
                      </span>
                      {activeSlide.actionType !== 'phone' && (
                        <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                      )}
                    </button>
                  )}

                  {activeSlide.actionType === 'url' ? (
                    <a
                      href={safeExternalHttpUrl(activeSlide.actionValue, partnerUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs sm:text-sm font-medium text-white/85 underline underline-offset-4 decoration-white/35 hover:text-[#FACC15] hover:decoration-[#FACC15] transition-colors"
                    >
                      {activeSlide.secondaryLabel ||
                        (cfg.freeDeliveryFrom > 0
                          ? `Бесплатная доставка от ${formatPrice(cfg.freeDeliveryFrom)}`
                          : 'Открыть сайт')}
                    </a>
                  ) : activeSlide.actionType === 'category' ? (
                    <a
                      href="#delivery"
                      className="text-xs sm:text-sm font-medium text-white/85 underline underline-offset-4 decoration-white/35 hover:text-[#FACC15] hover:decoration-[#FACC15] transition-colors"
                    >
                      {cfg.freeDeliveryFrom > 0
                        ? `Бесплатная доставка от ${formatPrice(cfg.freeDeliveryFrom)}`
                        : 'Доставка по городу'}
                    </a>
                  ) : null}
                </div>
              </div>

              {isPosterMode && (
                <div className="w-full max-w-[300px] md:max-w-none mx-auto">
                  <div className="rounded-2xl overflow-hidden border border-white/15 bg-[#171918] shadow-2xl">
                    <ResilientImage
                      src={resolvedImg || STORE_INFO.heroFallback}
                      alt={activeSlide.title}
                      fallbackLabel={activeSlide.title}
                      className="w-full h-auto max-h-[370px] object-contain block mx-auto"
                    />
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Bottom Controls Bar: Pill Dots Left, Arrows + 01 / NN Counter Right */}
          {sourceSlides.length > 1 && (
            <div className="mt-7 sm:mt-9 pt-2 flex items-center justify-between gap-4">
              <div
                className="flex items-center gap-1.5 flex-wrap"
                role="tablist"
                aria-label="Слайды на главной"
              >
                {sourceSlides.map((slide, idx) => {
                  const isActive = idx === currentIdx;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={slide.title}
                      title={slide.title}
                      onClick={() => setActiveIndex(idx)}
                      className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                        isActive
                          ? 'w-6 bg-[#FACC15]'
                          : 'w-1.5 bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Предыдущий слайд"
                    className="w-9 h-9 rounded-lg border border-white/15 bg-[#171918]/90 flex items-center justify-center text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Следующий слайд"
                    className="w-9 h-9 rounded-lg border border-white/15 bg-[#171918]/90 flex items-center justify-center text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-xs font-mono text-white/60 tabular-nums tracking-wider">
                  {pad2(currentIdx + 1)} / {pad2(sourceSlides.length)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Store addresses strip below hero (hidden once PWA is installed) */}
      {!isPwaInstalled && (
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {STORE_INFO.addresses.map((addr) => (
              <div
                key={addr.id}
                className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#141615] px-4 py-2.5 sm:px-5 sm:py-3"
              >
                <div className="w-8 h-8 rounded-lg bg-[#FACC15]/15 border border-[#FACC15]/35 flex items-center justify-center text-[#FACC15] shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-white/55">
                    г. Кандалакша · Магазин «Пикник»
                  </div>
                  <div className="font-display text-base sm:text-lg font-bold text-[#FACC15] tracking-tight leading-snug">
                    {addr.shortStreet}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
