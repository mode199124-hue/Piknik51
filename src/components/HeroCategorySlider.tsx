import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Category,
  DEFAULT_STORE_SETTINGS,
  Product,
  STORE_INFO,
  StoreSettings,
  formatPrice,
  safeExternalHttpUrl,
} from '../types/store';
import { ResilientImage } from './ResilientImage';
import partnerFastfoodHero from '../assets/images/partner_fastfood_hero_1795770680718.jpg';
import heroSlideMeat from '../assets/images/hero_slide_meat_1795875496856.jpg';
import heroSlideFish from '../assets/images/hero_slide_fish_1795875496507.jpg';
import heroSlideDumplings from '../assets/images/hero_slide_dumplings_1795875497871.jpg';
import heroSlideShashlyk from '../assets/images/hero_slide_shashlyk_1795875497241.jpg';
import heroSlideMince from '../assets/images/hero_slide_mince_1795878708933.jpg';
import heroSlidePoultry from '../assets/images/hero_slide_poultry_1795878709316.jpg';
import heroSlideCheese from '../assets/images/hero_slide_cheese_1795878708839.jpg';
import heroSlidePets from '../assets/images/hero_slide_pets_1795878710079.jpg';

interface HeroCategorySliderProps {
  categories: Category[];
  products?: Product[];
  settings?: StoreSettings;
  isPwaInstalled?: boolean;
  onSelectCategory: (categoryId: string) => void;
}

const SLIDE_INTERVAL_MS = 4500;

export function HeroCategorySlider({
  categories,
  settings,
  isPwaInstalled = false,
  onSelectCategory,
}: HeroCategorySliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const cfg = settings || DEFAULT_STORE_SETTINGS;
  const partnerUrl = safeExternalHttpUrl(cfg.partnerUrl, DEFAULT_STORE_SETTINGS.partnerUrl);

  const partnerSlide: Category & { isPartner: boolean; eyebrow: string; location: string; deliveryNote: string } = {
    id: 'partner-edaknd',
    name: 'Пельмени, бургеры, хот-доги и шаурма',
    eyebrow: 'Партнёр «Пелемешка» · edaknd.ru',
    location: 'г. Кандалакша, ул. Советская, д. 5',
    deliveryNote: `Бесплатная доставка от ${formatPrice(cfg.freeDeliveryFrom)}`,
    subtitle:
      'Горячие пельмени, крафтовые бургеры, хот-доги, шаурма, купаты, закуски, морсы и десерты. Скидка 10% на самовывоз.',
    image: partnerFastfoodHero,
    isPartner: true,
    order: 0,
  };

  const rawCategories: Array<
    Category & { isPartner?: boolean; eyebrow?: string; location?: string; deliveryNote?: string }
  > =
    categories.length > 0
      ? categories.map((cat, idx) => {
          let img = heroSlideMeat;
          const nameLower = cat.name.toLowerCase();
          if (cat.id === '19216' || nameLower.includes('мясо')) img = heroSlideMeat;
          else if (cat.id === '19204' || nameLower.includes('рыба')) img = heroSlideFish;
          else if (cat.id === '19211' || nameLower.includes('шашлык')) img = heroSlideShashlyk;
          else if (cat.id === '20068' || nameLower.includes('пельмени')) img = heroSlideDumplings;
          else if (cat.id === '38751' || nameLower.includes('фарш')) img = heroSlideMince;
          else if (cat.id === '19203' || nameLower.includes('птиц')) img = heroSlidePoultry;
          else if (cat.id === '19205' || nameLower.includes('бакалея') || nameLower.includes('сыр')) img = heroSlideCheese;
          else if (cat.id === '19219' || nameLower.includes('питомц') || nameLower.includes('животн')) img = heroSlidePets;
          else {
            const cycle = [heroSlideMeat, heroSlideFish, heroSlideShashlyk, heroSlideDumplings, heroSlideMince, heroSlidePoultry, heroSlideCheese, heroSlidePets];
            img = cycle[idx % cycle.length];
          }
          return { ...cat, image: img };
        })
      : [
          {
            id: '19216',
            name: 'Мясо и северная рыба',
            subtitle: 'Доставка свежих продуктов по г. Кандалакша в день заказа',
            image: heroSlideMeat,
            order: 1,
          },
        ];

  const safeCategories: Array<
    Category & { isPartner?: boolean; eyebrow?: string; location?: string; deliveryNote?: string }
  > = [partnerSlide, ...rawCategories];

  const currentIdx = activeIndex % safeCategories.length;
  const activeCat = safeCategories[currentIdx];

  useEffect(() => {
    if (safeCategories.length <= 1) return;

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % safeCategories.length);
    }, SLIDE_INTERVAL_MS);

    return () => window.clearTimeout(timer);
  }, [activeIndex, safeCategories.length]);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + safeCategories.length) % safeCategories.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % safeCategories.length);
  };

  const handleGoToCategory = (cat: (typeof safeCategories)[number]) => {
    if (cat.id === 'partner-edaknd' || cat.isPartner) {
      window.open(partnerUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    onSelectCategory(cat.id);
    const el = document.getElementById('catalog');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const pad2 = (n: number) => String(n).padStart(2, '0');

  return (
    <section
      className="bg-[#0C0D0D] text-white border-b border-white/10"
    >
      {/* Full-bleed atmospheric slide hero matching reference layout */}
      <div className="relative overflow-hidden border-b border-white/10">
        {/* Background Photo */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeCat.id}
            initial={{ opacity: 0.2, scale: 1.03 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0.2 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            className="absolute inset-0 pointer-events-none"
          >
            <ResilientImage
              src={activeCat.image || STORE_INFO.heroFallback}
              alt={activeCat.name}
              fallbackLabel={activeCat.name}
              className="w-full h-full object-cover object-center"
            />
          </motion.div>
        </AnimatePresence>

        {/* Dark vignette overlays so text stays crisp over any photo */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0C0D0D] via-[#0C0D0D]/80 to-[#0C0D0D]/35 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0C0D0D] via-transparent to-[#0C0D0D]/60 pointer-events-none"
        />

        {/* Foreground Slide Copy & Controls */}
        <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-8 sm:pt-16 sm:pb-10 lg:pt-20 lg:pb-12">
          <div className="max-w-2xl">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeCat.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                className="space-y-4"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium">
                  <span className="text-[#FACC15] font-semibold">
                    {activeCat.eyebrow || `Магазин «Пикник» · Раздел каталога`}
                  </span>
                  <span className="inline-flex items-center gap-1 text-white/65">
                    <MapPin className="w-3.5 h-3.5 text-[#FACC15]/80 shrink-0" />
                    <span>{activeCat.location || 'г. Кандалакша, ул. Советская, д. 5'}</span>
                  </span>
                </div>

                <h1
                  className="font-display text-white font-bold tracking-tight leading-[1.08]"
                  style={{
                    fontSize: 'clamp(1.9rem, 4vw, 3.25rem)',
                    textWrap: 'balance',
                  }}
                >
                  {activeCat.name}
                </h1>

                <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-[52ch]">
                  {activeCat.subtitle ||
                    'Свежие продукты и полуфабрикаты собственного производства с доставкой на дом.'}
                </p>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handleGoToCategory(activeCat)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]"
                  >
                    <span>
                      {activeCat.isPartner
                        ? 'Заказать на edaknd.ru'
                        : `Выбрать «${activeCat.name}»`}
                    </span>
                    <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                  </button>

                  {activeCat.isPartner ? (
                    <a
                      href={partnerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs sm:text-sm font-medium text-white/85 underline underline-offset-4 decoration-white/35 hover:text-[#FACC15] hover:decoration-[#FACC15] transition-colors"
                    >
                      {activeCat.deliveryNote}
                    </a>
                  ) : (
                    <a
                      href="#delivery"
                      className="text-xs sm:text-sm font-medium text-white/85 underline underline-offset-4 decoration-white/35 hover:text-[#FACC15] hover:decoration-[#FACC15] transition-colors"
                    >
                      {cfg.freeDeliveryFrom > 0
                        ? `Бесплатная доставка от ${formatPrice(cfg.freeDeliveryFrom)}`
                        : 'Доставка по городу'}
                    </a>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Controls Bar: Pill Dots Left, Arrows + 01 / NN Counter Right */}
          <div className="mt-8 sm:mt-10 pt-2 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Слайды категорий">
              {safeCategories.map((cat, idx) => {
                const isActive = idx === currentIdx;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={cat.name}
                    title={cat.name}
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
                {pad2(currentIdx + 1)} / {pad2(safeCategories.length)}
              </span>
            </div>
          </div>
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
