import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  FolderOpen,
  MinusCircle,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityEventType,
  AnalyticsPlatform,
  VisitAnalyticsSummary,
  formatPrice,
  formatQuantity,
} from '../types/store';

type StatsPreset = 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom';
type DetailedTab = 'live' | 'funnel' | 'products';

interface DetailedAnalyticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  visitAnalytics: VisitAnalyticsSummary | null;
  statsPreset: StatsPreset;
  statsFrom: string;
  statsTo: string;
  validOrderCount: number;
  refreshing: boolean;
  onSelectPreset: (preset: Exclude<StatsPreset, 'custom'>) => void;
  onChangeFrom: (date: string) => void;
  onChangeTo: (date: string) => void;
  onRefresh: () => Promise<void>;
}

const PLATFORM_LABELS: Record<AnalyticsPlatform, string> = {
  web: 'Сайт',
  pwa: 'Приложение',
  telegram: 'Telegram',
  max: 'MAX',
};

const EVENT_META: Record<
  ActivityEventType,
  { label: string; colorClass: string }
> = {
  visit: { label: 'Зашёл на сайт', colorClass: 'text-sky-400 bg-sky-500/10 border-sky-500/30' },
  category_select: {
    label: 'Выбрал категорию',
    colorClass: 'text-white/80 bg-white/5 border-white/15',
  },
  search: { label: 'Искал в каталоге', colorClass: 'text-violet-300 bg-violet-500/10 border-violet-500/30' },
  product_view: {
    label: 'Открыл товар',
    colorClass: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
  },
  add_to_cart: {
    label: 'Добавил в корзину',
    colorClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
  },
  remove_from_cart: {
    label: 'Убрал из корзины',
    colorClass: 'text-rose-300 bg-rose-500/10 border-rose-500/30',
  },
  open_cart: {
    label: 'Открыл корзину',
    colorClass: 'text-[#FACC15] bg-[#FACC15]/10 border-[#FACC15]/30',
  },
  start_checkout: {
    label: 'Перешёл к оформлению',
    colorClass: 'text-[#FACC15] bg-[#FACC15]/15 border-[#FACC15]/40',
  },
  order_submit: {
    label: 'Оформил заказ',
    colorClass: 'text-[#0C0D0D] bg-[#FACC15] border-[#FACC15] font-semibold',
  },
};

function renderEventIcon(type: ActivityEventType) {
  switch (type) {
    case 'visit':
      return <Users className="w-3.5 h-3.5 shrink-0" />;
    case 'category_select':
      return <FolderOpen className="w-3.5 h-3.5 shrink-0" />;
    case 'search':
      return <Search className="w-3.5 h-3.5 shrink-0" />;
    case 'product_view':
      return <Eye className="w-3.5 h-3.5 shrink-0" />;
    case 'add_to_cart':
      return <ShoppingCart className="w-3.5 h-3.5 shrink-0" />;
    case 'remove_from_cart':
      return <MinusCircle className="w-3.5 h-3.5 shrink-0" />;
    case 'open_cart':
      return <ShoppingBag className="w-3.5 h-3.5 shrink-0" />;
    case 'start_checkout':
      return <TrendingUp className="w-3.5 h-3.5 shrink-0" />;
    case 'order_submit':
      return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
  }
}

function formatMskTime(ts: number): string {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

function formatShortVisitor(id: string): string {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '');
  return `#${clean.slice(-4).toUpperCase() || '0000'}`;
}

function formatRelativeSeconds(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} сек. назад`;
  const mins = Math.floor(diffSec / 60);
  return `${mins} мин. назад`;
}

export function DetailedAnalyticsModal({
  isOpen,
  onClose,
  visitAnalytics,
  statsPreset,
  statsFrom,
  statsTo,
  validOrderCount,
  refreshing,
  onSelectPreset,
  onChangeFrom,
  onChangeTo,
  onRefresh,
}: DetailedAnalyticsModalProps) {
  const [activeTab, setActiveTab] = useState<DetailedTab>('live');
  const [eventFilter, setEventFilter] = useState<'all' | 'cart' | 'views_search'>('all');

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  // Auto-refresh live feed every 4 seconds while detailed window is open
  useEffect(() => {
    if (!isOpen) return;
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isOpen, onRefresh]);

  const behavior = visitAnalytics?.behavior;

  const filteredEvents = useMemo(() => {
    const list = behavior?.recentEvents ?? [];
    if (eventFilter === 'cart') {
      return list.filter(
        (ev) =>
          ev.type === 'add_to_cart' ||
          ev.type === 'remove_from_cart' ||
          ev.type === 'open_cart' ||
          ev.type === 'start_checkout' ||
          ev.type === 'order_submit',
      );
    }
    if (eventFilter === 'views_search') {
      return list.filter(
        (ev) =>
          ev.type === 'product_view' ||
          ev.type === 'search' ||
          ev.type === 'category_select',
      );
    }
    return list;
  }, [behavior?.recentEvents, eventFilter]);

  if (!isOpen) return null;

  const activeNow = behavior?.activeVisitorsNow ?? [];
  const funnel = behavior?.funnel;
  const hourly = behavior?.hourlyActivity ?? [];
  const maxHourCount = Math.max(
    1,
    ...hourly.map((h) => Math.max(h.visits, h.adds, h.orders)),
  );

  const uniqueVisitors = visitAnalytics?.period.uniqueVisitors ?? 0;
  const effectiveOrders = funnel?.orderCount ?? validOrderCount;
  const conversionPct =
    uniqueVisitors > 0 ? ((effectiveOrders / uniqueVisitors) * 100).toFixed(1) : '0';

  const funnelSteps = [
    {
      label: 'Посетители сайта',
      visitors: funnel?.visits ?? uniqueVisitors,
      events: visitAnalytics?.period.totalViews ?? 0,
      eventsSuffix: 'просм.',
    },
    {
      label: 'Открывали товары',
      visitors: funnel?.productViewVisitors ?? 0,
      events: funnel?.productViewEvents ?? 0,
      eventsSuffix: 'откр.',
    },
    {
      label: 'Добавили в корзину',
      visitors: funnel?.addToCartVisitors ?? 0,
      events: funnel?.addToCartEvents ?? 0,
      eventsSuffix: 'добав.',
    },
    {
      label: 'Открыли корзину',
      visitors: funnel?.openCartVisitors ?? 0,
      events: funnel?.openCartEvents ?? 0,
      eventsSuffix: 'раз',
    },
    {
      label: 'Начали оформление',
      visitors: funnel?.checkoutVisitors ?? 0,
      events: funnel?.checkoutEvents ?? 0,
      eventsSuffix: 'раз',
    },
    {
      label: 'Оформили заказ',
      visitors: effectiveOrders,
      events: effectiveOrders,
      eventsSuffix: 'заказ.',
    },
  ];

  const baseFunnelCount = Math.max(1, funnelSteps[0].visitors);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detailed-analytics-title"
      onClick={onClose}
    >
      <div
        className="bg-[#121313] text-white border border-white/15 rounded-2xl w-full max-w-6xl h-[94vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#0C0D0D] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/40 flex items-center justify-center text-[#FACC15] shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="detailed-analytics-title"
                className="font-display text-base sm:text-lg font-semibold text-white truncate"
              >
                Подробная статистика и действия посетителей
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Онлайн сейчас (5 мин): {activeNow.length}
                </span>
                <span>·</span>
                <span className="tabular-nums">
                  Посетители: {uniqueVisitors} · В корзину:{' '}
                  {funnel?.addToCartEvents ?? 0} · Конверсия: {conversionPct}%
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть подробную статистику"
              className="w-9 h-9 flex items-center justify-center rounded-lg border border-white/15 bg-[#171918] text-white/75 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar & Sub-tabs */}
        <div className="px-4 sm:px-6 py-3 bg-[#151716] border-b border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Всё время' },
                { id: 'today', label: 'Сегодня' },
                { id: 'yesterday', label: 'Вчера' },
                { id: 'week', label: 'Неделя' },
                { id: 'month', label: 'Месяц' },
              ].map((btn) => {
                const active = statsPreset === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => onSelectPreset(btn.id as Exclude<StatsPreset, 'custom'>)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FACC15] text-[#0C0D0D] border-[#FACC15]'
                        : 'bg-[#0C0D0D] text-white/80 border-white/15 hover:border-[#FACC15]/50 hover:text-white'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#FACC15]" />
                <input
                  type="date"
                  value={statsFrom}
                  onChange={(e) => onChangeFrom(e.target.value)}
                  aria-label="С даты"
                  className="h-8 px-2.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                />
                <span className="text-xs text-white/45">—</span>
                <input
                  type="date"
                  value={statsTo}
                  onChange={(e) => onChangeTo(e.target.value)}
                  aria-label="По дату"
                  className="h-8 px-2.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                />
              </div>
            </div>
          </div>

          {/* Sub-navigation */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'live', label: 'Лента действий (Live)', icon: Activity },
              { id: 'funnel', label: 'Воронка и активность по часам', icon: BarChart3 },
              { id: 'products', label: 'Товары, категории и поиск', icon: Package },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id as DetailedTab)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#FACC15] text-[#0C0D0D]'
                      : 'bg-[#0C0D0D] border border-white/15 text-white/80 hover:border-[#FACC15]/45 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {activeTab === 'live' && (
            <div className="space-y-5">
              {/* Online Now Visitors */}
              <div className="rounded-xl border border-white/10 bg-[#171918] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Сейчас на сайте (последние 5 минут): {activeNow.length}</span>
                  </h3>
                  <span className="text-[11px] text-white/50">Автообновление каждые 4 сек.</span>
                </div>

                {activeNow.length === 0 ? (
                  <p className="text-xs text-white/55 py-2">
                    За последние 5 минут активных посетителей нет. Как только кто-то откроет сайт, выберет товар или добавит его в корзину — он сразу появится здесь.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {activeNow.map((guest) => {
                      const meta = EVENT_META[guest.lastActionType];
                      return (
                        <div
                          key={guest.visitorId}
                          className="rounded-lg border border-white/10 bg-[#0C0D0D] p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-white tabular-nums">
                              Гость {formatShortVisitor(guest.visitorId)}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-medium text-white/80">
                              {PLATFORM_LABELS[guest.platform]}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] ${meta.colorClass}`}
                            >
                              {renderEventIcon(guest.lastActionType)}
                              <span>{meta.label}</span>
                            </span>
                          </div>
                          {guest.lastDetail && (
                            <div className="text-xs text-white/85 truncate font-medium">
                              {guest.lastDetail}
                            </div>
                          )}
                          <div className="text-[11px] text-white/50 flex items-center justify-between tabular-nums">
                            <span>{formatRelativeSeconds(guest.lastTs)}</span>
                            <span>Действий: {guest.eventsCount}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Chronological Action Feed */}
              <div className="rounded-xl border border-white/10 bg-[#171918] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white">
                    Лента действий посетителей ({filteredEvents.length})
                  </h3>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-white/50 mr-1" />
                    {[
                      { id: 'all', label: 'Все события' },
                      { id: 'cart', label: 'Корзина и заказы' },
                      { id: 'views_search', label: 'Просмотры и поиск' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setEventFilter(f.id as 'all' | 'cart' | 'views_search')
                        }
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          eventFilter === f.id
                            ? 'bg-[#FACC15] text-[#0C0D0D] font-semibold'
                            : 'bg-[#0C0D0D] border border-white/10 text-white/75 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredEvents.length === 0 ? (
                  <div className="py-12 px-4 text-center text-xs sm:text-sm text-white/55">
                    За выбранный период действий пока не зафиксировано.
                  </div>
                ) : (
                  <div className="divide-y divide-white/10 max-h-[52vh] overflow-y-auto">
                    {filteredEvents.map((ev) => {
                      const meta = EVENT_META[ev.type];
                      return (
                        <div
                          key={ev.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-white/[0.02]"
                        >
                          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                            <span className="text-[11px] text-white/50 tabular-nums shrink-0">
                              {formatMskTime(ev.ts)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] font-medium text-white/80 tabular-nums shrink-0">
                              Гость {formatShortVisitor(ev.visitorId)} ·{' '}
                              {PLATFORM_LABELS[ev.platform]}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] shrink-0 ${meta.colorClass}`}
                            >
                              {renderEventIcon(ev.type)}
                              <span>{meta.label}</span>
                            </span>
                            {ev.productName && (
                              <span className="font-semibold text-white truncate max-w-[260px] sm:max-w-[360px]">
                                {ev.productName}
                                {ev.quantity
                                  ? ` × ${formatQuantity(ev.quantity, ev.unit)}`
                                  : ''}
                              </span>
                            )}
                            {ev.query && (
                              <span className="font-semibold text-violet-200">
                                «{ev.query}»
                              </span>
                            )}
                            {ev.categoryName && !ev.productName && (
                              <span className="font-medium text-white/85">
                                {ev.categoryName}
                              </span>
                            )}
                          </div>

                          {typeof ev.amount === 'number' && ev.amount > 0 && (
                            <span className="text-xs font-semibold text-[#FACC15] tabular-nums shrink-0">
                              {formatPrice(ev.amount)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'funnel' && (
            <div className="space-y-5">
              {/* Conversion Funnel */}
              <div className="rounded-xl border border-white/10 bg-[#171918] p-4 sm:p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Воронка поведения покупателей
                  </h3>
                  <p className="text-xs text-white/55 mt-0.5">
                    Показывает сколько уникальных посетителей дошло до каждого шага за выбранный период
                  </p>
                </div>

                <div className="space-y-3">
                  {funnelSteps.map((step, idx) => {
                    const pctOfStart = Math.min(
                      100,
                      Math.round((step.visitors / baseFunnelCount) * 100),
                    );
                    const prevCount = idx > 0 ? funnelSteps[idx - 1].visitors : step.visitors;
                    const stepRate =
                      idx > 0 && prevCount > 0
                        ? Math.round((step.visitors / prevCount) * 100)
                        : null;

                    return (
                      <div key={step.label} className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-white/10 text-white/80 font-semibold inline-flex items-center justify-center text-[11px]">
                              {idx + 1}
                            </span>
                            <span className="font-semibold text-white">{step.label}</span>
                            {stepRate !== null && (
                              <span className="text-[11px] text-white/50 tabular-nums">
                                ({stepRate}% от пред. шага)
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 tabular-nums">
                            <span className="text-white/60">
                              Всего: {step.events} {step.eventsSuffix}
                            </span>
                            <span className="font-bold text-[#FACC15]">
                              {step.visitors} чел. ({pctOfStart}%)
                            </span>
                          </div>
                        </div>
                        <div className="h-2.5 rounded-full bg-[#0C0D0D] border border-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#FACC15] to-[#EAB308] transition-all duration-300"
                            style={{ width: `${Math.max(step.visitors > 0 ? 3 : 0, pctOfStart)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Hourly MSK Activity */}
              <div className="rounded-xl border border-white/10 bg-[#171918] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#FACC15]" />
                      <span>Активность по часам (время МСК)</span>
                    </h3>
                    <p className="text-xs text-white/55 mt-0.5">
                      Когда покупатели заходят, добавляют товары в корзину и оформляют заказы
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-white/75">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" />
                      Визиты
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
                      В корзину
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#FACC15]" />
                      Заказы
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 sm:grid-cols-[repeat(24,minmax(0,1fr))] gap-1.5 items-end h-40 pt-4">
                  {hourly.map((bucket) => {
                    const vH = Math.round((bucket.visits / maxHourCount) * 100);
                    const aH = Math.round((bucket.adds / maxHourCount) * 100);
                    const oH = Math.round((bucket.orders / maxHourCount) * 100);
                    const hourLabel = String(bucket.hour).padStart(2, '0');
                    return (
                      <div
                        key={bucket.hour}
                        title={`${hourLabel}:00 МСК — Визиты: ${bucket.visits}, В корзину: ${bucket.adds}, Заказы: ${bucket.orders}`}
                        className="flex flex-col items-center gap-1 h-full justify-end group"
                      >
                        <div className="w-full flex items-end justify-center gap-0.5 h-28">
                          <div
                            className="w-1.5 rounded-t bg-sky-400/85 transition-all"
                            style={{ height: `${bucket.visits > 0 ? Math.max(6, vH) : 0}%` }}
                          />
                          <div
                            className="w-1.5 rounded-t bg-emerald-400/90 transition-all"
                            style={{ height: `${bucket.adds > 0 ? Math.max(6, aH) : 0}%` }}
                          />
                          <div
                            className="w-1.5 rounded-t bg-[#FACC15] transition-all"
                            style={{ height: `${bucket.orders > 0 ? Math.max(6, oH) : 0}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-white/50 tabular-nums group-hover:text-white">
                          {hourLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'products' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Top Added to Cart Products */}
              <div className="rounded-xl border border-white/10 bg-[#171918] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-emerald-400" />
                    <span>Что чаще всего добавляют в корзину</span>
                  </h3>
                </div>
                {(behavior?.topAddedProducts ?? []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-white/55">
                    Пока нет добавлений в корзину за этот период
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {(behavior?.topAddedProducts ?? []).map((p, idx) => (
                      <div
                        key={p.productId}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {idx + 1}. {p.productName}
                          </div>
                          <div className="text-[11px] text-white/55 tabular-nums mt-0.5">
                            Объём: {formatQuantity(p.totalQty, p.unit)}
                            {p.removes > 0 ? ` · Удалений: ${p.removes}` : ''}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-bold text-emerald-300">
                            +{p.adds} {p.adds === 1 ? 'раз' : 'раза'}
                          </div>
                          {p.totalAmount > 0 && (
                            <div className="text-[11px] text-[#FACC15]">
                              {formatPrice(p.totalAmount)}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Viewed Products */}
              <div className="rounded-xl border border-white/10 bg-[#171918] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Eye className="w-4 h-4 text-amber-300" />
                    <span>Какие товары открывают смотреть</span>
                  </h3>
                </div>
                {(behavior?.topViewedProducts ?? []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-white/55">
                    Пока нет открытий карточек товаров за этот период
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {(behavior?.topViewedProducts ?? []).map((p, idx) => {
                      const addRate = p.views > 0 ? Math.round((p.adds / p.views) * 100) : 0;
                      return (
                        <div
                          key={p.productId}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {idx + 1}. {p.productName}
                            </div>
                            <div className="text-[11px] text-white/55 tabular-nums mt-0.5">
                              В корзину из карточки/каталога: {p.adds} ({addRate}%)
                            </div>
                          </div>
                          <div className="font-bold text-amber-300 tabular-nums shrink-0">
                            {p.views} просм.
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Popular Categories */}
              <div className="rounded-xl border border-white/10 bg-[#171918] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-[#FACC15]" />
                    <span>Популярные категории</span>
                  </h3>
                </div>
                {(behavior?.topCategories ?? []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-white/55">
                    Пока нет переходов по категориям за этот период
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {(behavior?.topCategories ?? []).map((cat, idx) => (
                      <div
                        key={cat.categoryId}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-medium text-white truncate">
                          {idx + 1}. {cat.categoryName}
                        </span>
                        <span className="font-semibold text-[#FACC15] tabular-nums shrink-0">
                          {cat.clicks} кликов
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Customer Search Queries */}
              <div className="rounded-xl border border-white/10 bg-[#171918] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Search className="w-4 h-4 text-violet-300" />
                    <span>Что ищут посетители в поиске</span>
                  </h3>
                </div>
                {(behavior?.topSearches ?? []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-white/55">
                    Пока нет поисковых запросов за этот период
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {(behavior?.topSearches ?? []).map((q) => (
                      <div
                        key={q.query}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-medium text-violet-200 truncate">
                          «{q.query}»
                        </span>
                        <span className="font-semibold text-white/80 tabular-nums shrink-0">
                          {q.count} {q.count === 1 ? 'запрос' : 'запр.'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
