import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Menu, Phone, ShoppingBag, X } from 'lucide-react';
import {
  DEFAULT_STORE_SETTINGS,
  STORE_INFO,
  StoreSettings,
  formatPrice,
  phoneToTelHref,
  safeExternalHttpUrl,
} from '../types/store';

interface HeaderProps {
  settings?: StoreSettings;
  totalItems: number;
  subtotal: number;
  activeTrackedCount?: number;
  isPwaInstalled?: boolean;
  onOpenCart: () => void;
  onOpenHistory: () => void;
  onOpenPwa: () => void;
}

const NAV_LINK_CLASS =
  'hover:text-[#FACC15] hover:underline underline-offset-4 decoration-[#FACC15] decoration-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

export function Header({
  settings,
  totalItems,
  subtotal,
  activeTrackedCount = 0,
  isPwaInstalled = false,
  onOpenCart,
  onOpenHistory,
  onOpenPwa,
}: HeaderProps) {
  const cfg = settings || DEFAULT_STORE_SETTINGS;
  const phoneHref = phoneToTelHref(cfg.phone);
  const partnerUrl = safeExternalHttpUrl(cfg.partnerUrl, DEFAULT_STORE_SETTINGS.partnerUrl);
  const partnerLabel = cfg.partnerLinkLabel || DEFAULT_STORE_SETTINGS.partnerLinkLabel;
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const phoneMenuRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!phoneOpen && !mobileMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (phoneOpen && phoneMenuRef.current && !phoneMenuRef.current.contains(target)) {
        setPhoneOpen(false);
      }
      if (mobileMenuOpen && headerRef.current && !headerRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPhoneOpen(false);
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [phoneOpen, mobileMenuOpen]);

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(cfg.phone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // Fallback ignored if clipboard access is blocked
    }
  };

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 bg-[#0C0D0D]/95 backdrop-blur-md border-b border-white/10"
    >
      {/* Single slimmer primary navigation bar across mobile & desktop */}
      <div className="max-w-[1200px] mx-auto px-3 sm:px-6 lg:px-8 h-11 md:h-[52px] flex items-center justify-between gap-2 md:gap-6">
        {/* Zone 1: Compact mobile menu trigger + Brand wordmark */}
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Закрыть меню' : 'Открыть меню'}
            className={`md:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              mobileMenuOpen
                ? 'border-[#FACC15] bg-[#1f2220] text-[#FACC15]'
                : 'border-white/15 bg-[#171918] text-white/85 hover:text-[#FACC15] hover:border-[#FACC15]/50'
            }`}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <a
            href="#top"
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex items-baseline whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] rounded"
          >
            <span className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[#FACC15]">
              {STORE_INFO.brand}
            </span>
          </a>
        </div>

        {/* Zone 2: Unified desktop navigation links */}
        <nav
          aria-label="Основная навигация"
          className="hidden md:flex items-center gap-5 lg:gap-6 text-[13px] lg:text-sm font-medium text-white/85"
        >
          <a href="#catalog" className={NAV_LINK_CLASS}>
            Каталог
          </a>
          <a href="#delivery" className={NAV_LINK_CLASS}>
            Доставка
          </a>
          <a
            href={partnerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={NAV_LINK_CLASS}
          >
            {partnerLabel}
          </a>
          {!isPwaInstalled && (
            <button type="button" onClick={onOpenPwa} className={NAV_LINK_CLASS}>
              Приложение
            </button>
          )}
          {activeTrackedCount > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className={`${NAV_LINK_CLASS} inline-flex items-center gap-1.5`}
            >
              <span>Мои заказы</span>
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#FACC15] text-[#0C0D0D] text-[11px] font-bold tabular-nums">
                {activeTrackedCount}
              </span>
            </button>
          )}
        </nav>

        {/* Zone 3: Orders badge (mobile), Phone trigger & Cart CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {activeTrackedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenHistory();
              }}
              className="md:hidden inline-flex items-center gap-1 px-2 h-8 rounded-lg border border-white/15 bg-[#171918] text-[11px] font-medium text-white whitespace-nowrap shrink-0 cursor-pointer hover:border-[#FACC15]/50 transition-colors"
            >
              <span>Заказы</span>
              <span className="inline-flex items-center justify-center min-w-[16px] h-[16px] px-1 rounded-full bg-[#FACC15] text-[#0C0D0D] text-[10px] font-bold tabular-nums">
                {activeTrackedCount}
              </span>
            </button>
          )}

          {/* Mobile: tapping phone icon immediately triggers native call prompt */}
          <a
            href={phoneHref}
            aria-label={`Позвонить ${cfg.phone}`}
            title={`Позвонить ${cfg.phone}`}
            className="md:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/15 bg-[#171918] text-[#FACC15] hover:border-[#FACC15]/60 active:scale-[0.98] transition-all shrink-0"
          >
            <Phone className="w-3.5 h-3.5" strokeWidth={2} />
          </a>

          {/* Desktop/PC: phone icon shows store phone number on click or hover */}
          <div ref={phoneMenuRef} className="hidden md:block relative group">
            <button
              type="button"
              onClick={() => setPhoneOpen((prev) => !prev)}
              aria-expanded={phoneOpen}
              aria-label={`Телефон магазина ${cfg.phone}`}
              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] ${
                phoneOpen
                  ? 'border-[#FACC15] bg-[#1f2220] text-[#FACC15]'
                  : 'border-white/15 bg-[#171918] text-[#FACC15] hover:border-[#FACC15]/60'
              }`}
            >
              <Phone className="w-4 h-4" strokeWidth={2} />
            </button>

            <div
              role="dialog"
              aria-label="Телефон магазина"
              className={`absolute right-0 top-full mt-2 w-60 rounded-xl border border-white/15 bg-[#171918] p-3.5 shadow-2xl transition-all duration-150 z-50 ${
                phoneOpen
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 -translate-y-1 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto'
              }`}
            >
              <div className="text-[11px] font-medium text-white/55">Телефон магазина</div>
              <div className="mt-1 text-base font-bold text-white tabular-nums tracking-tight">
                {cfg.phone}
              </div>
              <div className="mt-0.5 text-[11px] text-white/60">{cfg.workHoursLabel}</div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPhone()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0C0D0D] border border-white/15 text-xs font-medium text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] transition-colors cursor-pointer"
                >
                  {copiedPhone ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#FACC15]" />
                      <span>Скопировано</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Скопировать</span>
                    </>
                  )}
                </button>
                <a
                  href={phoneHref}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors"
                >
                  Позвонить
                </a>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenCart();
            }}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 h-8 md:min-h-[36px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs sm:text-sm font-semibold hover:bg-[#EAB308] active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0C0D0D] cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0C0D0D] shrink-0" strokeWidth={2} />
            <span className={totalItems > 0 ? 'hidden min-[380px]:inline' : ''}>Корзина</span>
            {totalItems > 0 && (
              <span className="tabular-nums text-[11px] sm:text-xs font-semibold bg-[#0C0D0D] text-[#FACC15] px-1.5 sm:px-2 py-0.5 rounded">
                {formatPrice(subtotal)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Expandable mobile navigation drawer (opens only on tap, keeps bar slim) */}
      {mobileMenuOpen && (
        <nav
          aria-label="Мобильная навигация"
          className="md:hidden border-t border-white/10 bg-[#0C0D0D] px-3 py-2.5 shadow-xl"
        >
          <div className="flex flex-col gap-1 text-sm font-medium text-white/90">
            <a
              href="#catalog"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 min-h-[42px] rounded-lg hover:bg-[#171918] hover:text-[#FACC15] transition-colors"
            >
              <span>Каталог товаров</span>
            </a>
            <a
              href="#delivery"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 min-h-[42px] rounded-lg hover:bg-[#171918] hover:text-[#FACC15] transition-colors"
            >
              <span>Доставка и оплата</span>
            </a>
            <a
              href={partnerUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-between px-3 min-h-[42px] rounded-lg hover:bg-[#171918] hover:text-[#FACC15] transition-colors"
            >
              <span>{partnerLabel}</span>
            </a>
            {!isPwaInstalled && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenPwa();
                }}
                className="flex items-center justify-between px-3 min-h-[42px] rounded-lg text-left hover:bg-[#171918] hover:text-[#FACC15] transition-colors cursor-pointer"
              >
                <span>Установить приложение</span>
              </button>
            )}
            <a
              href={phoneHref}
              onClick={() => setMobileMenuOpen(false)}
              className="mt-1 pt-2 border-t border-white/10 flex items-center justify-between px-3 min-h-[40px] text-xs text-white/65 hover:text-[#FACC15]"
            >
              <span>{cfg.workHoursLabel}</span>
              <span className="font-semibold text-[#FACC15] tabular-nums">{cfg.phone}</span>
            </a>
          </div>
        </nav>
      )}
    </header>
  );
}
