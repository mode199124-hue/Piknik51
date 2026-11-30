import { useEffect } from 'react';
import { RotateCcw, X, PackageCheck } from 'lucide-react';
import { Order, formatPrice, formatQuantity } from '../types/store';
import { OrderTrackerTimeline } from './OrderTrackerTimeline';

interface OrderHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  finishingOrderId: string | null;
  cancellingOrderId?: string | null;
  onRepeatOrder: (order: Order) => void;
  onFinishTracking: (orderId: string) => void;
  onCancelOrder?: (orderId: string) => void;
  onRefresh: () => void;
}

export function OrderHistoryModal({
  isOpen,
  onClose,
  orders,
  finishingOrderId,
  cancellingOrderId = null,
  onRepeatOrder,
  onFinishTracking,
  onCancelOrder,
  onRefresh,
}: OrderHistoryModalProps) {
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
      aria-labelledby="history-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-2xl w-full max-h-[86vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#0C0D0D] rounded-t-2xl">
          <div>
            <h2
              id="history-modal-title"
              className="font-display text-xl font-semibold text-white"
            >
              Мои заказы и отслеживание
            </h2>
            <p className="text-xs text-white/60 mt-0.5">
              Отслеживайте статус доставки в реальном времени или повторите прошлый заказ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть историю заказов"
            className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {orders.length === 0 ? (
            <div className="py-12 text-center">
              <PackageCheck className="w-10 h-10 text-[#FACC15]/70 mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-base font-medium text-white">У вас пока нет заказов</p>
              <p className="text-sm text-white/65 mt-1">
                После оформления первого заказа здесь появится его отслеживание и кнопка повтора
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const createdLabel = new Intl.DateTimeFormat('ru-RU', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              }).format(new Date(order.createdAt));

              return (
                <div
                  key={order.id}
                  className="border border-white/10 rounded-xl p-5 bg-[#0C0D0D] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-white tabular-nums">
                      Заказ {order.orderNumber}{' '}
                      <span className="font-normal text-white/55">· {createdLabel}</span>
                    </div>
                    <span className="text-xs font-semibold text-[#FACC15]">{order.status}</span>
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

                  <div className="text-xs text-white/65 space-y-1">
                    <div>
                      {order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка'}:{' '}
                      <span className="text-white">{order.address}</span>
                      {order.apartment ? `, ${order.apartment}` : ''}
                    </div>
                    <div>
                      Интервал:{' '}
                      <span className="text-white tabular-nums">
                        {order.deliveryDate} · {order.deliverySlot}
                      </span>{' '}
                      <span aria-hidden="true">·</span> Оплата:{' '}
                      <span className="text-white">
                        {order.paymentMethod === 'card'
                          ? 'Картой при получении'
                          : `Наличными при получении${order.cashChange ? ` (сдача с ${order.cashChange})` : ''}`}
                      </span>
                    </div>
                  </div>

                  <ul className="pt-2 border-t border-white/10 space-y-1 text-xs text-white/80">
                    {order.items.map((item) => (
                      <li
                        key={`${item.productId}_${item.variantId || 'base'}`}
                        className="flex justify-between gap-3"
                      >
                        <span>
                          {item.name}
                          {item.variantLabel ? ` (${item.variantLabel})` : ''} ×{' '}
                          {formatQuantity(item.quantity, item.unit)}
                        </span>
                        <span className="tabular-nums font-medium text-white">
                          {formatPrice(Math.round(item.price * item.quantity))}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-4">
                    <div className="text-sm font-semibold text-[#FACC15] tabular-nums">
                      Итого: {formatPrice(order.total)}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRepeatOrder(order)}
                      className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Повторить</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
