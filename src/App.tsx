import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CartItem,
  Category,
  DEFAULT_STORE_SETTINGS,
  Order,
  Product,
  ProductVariant,
  StoreSettings,
  getCartItemUnitPrice,
  getInitialOrderWeight,
} from './types/store';
import { ExternalLink } from 'lucide-react';
import { Header } from './components/Header';
import { HeroCategorySlider } from './components/HeroCategorySlider';
import { CatalogSection } from './components/CatalogSection';
import { DeliverySection } from './components/DeliverySection';
import { Footer } from './components/Footer';
import { ProductModal } from './components/ProductModal';
import { WeightPickerModal } from './components/WeightPickerModal';
import { CartDrawer } from './components/CartDrawer';
import { OrderHistoryModal } from './components/OrderHistoryModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { ActiveOrderTracker } from './components/ActiveOrderTracker';
import { PwaInstallModal } from './components/PwaInstallModal';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { useMiniApp } from './hooks/useMiniApp';

const CART_STORAGE_KEY = 'piknik51_cart_v2';
const MY_ORDER_REFS_KEY = 'piknik51_my_order_refs_v2';
const VISITOR_ID_STORAGE_KEY = 'piknik_visitor_id_v1';
const VISIT_PING_SESSION_KEY = 'piknik_visit_ping_ts';

interface MyOrderRef {
  id: string;
  viewToken: string;
}

function isAdminLocation(): boolean {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const search = new URLSearchParams(window.location.search);
  return path === '/admin' || path === '/admin/' || hash === '#admin' || search.has('admin');
}

export default function App() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const isOnline = useOnlineStatus();
  const { isInstalled: isPwaInstalled } = usePWAInstall();

  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [myOrderRefs, setMyOrderRefs] = useState<MyOrderRef[]>(() => {
    try {
      const saved = localStorage.getItem(MY_ORDER_REFS_KEY);
      return saved ? (JSON.parse(saved) as MyOrderRef[]) : [];
    } catch {
      return [];
    }
  });

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [weightPickerProduct, setWeightPickerProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(() => isAdminLocation());
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [isPwaOpen, setIsPwaOpen] = useState(false);
  const [finishingOrderId, setFinishingOrderId] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const hasOpenOverlay = Boolean(
    weightPickerProduct ||
      selectedProduct ||
      isCartOpen ||
      isHistoryOpen ||
      isPrivacyOpen ||
      isPwaOpen ||
      isAdminOpen,
  );

  const handleMiniAppBack = useCallback(() => {
    if (weightPickerProduct) {
      setWeightPickerProduct(null);
    } else if (selectedProduct) {
      setSelectedProduct(null);
    } else if (isCartOpen) {
      setIsCartOpen(false);
    } else if (isHistoryOpen) {
      setIsHistoryOpen(false);
    } else if (isPrivacyOpen) {
      setIsPrivacyOpen(false);
    } else if (isPwaOpen) {
      setIsPwaOpen(false);
    } else if (isAdminOpen) {
      setIsAdminOpen(false);
    }
  }, [
    weightPickerProduct,
    selectedProduct,
    isCartOpen,
    isHistoryOpen,
    isPrivacyOpen,
    isPwaOpen,
    isAdminOpen,
  ]);

  const {
    isMiniApp,
    miniAppPlatform,
    miniAppUserName,
    miniAppUserId,
    miniAppUserHandle,
  } = useMiniApp({
    hasOpenOverlay,
    onBack: handleMiniAppBack,
  });
  const isAppMode = isPwaInstalled || isMiniApp;

  const hasTrackedVisitRef = useRef(false);
  const platformSnapshotRef = useRef<'web' | 'pwa' | 'telegram' | 'max'>('web');
  platformSnapshotRef.current =
    miniAppPlatform === 'telegram'
      ? 'telegram'
      : miniAppPlatform === 'max'
        ? 'max'
        : isPwaInstalled
          ? 'pwa'
          : 'web';

  useEffect(() => {
    if (hasTrackedVisitRef.current || isAdminLocation()) return;

    const timer = window.setTimeout(() => {
      if (hasTrackedVisitRef.current || isAdminLocation()) return;
      try {
        const lastPingRaw = sessionStorage.getItem(VISIT_PING_SESSION_KEY);
        const lastPing = lastPingRaw ? Number(lastPingRaw) : 0;
        if (lastPing && Date.now() - lastPing < 5000) {
          hasTrackedVisitRef.current = true;
          return;
        }
        sessionStorage.setItem(VISIT_PING_SESSION_KEY, String(Date.now()));
      } catch {
        // Ignore sessionStorage errors
      }

      hasTrackedVisitRef.current = true;

      let visitorId = '';
      try {
        visitorId = localStorage.getItem(VISITOR_ID_STORAGE_KEY) || '';
        if (!/^[a-zA-Z0-9_-]{6,64}$/.test(visitorId)) {
          visitorId =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
          localStorage.setItem(VISITOR_ID_STORAGE_KEY, visitorId);
        }
      } catch {
        visitorId = '';
      }

      void fetch('/api/analytics/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId: visitorId || undefined,
          platform: platformSnapshotRef.current,
        }),
        keepalive: true,
      }).catch(() => {
        // Ignore transient analytics failures
      });
    }, 800);

    return () => window.clearTimeout(timer);
  }, []);

  const refreshStore = useCallback(async () => {
    try {
      const res = await fetch('/api/store');
      if (!res.ok) return;
      const data = (await res.json()) as {
        categories: Category[];
        products: Product[];
        settings?: StoreSettings;
      };
      const nextCategories = data.categories || [];
      const nextProducts = data.products || [];
      setCategories(nextCategories);
      setProducts(nextProducts);
      if (data.settings) {
        setSettings(data.settings);
      }

      // Automatically sync active cart items with updated product prices & variants
      setCartItems((prev) =>
        prev.map((item) => {
          const liveProduct = nextProducts.find((p) => p.id === item.product.id);
          if (!liveProduct) return item;
          const liveVariant =
            item.variantId && liveProduct.variants?.length
              ? liveProduct.variants.find((v) => v.id === item.variantId)
              : undefined;
          return {
            ...item,
            product: liveProduct,
            variantLabel: liveVariant ? liveVariant.label : item.variantLabel,
          };
        }),
      );
    } catch {
      // Keep current state on transient network failure
    }
  }, []);

  const refreshMyOrders = useCallback(async (refsOverride?: MyOrderRef[]) => {
    const refs = refsOverride ?? myOrderRefs;
    if (refs.length === 0) {
      setMyOrders([]);
      return;
    }
    try {
      const res = await fetch('/api/orders/my', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: refs }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as Order[];
      if (Array.isArray(data)) {
        setMyOrders(data);
      }
    } catch {
      // Keep cached orders
    }
  }, [myOrderRefs]);

  const refreshAdminOrders = useCallback(async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : adminToken;
    try {
      const res = await fetch('/api/orders', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const data = (await res.json()) as Order[];
      setAdminOrders(Array.isArray(data) ? data : []);
    } catch {
      // Keep current orders
    }
  }, [adminToken]);

  useEffect(() => {
    refreshStore();
    refreshMyOrders();
  }, [refreshStore, refreshMyOrders]);

  // Live SSE stream keeps backend Telegram poller active whenever site is open & pushes instant order updates
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let source: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      if (source) {
        source.close();
      }
      source = new EventSource('/api/live-events');
      source.addEventListener('orders', () => {
        if (myOrderRefs.length > 0) {
          void refreshMyOrders();
        }
        if (isAdminOpen && adminToken) {
          void refreshAdminOrders();
        }
      });
    };

    connect();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        if (!source || source.readyState === EventSource.CLOSED) {
          connect();
        }
        if (myOrderRefs.length > 0) {
          void refreshMyOrders();
        }
        if (isAdminOpen && adminToken) {
          void refreshAdminOrders();
        }
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
      if (source) {
        source.close();
      }
    };
  }, [myOrderRefs.length, isAdminOpen, adminToken, refreshMyOrders, refreshAdminOrders]);

  // Fallback polling in background while customer has active tracked orders
  const activeTrackedOrders = myOrders.filter((o) => !o.trackingFinished);
  const shouldPollTracking =
    activeTrackedOrders.length > 0 || ((isHistoryOpen || isCartOpen) && myOrderRefs.length > 0);

  useEffect(() => {
    if (!shouldPollTracking) return;
    const timer = window.setInterval(() => {
      void refreshMyOrders();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [shouldPollTracking, refreshMyOrders]);

  useEffect(() => {
    const handleHashOrPop = () => {
      if (isAdminLocation()) {
        setIsAdminOpen(true);
      }
    };
    window.addEventListener('hashchange', handleHashOrPop);
    window.addEventListener('popstate', handleHashOrPop);
    return () => {
      window.removeEventListener('hashchange', handleHashOrPop);
      window.removeEventListener('popstate', handleHashOrPop);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    try {
      localStorage.setItem(MY_ORDER_REFS_KEY, JSON.stringify(myOrderRefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [myOrderRefs]);

  const handleAddToCart = (
    product: Product,
    quantity?: number,
    variant?: ProductVariant,
  ) => {
    const qtyToAdd = quantity ?? getInitialOrderWeight(product);
    const chosenVariant =
      variant || (product.variants && product.variants.length > 0 ? product.variants[0] : undefined);
    const key = chosenVariant ? `${product.id}__${chosenVariant.id}` : product.id;

    setCartItems((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        const nextQty = Math.round((existing.quantity + qtyToAdd) * 10) / 10;
        return prev.map((item) =>
          item.key === key
            ? {
                ...item,
                product,
                variantId: chosenVariant?.id ?? item.variantId,
                variantLabel: chosenVariant?.label ?? item.variantLabel,
                quantity: nextQty,
              }
            : item,
        );
      }
      return [
        ...prev,
        {
          key,
          product,
          quantity: Math.round(qtyToAdd * 10) / 10,
          ...(chosenVariant
            ? { variantId: chosenVariant.id, variantLabel: chosenVariant.label }
            : {}),
        },
      ];
    });
  };

  const handleUpdateQuantity = (key: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const nextQty = Math.round((item.quantity + delta) * 10) / 10;
          return { ...item, quantity: nextQty };
        })
        .filter((item) => item.quantity >= 0.09),
    );
  };

  const handleRemoveItem = (key: string) => {
    setCartItems((prev) => prev.filter((item) => item.key !== key));
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  const handleOrderCreated = (order: Order) => {
    setMyOrders((prev) => [order, ...prev]);
    if (order.viewToken) {
      setMyOrderRefs((prev) => [{ id: order.id, viewToken: order.viewToken! }, ...prev]);
    }
  };

  const handleFinishTracking = async (orderId: string) => {
    const ref = myOrderRefs.find((r) => r.id === orderId);
    setFinishingOrderId(orderId);
    try {
      if (ref) {
        const res = await fetch('/api/orders/finish-tracking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: ref.id, viewToken: ref.viewToken }),
        });
        if (res.ok) {
          const data = (await res.json()) as { order?: Order };
          if (data.order) {
            setMyOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
            return;
          }
        }
      }
      setMyOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, trackingFinished: true, trackingFinishedAt: new Date().toISOString() }
            : o,
        ),
      );
    } catch {
      setMyOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, trackingFinished: true, trackingFinishedAt: new Date().toISOString() }
            : o,
        ),
      );
    } finally {
      setFinishingOrderId(null);
    }
  };

  const handleRepeatOrder = (order: Order) => {
    const restored: CartItem[] = [];
    for (const orderItem of order.items) {
      const liveProduct = products.find((p) => p.id === orderItem.productId);
      const productObj: Product = liveProduct || {
        id: orderItem.productId,
        name: orderItem.name,
        categoryId: '19216',
        categoryName: 'Каталог',
        price: orderItem.price,
        unit: orderItem.unit,
        minOrder: orderItem.unit === 'кг' ? 0.5 : 1,
        description: '',
        image: orderItem.image,
        inStock: true,
        popularScore: 100,
      };
      const key = orderItem.variantId
        ? `${productObj.id}__${orderItem.variantId}`
        : productObj.id;
      const liveVariant =
        orderItem.variantId && productObj.variants?.length
          ? productObj.variants.find((v) => v.id === orderItem.variantId)
          : undefined;
      restored.push({
        key,
        product: productObj,
        quantity: orderItem.quantity,
        ...(orderItem.variantId
          ? {
              variantId: orderItem.variantId,
              variantLabel: liveVariant ? liveVariant.label : orderItem.variantLabel,
            }
          : {}),
      });
    }
    setCartItems(restored);
    setIsHistoryOpen(false);
    setIsCartOpen(true);
  };

  const getProductQuantity = (productId: string) => {
    return cartItems
      .filter((item) => item.product.id === productId)
      .reduce((sum, item) => Math.round((sum + item.quantity) * 10) / 10, 0);
  };

  const totalItems = cartItems.length;
  const subtotal = Math.round(
    cartItems.reduce((sum, item) => sum + getCartItemUnitPrice(item) * item.quantity, 0),
  );

  return (
    <div id="top" className="min-h-screen flex flex-col bg-[#0C0D0D] text-white">
      {settings.announcementEnabled && (
        <div className="bg-gradient-to-r from-[#FACC15] via-[#EAB308] to-[#FACC15] text-[#0C0D0D] px-4 py-2 text-xs sm:text-sm font-bold text-center flex items-center justify-center gap-2 flex-wrap shadow-sm z-50">
          <span>{settings.announcementText}</span>
          {settings.announcementLinkUrl && (
            <a
              href={settings.announcementLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 bg-[#0C0D0D] text-[#FACC15] px-3 py-1 rounded-md text-xs font-bold hover:bg-black transition-colors shadow cursor-pointer"
            >
              <span>{settings.announcementLinkText || 'Подробнее'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      <Header
        totalItems={totalItems}
        subtotal={subtotal}
        activeTrackedCount={activeTrackedOrders.length}
        isPwaInstalled={isAppMode}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenHistory={() => {
          refreshMyOrders();
          setIsHistoryOpen(true);
        }}
        onOpenPwa={() => setIsPwaOpen(true)}
      />

      <main className="flex-1 overflow-x-clip">
        {!isAppMode && (
          <HeroCategorySlider
            categories={categories}
            products={products}
            isPwaInstalled={isAppMode}
            onSelectCategory={(catId) => setActiveCategory(catId)}
          />
        )}
        <CatalogSection
          categories={categories}
          products={products}
          activeCategory={activeCategory}
          compactTop={isAppMode}
          onChangeCategory={setActiveCategory}
          onSelectProduct={(product) => setSelectedProduct(product)}
          onQuickAdd={(product) => {
            if (product.unit === 'шт') {
              handleAddToCart(product);
            } else {
              setWeightPickerProduct(product);
            }
          }}
          onUpdateQuantity={handleUpdateQuantity}
          getProductQuantity={getProductQuantity}
        />
        <DeliverySection />
      </main>

      <Footer
        isPwaInstalled={isAppMode}
        onOpenPrivacy={() => setIsPrivacyOpen(true)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOpenPwa={() => setIsPwaOpen(true)}
      />

      <WeightPickerModal
        product={weightPickerProduct}
        onClose={() => setWeightPickerProduct(null)}
        onConfirmAdd={handleAddToCart}
      />

      <ProductModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        items={cartItems}
        liveOrders={myOrders}
        finishingOrderId={finishingOrderId}
        defaultCustomerName={miniAppUserName}
        miniAppPlatform={miniAppPlatform}
        miniAppUserId={miniAppUserId}
        miniAppUserHandle={miniAppUserHandle}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onOrderCreated={handleOrderCreated}
        onRepeatOrder={handleRepeatOrder}
        onFinishTracking={handleFinishTracking}
        onRefreshOrders={() => {
          void refreshMyOrders();
        }}
      />

      <OrderHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        orders={myOrders}
        finishingOrderId={finishingOrderId}
        onRepeatOrder={handleRepeatOrder}
        onFinishTracking={handleFinishTracking}
        onRefresh={() => {
          void refreshMyOrders();
        }}
      />

      <AdminPanelModal
        isOpen={isAdminOpen}
        onClose={() => {
          setIsAdminOpen(false);
          if (window.location.hash.toLowerCase() === '#admin') {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        }}
        categories={categories}
        products={products}
        orders={adminOrders}
        settings={settings}
        adminToken={adminToken}
        onAdminTokenChange={setAdminToken}
        onRefreshStore={refreshStore}
        onRefreshOrders={refreshAdminOrders}
      />

      <PrivacyPolicyModal
        isOpen={isPrivacyOpen}
        onClose={() => setIsPrivacyOpen(false)}
      />

      <PwaInstallModal
        isOpen={isPwaOpen}
        onClose={() => setIsPwaOpen(false)}
      />

      {!isCartOpen && !isHistoryOpen && !isAdminOpen && (
        <ActiveOrderTracker
          orders={myOrders}
          finishingOrderId={finishingOrderId}
          onFinishTracking={handleFinishTracking}
          onRefresh={() => {
            void refreshMyOrders();
          }}
          onOpenHistory={() => {
            void refreshMyOrders();
            setIsHistoryOpen(true);
          }}
        />
      )}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#FACC15] text-[#0C0D0D] px-3.5 py-2 text-xs font-semibold shadow-xl border border-black/20"
        >
          <span className="h-2 w-2 rounded-full bg-[#0C0D0D] animate-pulse" />
          <span>Нет подключения к интернету — показаны сохранённые данные</span>
        </div>
      )}
    </div>
  );
}
