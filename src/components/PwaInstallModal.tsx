import { useState } from 'react';
import { X, Smartphone, Download, Check, Apple, ExternalLink } from 'lucide-react';
import { STORE_INFO } from '../types/store';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PwaInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PwaInstallModal({ isOpen, onClose }: PwaInstallModalProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-[#0C0D0D] border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/40 flex items-center justify-center text-[#FACC15] shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 id="pwa-modal-title" className="font-display text-lg font-semibold text-[#FACC15]">
                Установка приложения «Пикник»
              </h2>
              <p className="text-xs text-white/60">
                Быстрый доступ на главный экран телефона без скачивания из магазинов
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-9 h-9 rounded-lg text-white/70 hover:bg-white/10 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Native One-Tap PWA Install CTA when browser supports beforeinstallprompt */}
          {isInstalled ? (
            <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center gap-3 text-xs text-emerald-300 font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>Приложение «Пикник» уже установлено на вашем устройстве.</span>
            </div>
          ) : isInstallable ? (
            <div className="p-4 rounded-xl border border-[#FACC15] bg-[#FACC15]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">
                  Установить в один клик
                </div>
                <p className="text-xs text-white/75">
                  Значок «Пикник» появится на главном экране как обычное приложение.
                </p>
              </div>
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallClick()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-bold hover:bg-[#EAB308] transition-colors whitespace-nowrap shadow-md cursor-pointer shrink-0 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>{installing ? 'Установка...' : 'Установить сейчас'}</span>
              </button>
            </div>
          ) : null}

          {/* External partner store CTA */}
          <div className="p-4 rounded-xl border border-[#FACC15]/40 bg-[#FACC15]/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#FACC15]">
                Сайт партнёра «Пелемешка»
              </span>
              <a
                href={STORE_INFO.partnerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-bold hover:bg-[#EAB308] transition-colors whitespace-nowrap shadow-md cursor-pointer"
              >
                <span>Купить на {STORE_INFO.domain}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <p className="text-xs text-white/80 leading-relaxed">
              Горячие пельмени, крафтовые бургеры, хот-доги, шаурма и напитки с доставкой по Кандалакше (скидка 10% на самовывоз) на{' '}
              <strong className="text-white">{STORE_INFO.domain}</strong>.
            </p>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Apple className="w-4 h-4 text-[#FACC15]" />
              <span>Инструкция для iPhone / iPad (Safari)</span>
            </h3>
            <ol className="space-y-2 text-xs text-white/75 pl-4 list-decimal marker:text-[#FACC15]">
              <li>Откройте сайт в браузере <strong className="text-white">Safari</strong>.</li>
              <li>
                Нажмите кнопку <strong className="text-white">«Поделиться»</strong> (квадрат со стрелкой вверх внизу экрана).
              </li>
              <li>Прокрутите меню вниз и выберите <strong className="text-white">«На экран «Домой»»</strong>.</li>
              <li>Нажмите <strong className="text-white">«Добавить»</strong> в правом верхнем углу. Готово!</li>
            </ol>
          </div>

          <div className="space-y-4 pt-2 border-t border-white/10">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#FACC15]" />
              <span>Инструкция для Android (Chrome / Яндекс)</span>
            </h3>
            <ol className="space-y-2 text-xs text-white/75 pl-4 list-decimal marker:text-[#FACC15]">
              <li>Откройте сайт в браузере <strong className="text-white">Chrome</strong> или <strong className="text-white">Яндекс</strong>.</li>
              <li>
                Нажмите на кнопку <strong className="text-white">«Установить сейчас»</strong> выше или откройте <strong className="text-white">меню браузера</strong> (три точки в правом верхнем углу).
              </li>
              <li>Выберите пункт <strong className="text-white">«Установить приложение»</strong> или <strong className="text-white">«Добавить на главный экран»</strong>.</li>
              <li>Подтвердите установку. Значок «Пикник» появится на экране вашего телефона!</li>
            </ol>
          </div>
        </div>

        <div className="px-6 py-4 bg-[#0C0D0D] border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
}
