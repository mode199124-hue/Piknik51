import { Lock, Smartphone } from 'lucide-react';
import {
  DEFAULT_STORE_SETTINGS,
  LEGAL_REQUISITES,
  STORE_INFO,
  StoreSettings,
  phoneToTelHref,
  safeExternalHttpUrl,
} from '../types/store';

interface FooterProps {
  settings?: StoreSettings;
  isPwaInstalled?: boolean;
  onOpenPrivacy: () => void;
  onOpenAdmin: () => void;
  onOpenPwa: () => void;
}

export function Footer({
  settings,
  isPwaInstalled = false,
  onOpenPrivacy,
  onOpenAdmin,
  onOpenPwa,
}: FooterProps) {
  const cfg = settings || DEFAULT_STORE_SETTINGS;
  const phoneHref = phoneToTelHref(cfg.phone);
  const vkUrl = safeExternalHttpUrl(cfg.vkUrl, DEFAULT_STORE_SETTINGS.vkUrl);

  return (
    <footer id="contacts" className="bg-[#080909] text-white border-t border-white/10 py-12">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-white/10">
          <div className="md:col-span-5">
            <div className="font-display text-2xl font-bold text-[#FACC15]">
              {STORE_INFO.brand}
            </div>
            <p className="text-sm text-white/70 mt-2 max-w-[40ch] leading-relaxed">
              Продуктовый магазин и служба доставки свежих продуктов по г. Кандалакша с 1995 года.
            </p>
            <div className="text-xs text-white/60 mt-3 tabular-nums">
              {LEGAL_REQUISITES.shortName} · ИНН {LEGAL_REQUISITES.inn} · ОГРНИП {LEGAL_REQUISITES.ogrnip}
            </div>
          </div>

          <div className="md:col-span-4 space-y-2 text-sm">
            <div className="text-xs font-semibold text-[#FACC15] mb-2">Адреса и график</div>
            <div className="text-white">г. Кандалакша, ул. Советская, д. 5</div>
            <div className="text-white">г. Кандалакша, ул. Комсомольская, д. 13А</div>
            <div className="text-white/70">{cfg.workHoursLabel}</div>
          </div>

          <div className="md:col-span-3 space-y-2.5 text-sm">
            <div className="text-xs font-semibold text-[#FACC15]">Контакты</div>
            <div>
              <a
                href={phoneHref}
                className="font-medium text-white hover:text-[#FACC15] transition-colors tabular-nums"
              >
                {cfg.phone}
              </a>
            </div>
            <div>
              <a
                href={`mailto:${LEGAL_REQUISITES.email}`}
                className="text-white/80 hover:text-[#FACC15] transition-colors"
              >
                {LEGAL_REQUISITES.email}
              </a>
            </div>
            <div className="pt-0.5">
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
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-white/60">
          <div>
            © 1995–2026 {LEGAL_REQUISITES.shortName} · Магазин «Пикник» <span aria-hidden="true">·</span> {STORE_INFO.city}
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#catalog" className="hover:text-[#FACC15] transition-colors">
              Каталог
            </a>
            <a href="#delivery" className="hover:text-[#FACC15] transition-colors">
              Доставка и оплата
            </a>
            <a href="#about" className="hover:text-[#FACC15] transition-colors">
              О магазине
            </a>
            {!isPwaInstalled && (
              <button
                type="button"
                onClick={onOpenPwa}
                className="inline-flex items-center gap-1.5 text-[#FACC15] hover:underline underline-offset-2 transition-colors cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Приложение</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="text-white/70 hover:text-[#FACC15] transition-colors cursor-pointer"
            >
              Политика конфиденциальности
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1 text-white/35 hover:text-[#FACC15] transition-colors cursor-pointer"
            >
              <Lock className="w-3 h-3" />
              <span>Владельцу</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
