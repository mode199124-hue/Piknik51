import { useEffect } from 'react';
import { X } from 'lucide-react';
import { PRIVACY_POLICY_SECTIONS, PRIVACY_POLICY_TITLE } from '../data/legalTexts';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PrivacyPolicyModal({ isOpen, onClose }: PrivacyPolicyModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#0C0D0D] rounded-t-2xl">
          <h2
            id="privacy-modal-title"
            className="font-display text-lg sm:text-xl font-semibold text-[#FACC15]"
          >
            {PRIVACY_POLICY_TITLE}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть политику конфиденциальности"
            className="w-9 h-9 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-sm text-white/80 leading-relaxed">
          {PRIVACY_POLICY_SECTIONS.map((sec, idx) => (
            <section key={idx} className="space-y-2">
              {sec.heading && (
                <h3 className="text-base font-semibold text-[#FACC15]">{sec.heading}</h3>
              )}
              {sec.paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
              {sec.bullets && (
                <ul className="list-disc pl-5 space-y-1">
                  {sec.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
              {sec.subHeading && (
                <p className="font-medium text-white pt-1">{sec.subHeading}</p>
              )}
              {sec.subBullets && (
                <ul className="list-disc pl-5 space-y-1">
                  {sec.subBullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
              {sec.closing && <p>{sec.closing}</p>}
            </section>
          ))}
        </div>

        <div className="px-6 py-4 border-t border-white/10 bg-[#0C0D0D] rounded-b-2xl flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 min-h-[40px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
