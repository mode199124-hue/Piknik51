import { useEffect, useState } from 'react';
import { X, Plus, Minus, ShoppingBag } from 'lucide-react';
import {
  Product,
  ProductVariant,
  formatPrice,
  formatQuantity,
  getInitialOrderWeight,
  getMinOrder,
  getProductStep,
  getWholeFishAvgWeight,
  isWholeFishSizeProduct,
  pluralizeRu,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface WeightPickerModalProps {
  product: Product | null;
  onClose: () => void;
  onConfirmAdd: (product: Product, quantity: number, variant?: ProductVariant) => void;
}

const KG_PRESETS = [0.3, 0.5, 0.8, 1.0, 1.5, 2.0];

export function WeightPickerModal({
  product,
  onClose,
  onConfirmAdd,
}: WeightPickerModalProps) {
  const [quantity, setQuantity] = useState(0.5);
  const [fishCount, setFishCount] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      setQuantity(getInitialOrderWeight(product));
      setFishCount(1);
      setSelectedVariantId(
        product.variants && product.variants.length > 0 ? product.variants[0].id : null,
      );
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [product, onClose]);

  if (!product) return null;

  const isWholeFish = isWholeFishSizeProduct(product);
  const isWeighted = product.unit === 'кг' && !isWholeFish;
  const step = getProductStep(product);
  const minQty = getMinOrder(product);
  const variants = product.variants && product.variants.length > 0 ? product.variants : [];
  const activeVariant = variants.find((v) => v.id === selectedVariantId) || variants[0];
  const unitPrice = activeVariant ? activeVariant.price : product.price;
  const avgFishWeight = isWholeFish ? getWholeFishAvgWeight(activeVariant) : 1;
  const effectiveQty = isWholeFish
    ? Math.round(fishCount * avgFishWeight * 10) / 10
    : quantity;

  const handleDecrease = () => {
    if (isWholeFish) {
      setFishCount((c) => Math.max(1, c - 1));
      return;
    }
    setQuantity((q) => Math.max(minQty, Math.round((q - step) * 10) / 10));
  };

  const handleIncrease = () => {
    if (isWholeFish) {
      setFishCount((c) => c + 1);
      return;
    }
    setQuantity((q) => Math.round((q + step) * 10) / 10);
  };

  const handleConfirm = () => {
    onConfirmAdd(product, effectiveQty, activeVariant);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weight-picker-title"
      onClick={onClose}
    >
      <div
        className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <h2 id="weight-picker-title" className="font-display text-lg font-semibold text-white">
            {isWholeFish
              ? 'Выберите размер рыбины'
              : isWeighted
                ? 'Выберите вес товара'
                : 'Выберите количество'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно выбора"
            className="w-9 h-9 -mr-1 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <div className="w-16 h-16 rounded-xl bg-[#0C0D0D] overflow-hidden shrink-0 border border-white/10">
              <ResilientImage
                src={product.image}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-[#FACC15] font-medium">
                {product.subcategory || product.categoryName}
              </div>
              <h3 className="text-base font-semibold text-white leading-snug mt-0.5">
                {product.name}
              </h3>
              <div className="text-xs text-white/65 mt-0.5 tabular-nums">
                {formatPrice(unitPrice)} / {product.unit}
                {activeVariant ? ` · ${activeVariant.label}` : ''}
              </div>
            </div>
          </div>

          {variants.length > 0 && (
            <div>
              <div className="text-xs font-medium text-white/70 mb-2">
                {isWholeFish ? 'Размер рыбины:' : 'Размер / вариант цены:'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {variants.map((v) => {
                  const isActive = activeVariant?.id === v.id;
                  const fishEst = isWholeFish
                    ? Math.round(v.price * getWholeFishAvgWeight(v))
                    : null;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#FACC15] text-[#0C0D0D] border-[#FACC15]'
                          : 'bg-[#0C0D0D] text-white border-white/15 hover:border-[#FACC15]/50'
                      }`}
                    >
                      <div className="text-xs font-semibold">{v.label}</div>
                      <div
                        className={`text-xs tabular-nums mt-0.5 ${
                          isActive ? 'text-[#0C0D0D]/80 font-medium' : 'text-[#FACC15]'
                        }`}
                      >
                        {formatPrice(v.price)} / {product.unit}
                      </div>
                      {fishEst !== null && (
                        <div
                          className={`text-[11px] tabular-nums mt-0.5 ${
                            isActive ? 'text-[#0C0D0D]/70' : 'text-white/50'
                          }`}
                        >
                          ~{formatPrice(fishEst)} за рыбину
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-[#0C0D0D] border border-white/10 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between text-xs text-white/65">
              {isWholeFish ? (
                <span className="text-[11px] text-white/55">
                  Ориентировочно (~{formatQuantity(effectiveQty, 'кг')})
                </span>
              ) : (
                <span />
              )}
              <span className="tabular-nums">
                Итого:{' '}
                <strong className="text-[#FACC15] text-sm">
                  {isWholeFish ? '~' : ''}
                  {formatPrice(Math.round(unitPrice * effectiveQty))}
                </strong>
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleDecrease}
                disabled={isWholeFish ? fishCount <= 1 : quantity <= minQty}
                aria-label="Уменьшить"
                className="w-12 h-12 rounded-xl border border-white/15 bg-[#171918] flex items-center justify-center text-white hover:border-[#FACC15] hover:text-[#FACC15] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Minus className="w-5 h-5" />
              </button>

              <div className="flex-1 text-center">
                <div className="text-2xl font-bold text-white tabular-nums">
                  {isWholeFish
                    ? `${fishCount} ${pluralizeRu(fishCount, 'рыбина', 'рыбины', 'рыбин')}`
                    : formatQuantity(quantity, product.unit)}
                </div>
                <div className="text-[11px] text-white/50 mt-0.5">
                  {isWholeFish
                    ? 'Точный вес и сумма уточняются при взвешивании'
                    : isWeighted
                      ? 'Можно уменьшить до 0,1 кг или увеличить'
                      : 'Можно изменить количество'}
                </div>
              </div>

              <button
                type="button"
                onClick={handleIncrease}
                aria-label="Увеличить"
                className="w-12 h-12 rounded-xl border border-white/15 bg-[#171918] flex items-center justify-center text-white hover:border-[#FACC15] hover:text-[#FACC15] transition-colors cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            {isWeighted && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {KG_PRESETS.map((preset) => {
                  const active = Math.abs(quantity - preset) < 0.01;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuantity(preset)}
                      className={`py-2 rounded-lg text-xs font-medium tabular-nums border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#FACC15] text-[#0C0D0D] border-[#FACC15] font-semibold'
                          : 'bg-[#171918] text-white/80 border-white/10 hover:border-[#FACC15]/50'
                      }`}
                    >
                      {formatQuantity(preset, 'кг')}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="w-full h-12 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" strokeWidth={2} />
            <span>
              {isWholeFish
                ? `Добавить ${fishCount} ${pluralizeRu(fishCount, 'рыбину', 'рыбины', 'рыбин')} (~${formatPrice(Math.round(unitPrice * effectiveQty))})`
                : `Добавить ${formatQuantity(quantity, product.unit)} · ${formatPrice(Math.round(unitPrice * quantity))}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
