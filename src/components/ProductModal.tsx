import { useEffect, useState } from 'react';
import { X, Plus, Minus, Check } from 'lucide-react';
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

interface ProductModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, variant?: ProductVariant) => void;
}

export function ProductModal({ product, onClose, onAddToCart }: ProductModalProps) {
  const [quantity, setQuantity] = useState(0.5);
  const [fishCount, setFishCount] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    if (product) {
      setQuantity(getInitialOrderWeight(product));
      setFishCount(1);
      setSelectedVariantId(
        product.variants && product.variants.length > 0 ? product.variants[0].id : null,
      );
      setJustAdded(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const isWholeFish = isWholeFishSizeProduct(product);
  const step = getProductStep(product);
  const minOrd = getMinOrder(product);
  const variants = product.variants && product.variants.length > 0 ? product.variants : [];
  const activeVariant = variants.find((v) => v.id === selectedVariantId) || variants[0];
  const unitPrice = activeVariant ? activeVariant.price : product.price;
  const avgFishWeight = isWholeFish ? getWholeFishAvgWeight(activeVariant) : 1;
  const effectiveQty = isWholeFish
    ? Math.round(fishCount * avgFishWeight * 10) / 10
    : quantity;

  const handleAdd = () => {
    if (!product.inStock) return;
    onAddToCart(product, effectiveQty, activeVariant);
    setJustAdded(true);
    window.setTimeout(() => {
      onClose();
    }, 450);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto md:overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:col-span-6 bg-[#0C0D0D] relative h-56 sm:h-64 md:h-auto md:min-h-[380px]">
          <ResilientImage
            src={product.image}
            alt={product.name}
            fallbackLabel={product.name}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="md:col-span-6 p-5 sm:p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div className="text-xs text-white/60">
                {product.categoryName}
                {product.subcategory ? ` · ${product.subcategory}` : ''}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть карточку товара"
                className="w-9 h-9 -mt-1 -mr-1 flex items-center justify-center rounded-lg text-white/65 hover:bg-white/10 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h2
              id="product-modal-title"
              className="font-display text-xl sm:text-2xl font-semibold text-white mt-2 leading-snug"
            >
              {product.name}
            </h2>

            {product.tag && (
              <p className="text-xs font-semibold text-[#FACC15] mt-2">{product.tag}</p>
            )}

            <p className="text-sm text-white/75 leading-relaxed mt-4">
              {product.description || 'Свежая продукция магазина «Пикник» в Кандалакше.'}
            </p>

            {variants.length > 0 && (
              <div className="mt-4">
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
          </div>

          <div className="pt-4 border-t border-white/10">
            <div className="flex items-baseline justify-between mb-4">
              <span className="text-sm text-white/70">
                {isWholeFish
                  ? `Стоимость (~${formatQuantity(effectiveQty, 'кг')})`
                  : `Стоимость (${formatQuantity(quantity, product.unit)})`}
              </span>
              <span className="text-2xl font-semibold text-[#FACC15] tabular-nums">
                {isWholeFish ? '~' : ''}
                {formatPrice(Math.round(unitPrice * effectiveQty))}
              </span>
            </div>

            {product.inStock ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="inline-flex items-center justify-between sm:justify-start border border-white/15 rounded-lg bg-[#0C0D0D] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (isWholeFish) {
                        setFishCount((c) => Math.max(1, c - 1));
                      } else {
                        setQuantity((q) => Math.max(minOrd, Math.round((q - step) * 10) / 10));
                      }
                    }}
                    aria-label="Уменьшить количество"
                    className="w-11 h-11 flex items-center justify-center text-white hover:text-[#FACC15] rounded-l-lg transition-transform active:scale-90 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="min-w-[68px] px-2 text-center text-sm font-semibold tabular-nums text-white">
                    {isWholeFish
                      ? `${fishCount} ${pluralizeRu(fishCount, 'рыбина', 'рыбины', 'рыбин')}`
                      : formatQuantity(quantity, product.unit)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (isWholeFish) {
                        setFishCount((c) => c + 1);
                      } else {
                        setQuantity((q) => Math.round((q + step) * 10) / 10);
                      }
                    }}
                    aria-label="Увеличить количество"
                    className="w-11 h-11 flex items-center justify-center text-white hover:text-[#FACC15] rounded-r-lg transition-transform active:scale-90 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAdd}
                  className="w-full sm:flex-1 h-11 px-5 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] active:scale-95 transition-transform duration-150 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-md"
                >
                  {justAdded ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Добавлено</span>
                    </>
                  ) : (
                    <span>Добавить в корзину</span>
                  )}
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#0C0D0D] text-sm text-white/65 text-center">
                Товар временно отсутствует
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
