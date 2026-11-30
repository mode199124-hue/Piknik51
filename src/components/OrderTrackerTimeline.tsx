import { useState } from 'react';
import { Check, CheckCircle2, Clock, Package, RefreshCw, Truck, XCircle } from 'lucide-react';
import { Order, OrderStatus } from '../types/store';

interface OrderTrackerTimelineProps {
  order: Order;
  onFinishTracking?: (orderId: string) => void;
  onCancelOrder?: (orderId: string) => void;
  onRefresh?: () => void;
  finishing?: boolean;
  cancelling?: boolean;
  compact?: boolean;
}

function getStepIndex(status: OrderStatus): number {
  switch (status) {
    case 'Новый':
      return 0;
    case 'Принят':
    case 'В сборке':
      return 1;
    case 'В доставке':
    case 'Доставляется':
      return 2;
    case 'Выполнен':
    case 'Завершён':
      return 3;
    case 'Отменён':
      return -1;
    default:
      return 0;
  }
}

export function getOrderStatusHint(order: Order): string {
  switch (order.status) {
    case 'Новый':
      return 'Заказ передан в магазин «ПИКНИК», ожидает подтверждения.';
    case 'Принят':
    case 'В сборке':
      return 'Магазин принял ваш заказ и готовит его к отправке.';
    case 'В доставке':
    case 'Доставляется':
      return order.deliveryType === 'pickup'
        ? 'Заказ собран и готов к выдаче в магазине.'
        : 'Курьер уже в пути по вашему адресу.';
    case 'Выполнен':
      return 'Заказ выполнен. Спасибо, что выбираете «ПИКНИК»!';
    case 'Завершён':
      return 'Заказ завершён. Спасибо, что выбираете «ПИКНИК»!';
    case 'Отменён':
      return order.cancelledByCustomer ? 'Заказ отменён вами.' : 'Заказ отменён.';
    default:
      return '';
  }
}

export function OrderTrackerTimeline({
  order,
  onFinishTracking,
  onCancelOrder,
  onRefresh,
  finishing = false,
  cancelling = false,
  compact = false,
}: OrderTrackerTimelineProps) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const stepIndex = getStepIndex(order.status);
  const isCancelled = order.status === 'Отменён';
  const isCompleted = order.status === 'Выполнен' || order.status === 'Завершён';
  const canCustomerCancel = Boolean(
    onCancelOrder && !order.trackingFinished && !isCancelled && !isCompleted,
  );

  const steps = [
    { label: 'Оформлен', icon: Clock },
    { label: 'Принят', icon: Package },
    {
      label: order.deliveryType === 'pickup' ? 'Готов' : 'В доставке',
      icon: Truck,
    },
    { label: order.status === 'Завершён' ? 'Завершён' : 'Выполнен', icon: CheckCircle2 },
  ];

  const updatedLabel = order.statusUpdatedAt
    ? new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(order.statusUpdatedAt))
    : null;

  return (
    <div
      className={`rounded-xl border border-white/10 bg-[#121313] ${
        compact ? 'p-3.5 space-y-3' : 'p-4 space-y-3.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!order.trackingFinished && !isCancelled && !isCompleted && (
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FACC15] opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FACC15]" />
            </span>
          )}
          <span className="text-xs font-semibold text-white">
            Статус:{' '}
            <span className={isCancelled ? 'text-red-400' : 'text-[#FACC15]'}>
              {order.status}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {updatedLabel && (
            <span className="text-[11px] text-white/50 tabular-nums">обн. {updatedLabel}</span>
          )}
          {onRefresh && !order.trackingFinished && (
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Обновить статус заказа"
              className="w-7 h-7 rounded-lg border border-white/10 bg-[#171918] text-white/70 hover:text-[#FACC15] hover:border-[#FACC15]/40 flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {isCancelled ? (
        <div className="flex items-center gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{getOrderStatusHint(order)}</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-1.5">
            {steps.map((st, idx) => {
              const Icon = st.icon;
              const isDone = stepIndex > idx || (stepIndex === 3 && idx === 3);
              const isCurrent = stepIndex === idx && stepIndex < 3;
              const isActive = isDone || isCurrent;

              return (
                <div key={st.label} className="flex flex-col items-center text-center gap-1.5">
                  <div
                    className={`w-full h-1.5 rounded-full transition-colors ${
                      isActive ? 'bg-[#FACC15]' : 'bg-white/10'
                    }`}
                  />
                  <div
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-full border text-[11px] transition-colors ${
                      isDone
                        ? 'bg-[#FACC15] border-[#FACC15] text-[#0C0D0D]'
                        : isCurrent
                          ? 'bg-[#FACC15]/15 border-[#FACC15] text-[#FACC15]'
                          : 'bg-[#171918] border-white/15 text-white/40'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Icon className="w-3 h-3" />}
                  </div>
                  <span
                    className={`text-[10px] sm:text-[11px] leading-tight font-medium ${
                      isActive ? 'text-white' : 'text-white/45'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-white/70 leading-relaxed">{getOrderStatusHint(order)}</p>
        </>
      )}

      {confirmingCancel && canCustomerCancel && (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 space-y-2.5">
          <p className="text-xs font-medium text-red-200">
            Вы уверены, что хотите отменить заказ {order.orderNumber}? Магазин сразу получит уведомление.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={cancelling}
              onClick={() => {
                setConfirmingCancel(false);
                onCancelOrder?.(order.id);
              }}
              className="h-9 px-3 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {cancelling ? 'Отмена...' : 'Да, отменить'}
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => setConfirmingCancel(false)}
              className="h-9 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/80 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
            >
              Оставить заказ
            </button>
          </div>
        </div>
      )}

      {!confirmingCancel && (onFinishTracking || canCustomerCancel) && !order.trackingFinished && (
        <div className={`grid gap-2 ${onFinishTracking && canCustomerCancel ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
          {onFinishTracking && (
            <button
              type="button"
              disabled={finishing || cancelling}
              onClick={() => onFinishTracking(order.id)}
              className={`w-full h-9 px-3 rounded-lg border text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer ${
                isCancelled
                  ? 'border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500 hover:text-white hover:border-red-500'
                  : 'border-white/15 bg-[#171918] text-white/85 hover:text-[#0C0D0D] hover:bg-[#FACC15] hover:border-[#FACC15]'
              }`}
            >
              {finishing ? 'Завершение...' : isCancelled ? 'Понятно' : 'Завершить отслеживание'}
            </button>
          )}
          {canCustomerCancel && (
            <button
              type="button"
              disabled={finishing || cancelling}
              onClick={() => setConfirmingCancel(true)}
              className="w-full h-9 px-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs font-semibold text-red-300 hover:bg-red-500 hover:text-white hover:border-red-500 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {cancelling ? 'Отмена...' : 'Отменить заказ'}
            </button>
          )}
        </div>
      )}

      {order.trackingFinished && (
        <div className="text-[11px] text-white/55 text-center py-1 border-t border-white/10">
          {order.cancelledByCustomer
            ? 'Заказ отменён клиентом'
            : isCancelled
              ? 'Заказ отменён'
              : 'Заказ завершён клиентом'}
        </div>
      )}
    </div>
  );
}
