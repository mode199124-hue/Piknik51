import { useState } from 'react';
import { ChevronDown, ChevronUp, MapPin, PackageCheck } from 'lucide-react';
import { Order, formatPrice } from '../types/store';
import { OrderTrackerTimeline } from './OrderTrackerTimeline';

interface ActiveOrderTrackerProps {
  orders: Order[];
  finishingOrderId: string | null;
  cancellingOrderId?: string | null;
  onFinishTracking: (orderId: string) => void;
  onCancelOrder?: (orderId: string) => void;
  onRefresh: () => void;
  onOpenHistory: () => void;
}

export function ActiveOrderTracker({
  orders,
  finishingOrderId,
  cancellingOrderId = null,
  onFinishTracking,
  onCancelOrder,
  onRefresh,
  onOpenHistory,
}: ActiveOrderTrackerProps) {
  const [expanded, setExpanded] = useState(false);

  const activeOrders = orders.filter((o) => !o.trackingFinished);
  if (activeOrders.length === 0) return null;

  const primaryOrder = activeOrders[0];
  const isPrimaryCancelled = primaryOrder.status === 'Отменён';
  const isPrimaryDone = primaryOrder.status === 'Выполнен' || primaryOrder.status === 'Завершён';

  return (
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-[370px] z-40">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#171918]/95 backdrop-blur-md border shadow-2xl text-left transition-colors cursor-pointer ${
            isPrimaryCancelled
              ? 'border-red-500/60 hover:border-red-400'
              : 'border-[#FACC15]/50 hover:border-[#FACC15]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="relative flex h-3 w-3 shrink-0">
              {!isPrimaryCancelled && !isPrimaryDone && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FACC15] opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-3 w-3 ${
                  isPrimaryCancelled ? 'bg-red-400' : 'bg-[#FACC15]'
                }`}
              />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate tabular-nums">
                Заказ {primaryOrder.orderNumber} ·{' '}
                <span className={isPrimaryCancelled ? 'text-red-400' : 'text-[#FACC15]'}>
                  {primaryOrder.status}
                </span>
              </div>
              <div className="text-[11px] text-white/65 truncate">
                {isPrimaryCancelled
                  ? 'Заказ отменён магазином. Нажмите «Понятно»'
                  : activeOrders.length > 1
                    ? `Активных заказов: ${activeOrders.length} · Нажмите для отслеживания`
                    : 'Отслеживание заказа в реальном времени'}
              </div>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
              isPrimaryCancelled ? 'text-red-400' : 'text-[#FACC15]'
            }`}
          >
            <span>Открыть</span>
            <ChevronUp className="w-4 h-4" />
          </span>
        </button>
      ) : (
        <div className="rounded-2xl bg-[#171918]/98 backdrop-blur-md border border-[#FACC15]/40 shadow-2xl overflow-hidden">
          <div className="px-4 py-3 bg-[#0C0D0D] border-b border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <PackageCheck className="w-4 h-4 text-[#FACC15] shrink-0" />
              <span className="text-sm font-semibold text-white truncate">
                Отслеживание заказа
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Свернуть отслеживание заказа"
              className="w-8 h-8 -mr-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
            {activeOrders.map((order) => (
              <div
                key={order.id}
                className="rounded-xl border border-white/10 bg-[#0C0D0D] p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white tabular-nums">
                    Заказ {order.orderNumber}
                  </span>
                  <span className="font-semibold text-[#FACC15] tabular-nums">
                    {formatPrice(order.total)}
                  </span>
                </div>

                <div className="flex items-start gap-1.5 text-[11px] text-white/70">
                  <MapPin className="w-3.5 h-3.5 text-[#FACC15] shrink-0 mt-0.5" />
                  <span>
                    {order.deliveryType === 'pickup' ? 'Самовывоз: ' : 'Доставка: '}
                    {order.address}
                    {order.apartment ? `, ${order.apartment}` : ''}
                  </span>
                </div>

                <OrderTrackerTimeline
                  order={order}
                  compact
                  finishing={finishingOrderId === order.id}
                  cancelling={cancellingOrderId === order.id}
                  onFinishTracking={onFinishTracking}
                  onCancelOrder={onCancelOrder}
                  onRefresh={onRefresh}
                />
              </div>
            ))}

            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                onOpenHistory();
              }}
              className="w-full text-center text-xs font-medium text-white/65 hover:text-[#FACC15] transition-colors py-1 cursor-pointer"
            >
              Открыть все заказы и историю
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
