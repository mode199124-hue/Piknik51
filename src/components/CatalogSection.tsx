import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Plus, Minus, X, ArrowUpDown, LayoutGrid, List, Square } from 'lucide-react';
import {
  Category,
  Product,
  formatPrice,
  formatQuantity,
  getMinOrder,
  getProductDisplayPrice,
  getProductStep,
  isWholeFishSizeProduct,
  normalizeSearchText,
} from '../types/store';
import { ResilientImage } from './ResilientImage';

interface CatalogSectionProps {
  categories: Category[];
  products: Product[];
  activeCategory: string;
  compactTop?: boolean;
  onChangeCategory: (categoryId: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onUpdateQuantity: (cartKey: string, delta: number) => void;
  getProductQuantity: (productId: string) => number;
  onSearchTrack?: (query: string) => void;
}

type SortOrder = 'random' | 'popular' | 'price-asc' | 'price-desc';
type MobileCatalogView = 'grid2' | 'list' | 'grid1';

const PAGE_SIZE = 24;
const MOBILE_VIEW_STORAGE_KEY = 'piknik51_mobile_catalog_view_v1';

function getInitialMobileView(): MobileCatalogView {
  try {
    const saved = localStorage.getItem(MOBILE_VIEW_STORAGE_KEY);
    if (saved === 'grid2' || saved === 'list' || saved === 'grid1') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'grid2';
}

function getSeededProductRank(id: string, seed: number): number {
  let hash = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  return hash >>> 0;
}

export function CatalogSection({
  categories,
  products,
  activeCategory,
  compactTop = false,
  onChangeCategory,
  onSelectProduct,
  onQuickAdd,
  onUpdateQuantity,
  getProductQuantity,
  onSearchTrack,
}: CatalogSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubcategory, setActiveSubcategory] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('random');
  const [mobileView, setMobileView] = useState<MobileCatalogView>(() => getInitialMobileView());
  const [visitSeed] = useState<number>(() => Math.floor(Math.random() * 0xffffffff));
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const lastTrackedQueryRef = useRef('');

  const handleMobileViewChange = (nextView: MobileCatalogView) => {
    setMobileView(nextView);
    try {
      localStorage.setItem(MOBILE_VIEW_STORAGE_KEY, nextView);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2 || !onSearchTrack) return;
    if (trimmed.toLowerCase() === lastTrackedQueryRef.current) return;
    const timer = window.setTimeout(() => {
      lastTrackedQueryRef.current = trimmed.toLowerCase();
      onSearchTrack(trimmed);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [searchQuery, onSearchTrack]);

  // Only display active storefront items (inactive/zero-price items remain editable in Admin)
  const storefrontProducts = useMemo(
    () => products.filter((p) => p.inStock && p.price > 0),
    [products],
  );

  // Subcategories available inside current category
  const availableSubcategories = useMemo(() => {
    if (activeCategory === 'all') return [];
    const subs = new Set<string>();
    for (const p of storefrontProducts) {
      if (p.categoryId === activeCategory && p.subcategory) {
        subs.add(p.subcategory);
      }
    }
    return Array.from(subs);
  }, [storefrontProducts, activeCategory]);

  useEffect(() => {
    setActiveSubcategory('all');
    setVisibleCount(PAGE_SIZE);
  }, [activeCategory]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeSubcategory, searchQuery, sortOrder]);

  const filteredProducts = useMemo(() => {
    const query = normalizeSearchText(searchQuery);

    const list = storefrontProducts.filter((product) => {
      const matchesCategory =
        activeCategory === 'all' || product.categoryId === activeCategory;
      const matchesSub =
        activeSubcategory === 'all' || product.subcategory === activeSubcategory;
      const matchesQuery =
        !query ||
        normalizeSearchText(product.name).includes(query) ||
        normalizeSearchText(product.categoryName).includes(query) ||
        (product.subcategory && normalizeSearchText(product.subcategory).includes(query)) ||
        normalizeSearchText(product.description).includes(query);
      return matchesCategory && matchesSub && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'price-asc') {
        return getProductDisplayPrice(a) - getProductDisplayPrice(b);
      }
      if (sortOrder === 'price-desc') {
        return getProductDisplayPrice(b) - getProductDisplayPrice(a);
      }
      if (sortOrder === 'popular') {
        return b.popularScore - a.popularScore;
      }
      return getSeededProductRank(a.id, visitSeed) - getSeededProductRank(b.id, visitSeed);
    });
  }, [storefrontProducts, activeCategory, activeSubcategory, searchQuery, sortOrder, visitSeed]);

  const visibleProducts = filteredProducts.slice(0, visibleCount);
  const hasMore = visibleCount < filteredProducts.length;

  const gridContainerClass =
    mobileView === 'grid2'
      ? 'grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-6 lg:gap-8 mt-4 sm:mt-6'
      : mobileView === 'list'
        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-6 lg:gap-8 mt-4 sm:mt-6'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 lg:gap-8 mt-4 sm:mt-6';

  return (
    <section
      id="catalog"
      className={`${compactTop ? 'pt-4 pb-12 sm:pt-6 sm:pb-14 lg:pt-10 lg:pb-20' : 'py-8 sm:py-14 lg:py-20'} bg-[#111212] text-white overflow-x-clip`}
    >
      <div className="max-w-[1200px] mx-auto px-3 sm:px-6 lg:px-8">
        {/* Search, Sort & Mobile View Switcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-end gap-3 sm:gap-6 mb-4 sm:mb-8">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full md:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search
                className="w-4 h-4 text-white/50 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по каталогу..."
                aria-label="Поиск по каталогу"
                className="w-full h-10 sm:h-11 pl-10 pr-9 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/45 focus:outline-none focus:ring-2 focus:ring-[#FACC15] focus:border-transparent"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Очистить поиск"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-white/50 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 sm:contents">
              <div className="relative flex-1 min-w-0 sm:flex-initial">
                <ArrowUpDown
                  className="w-4 h-4 text-white/50 absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  aria-label="Сортировка товаров"
                  className="w-full h-10 sm:h-11 pl-9 sm:pl-10 pr-7 sm:pr-8 rounded-lg border border-white/15 bg-[#171918] text-xs sm:text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15] cursor-pointer truncate"
                >
                  <option value="random">Вперемешку (новые каждый раз)</option>
                  <option value="popular">По популярности</option>
                  <option value="price-asc">Сначала дешевле</option>
                  <option value="price-desc">Сначала дороже</option>
                </select>
              </div>

              {/* Mobile-only layout mode switcher */}
              <div
                role="group"
                aria-label="Вид каталога на телефоне"
                className="sm:hidden inline-flex items-center p-0.5 rounded-lg border border-white/15 bg-[#171918] h-10 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => handleMobileViewChange('grid2')}
                  aria-pressed={mobileView === 'grid2'}
                  aria-label="Сетка: 2 товара в ряд"
                  title="2 в ряд"
                  className={`w-9 h-9 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                    mobileView === 'grid2'
                      ? 'bg-[#FACC15] text-[#0C0D0D]'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileViewChange('list')}
                  aria-pressed={mobileView === 'list'}
                  aria-label="Компактный список"
                  title="Список"
                  className={`w-9 h-9 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                    mobileView === 'list'
                      ? 'bg-[#FACC15] text-[#0C0D0D]'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMobileViewChange('grid1')}
                  aria-pressed={mobileView === 'grid1'}
                  aria-label="Крупные карточки по 1 в ряд"
                  title="Крупно"
                  className={`w-9 h-9 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                    mobileView === 'grid1'
                      ? 'bg-[#FACC15] text-[#0C0D0D]'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Square className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Category Tabs aligned right below slim mobile/desktop header */}
        <div className="sticky top-[45px] md:top-[53px] z-30 bg-[#111212]/95 backdrop-blur-md -mx-3 px-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2 sm:py-3 mb-3 sm:mb-5 border-y border-white/10">
          <div
            role="tablist"
            aria-label="Категории товаров"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeCategory === 'all'}
              onClick={() => {
                onChangeCategory('all');
                document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[40px] text-xs sm:text-sm font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeCategory === 'all'
                  ? 'bg-[#FACC15] text-[#0C0D0D] font-semibold'
                  : 'text-white/75 hover:text-white hover:bg-[#171918]'
              }`}
            >
              Все товары
            </button>

            {categories.map((category) => {
              const isActive = activeCategory === category.id;
              return (
                <button
                  key={category.id}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => {
                    onChangeCategory(category.id);
                    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-h-[34px] sm:min-h-[40px] text-xs sm:text-sm font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#FACC15] text-[#0C0D0D] font-semibold'
                      : 'text-white/75 hover:text-white hover:bg-[#171918]'
                  }`}
                >
                  {category.name}
                </button>
              );
            })}
          </div>

          {/* Optional Subcategory Filter Row */}
          {availableSubcategories.length > 0 && (
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto sm:flex-wrap pt-2 mt-2 sm:pt-2.5 sm:mt-2.5 border-t border-white/10 pb-0.5">
              <button
                type="button"
                onClick={() => setActiveSubcategory('all')}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSubcategory === 'all'
                    ? 'bg-[#FACC15] text-[#0C0D0D] font-semibold'
                    : 'bg-[#171918] border border-white/10 text-white/75 hover:text-white'
                }`}
              >
                Все подкатегории
              </button>
              {availableSubcategories.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setActiveSubcategory(sub)}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubcategory === sub
                      ? 'bg-[#FACC15] text-[#0C0D0D] font-semibold'
                      : 'bg-[#171918] border border-white/10 text-white/75 hover:text-white'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Grid */}
        {visibleProducts.length === 0 ? (
          <div className="bg-[#171918] border border-white/10 rounded-xl py-16 px-6 text-center mt-4">
            <p className="text-base font-medium text-white">
              По запросу «{searchQuery}» ничего не найдено
            </p>
            <p className="text-sm text-white/65 mt-1 mb-5">
              Попробуйте изменить формулировку или сбросить фильтр категорий
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveSubcategory('all');
                onChangeCategory('all');
              }}
              className="px-4 py-2.5 min-h-[40px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
            >
              Показать весь каталог
            </button>
          </div>
        ) : (
          <>
            <div className={gridContainerClass}>
              {visibleProducts.map((product) => {
                const qtyInCart = getProductQuantity(product.id);
                const step = getProductStep(product);
                const hasVariants = Boolean(product.variants && product.variants.length > 0);
                const displayPrice = getProductDisplayPrice(product);
                const hasVariedPrices =
                  hasVariants &&
                  new Set(product.variants!.map((v) => v.price)).size > 1;
                const isMobileCompactGrid = mobileView === 'grid2';
                const isMobileList = mobileView === 'list';
                const hasSimpleQtyStepper = qtyInCart > 0 && !hasVariants;

                return (
                  <article
                    key={product.id}
                    className={`group bg-[#171918] border border-white/10 rounded-xl overflow-hidden flex transition-all duration-200 hover:-translate-y-0.5 hover:border-[#FACC15]/50 ${
                      isMobileList
                        ? 'flex-row items-center p-2.5 gap-3 sm:flex-col sm:items-stretch sm:p-0 sm:gap-0'
                        : 'flex-col'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className={`relative bg-[#0C0D0D] overflow-hidden text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FACC15] ${
                        isMobileList
                          ? 'w-20 h-20 rounded-lg shrink-0 sm:w-full sm:h-auto sm:rounded-none sm:aspect-[4/3]'
                          : 'aspect-[4/3] w-full'
                      }`}
                    >
                      <ResilientImage
                        src={product.image}
                        alt={product.name}
                        fallbackLabel={product.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </button>

                    <div
                      className={`flex-1 min-w-0 flex flex-col justify-between ${
                        isMobileList
                          ? 'gap-1.5 sm:p-5 sm:gap-4'
                          : isMobileCompactGrid
                            ? 'p-2.5 sm:p-5 gap-2 sm:gap-4'
                            : 'p-5 gap-4'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`flex items-center justify-between gap-1.5 text-white/55 ${
                            isMobileCompactGrid
                              ? 'text-[10px] sm:text-xs mb-0.5 sm:mb-1.5'
                              : isMobileList
                                ? 'text-[11px] sm:text-xs mb-0.5 sm:mb-1.5'
                                : 'text-xs mb-1.5'
                          }`}
                        >
                          <span className="truncate">
                            {product.subcategory || product.categoryName}
                          </span>
                          {product.tag && (
                            <span
                              className={`text-[#FACC15] font-semibold whitespace-nowrap shrink-0 ${
                                isMobileCompactGrid ? 'hidden sm:inline' : ''
                              }`}
                            >
                              {product.tag}
                            </span>
                          )}
                        </div>

                        <h3
                          className={`font-semibold text-white leading-snug ${
                            isMobileCompactGrid
                              ? 'text-[13px] sm:text-base line-clamp-2 sm:line-clamp-none'
                              : isMobileList
                                ? 'text-sm sm:text-base line-clamp-2 sm:line-clamp-none'
                                : 'text-base'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="text-left hover:text-[#FACC15] transition-colors cursor-pointer"
                          >
                            {product.name}
                          </button>
                        </h3>

                        {product.description && (
                          <p
                            className={`text-xs text-white/65 mt-1.5 line-clamp-2 leading-relaxed ${
                              mobileView === 'grid1' ? '' : 'hidden sm:block'
                            }`}
                          >
                            {product.description}
                          </p>
                        )}

                        {hasVariants && (
                          <>
                            <p
                              className={`mt-1 text-[11px] text-white/50 truncate ${
                                mobileView === 'grid1' ? 'hidden' : 'sm:hidden'
                              }`}
                            >
                              {product.variants!.map((v) => v.label).join(' · ')}
                            </p>
                            <div
                              className={`mt-2.5 flex-wrap gap-1.5 ${
                                mobileView === 'grid1' ? 'flex' : 'hidden sm:flex'
                              }`}
                            >
                              {product.variants!.map((v) => (
                                <span
                                  key={v.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0C0D0D] border border-white/10 text-[11px] text-white/85 tabular-nums"
                                >
                                  <span className="text-white/60">{v.label}:</span>
                                  <span className="font-semibold text-[#FACC15]">
                                    {formatPrice(v.price)}
                                  </span>
                                </span>
                              ))}
                            </div>
                          </>
                        )}
                      </div>

                      <div
                        className={
                          isMobileList
                            ? 'pt-0.5 sm:pt-3 sm:border-t sm:border-white/10 flex items-center justify-between gap-2 sm:gap-3'
                            : isMobileCompactGrid && hasSimpleQtyStepper
                              ? 'pt-2 sm:pt-3 border-t border-white/10 flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3'
                              : isMobileCompactGrid
                                ? 'pt-2 sm:pt-3 border-t border-white/10 flex items-center justify-between gap-1.5 sm:gap-3'
                                : 'pt-3 border-t border-white/10 flex items-center justify-between gap-3'
                        }
                      >
                        <div className="min-w-0">
                          <div
                            className={`font-semibold text-[#FACC15] tabular-nums leading-tight truncate ${
                              isMobileCompactGrid || isMobileList
                                ? 'text-sm sm:text-base'
                                : 'text-base'
                            }`}
                          >
                            {hasVariedPrices ? `от ${formatPrice(displayPrice)}` : formatPrice(displayPrice)}
                          </div>
                          <div
                            className={`text-white/55 leading-tight ${
                              isMobileCompactGrid || isMobileList
                                ? 'text-[10px] sm:text-xs'
                                : 'text-xs'
                            }`}
                          >
                            за {product.unit}
                          </div>
                        </div>

                        {hasSimpleQtyStepper ? (
                          <div
                            className={`inline-flex items-center border border-[#FACC15]/40 rounded-lg bg-[#0C0D0D] ${
                              isMobileCompactGrid
                                ? 'w-full justify-between sm:w-auto sm:justify-start'
                                : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(product.id, -step)}
                              aria-label={`Уменьшить количество: ${product.name}`}
                              className={`flex items-center justify-center text-white hover:text-[#FACC15] rounded-l-lg transition-transform active:scale-90 cursor-pointer ${
                                isMobileCompactGrid || isMobileList
                                  ? 'w-9 h-9 sm:w-10 sm:h-10'
                                  : 'w-10 h-10'
                              }`}
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span
                              className={`px-1 text-center text-xs font-semibold tabular-nums text-white ${
                                isMobileList ? 'min-w-[44px] sm:min-w-[52px]' : 'min-w-[48px] sm:min-w-[52px]'
                              }`}
                            >
                              {formatQuantity(qtyInCart, product.unit)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(product.id, step)}
                              aria-label={`Увеличить количество: ${product.name}`}
                              className={`flex items-center justify-center text-white hover:text-[#FACC15] rounded-r-lg transition-transform active:scale-90 cursor-pointer ${
                                isMobileCompactGrid || isMobileList
                                  ? 'w-9 h-9 sm:w-10 sm:h-10'
                                  : 'w-10 h-10'
                              }`}
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onQuickAdd(product)}
                            aria-label={
                              qtyInCart > 0
                                ? `Добавить ещё ${product.name}, сейчас в корзине ${formatQuantity(qtyInCart, product.unit)}`
                                : `Добавить в корзину: ${product.name}`
                            }
                            className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#FACC15] text-[#0C0D0D] font-semibold hover:bg-[#EAB308] active:scale-90 transition-transform duration-150 whitespace-nowrap shrink-0 cursor-pointer shadow-md ${
                              isMobileCompactGrid
                                ? 'h-9 min-w-[38px] px-2.5 sm:px-4 sm:py-2 sm:min-h-[40px] text-xs sm:text-sm'
                                : isMobileList
                                  ? 'h-9 px-3 sm:px-4 sm:py-2 sm:min-h-[40px] text-xs sm:text-sm'
                                  : 'px-4 py-2 min-h-[40px] text-sm'
                            }`}
                          >
                            <Plus className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                            {isMobileCompactGrid ? (
                              <>
                                {qtyInCart > 0 && (
                                  <span className="sm:hidden text-[11px] font-bold tabular-nums">
                                    {formatQuantity(qtyInCart, product.unit)}
                                  </span>
                                )}
                                <span className="hidden sm:inline">
                                  {qtyInCart > 0
                                    ? `В корзине ${isWholeFishSizeProduct(product) ? '~' : ''}${formatQuantity(qtyInCart, product.unit)}`
                                    : 'В корзину'}
                                </span>
                              </>
                            ) : isMobileList ? (
                              <>
                                {qtyInCart > 0 && (
                                  <span className="sm:hidden text-[11px] font-bold tabular-nums">
                                    {formatQuantity(qtyInCart, product.unit)}
                                  </span>
                                )}
                                <span className="hidden sm:inline">
                                  {qtyInCart > 0
                                    ? `В корзине ${isWholeFishSizeProduct(product) ? '~' : ''}${formatQuantity(qtyInCart, product.unit)}`
                                    : 'В корзину'}
                                </span>
                              </>
                            ) : (
                              <span>
                                {qtyInCart > 0
                                  ? `В корзине ${isWholeFishSizeProduct(product) ? '~' : ''}${formatQuantity(qtyInCart, product.unit)}`
                                  : 'В корзину'}
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {hasMore && (
              <div className="mt-8 sm:mt-10 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="px-6 py-3 min-h-[44px] rounded-lg border border-white/15 bg-[#171918] text-sm font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] transition-colors cursor-pointer"
                >
                  Показать ещё
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
