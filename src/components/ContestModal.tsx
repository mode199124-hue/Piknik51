import { useEffect, useMemo } from 'react';
import { Calendar, CheckCircle2, Clock, Gift, Ticket, Trophy, X } from 'lucide-react';
import {
  ContestConfig,
  Order,
  formatPrice,
  getMoscowTimeInfo,
  pluralizeRu,
} from '../types/store';

interface ContestModalProps {
  isOpen: boolean;
  onClose: () => void;
  contest: ContestConfig | null;
  orders: Order[];
  onGoToCatalog?: () => void;
}

function formatContestDateRu(dateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

function getOrderMoscowDateIso(createdAt: string): string {
  const dt = new Date(createdAt);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function ContestModal({
  isOpen,
  onClose,
  contest,
  orders,
  onGoToCatalog,
}: ContestModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const mskToday = getMoscowTimeInfo().dateIso;

  const myContestOrders = useMemo(() => {
    if (!contest) {
      return {
        participating: [] as Array<{ order: Order; tickets: number }>,
        pending: [] as Array<{ order: Order; tickets: number }>,
        totalTickets: 0,
      };
    }

    const start = contest.startDate;
    const end = contest.endDate;
    const minTotal = Number(contest.minOrderTotal) || 0;
    const step = Math.max(100, Number(contest.ticketStepAmount) || 1000);

    const participating: Array<{ order: Order; tickets: number }> = [];
    const pending: Array<{ order: Order; tickets: number }> = [];

    for (const order of orders) {
      if (order.status === 'Отменён') continue;
      if ((Number(order.total) || 0) < minTotal) continue;
      const orderDate = getOrderMoscowDateIso(order.createdAt);
      if (!orderDate) continue;
      if (start && orderDate < start) continue;
      if (end && orderDate > end) continue;

      const tickets =
        contest.ticketMode === 'per_step'
          ? Math.max(1, Math.floor((Number(order.total) || 0) / step))
          : 1;

      if (order.status === 'Выполнен' || order.status === 'Завершён') {
        participating.push({ order, tickets });
      } else {
        pending.push({ order, tickets });
      }
    }

    const totalTickets = participating.reduce((sum, entry) => sum + entry.tickets, 0);
    return { participating, pending, totalTickets };
  }, [contest, orders]);

  if (!isOpen || !contest) return null;

  const hasWinners = Boolean(contest.showPublicWinners && contest.lastDraw?.winners?.length);
  const isBeforeStart = Boolean(contest.startDate && mskToday < contest.startDate);
  const isAfterEnd = Boolean(contest.endDate && mskToday > contest.endDate);

  let statusLabel = 'Идёт приём заказов';
  let statusBadgeClass = 'bg-[#FACC15]/15 text-[#FACC15] border-[#FACC15]/40';
  if (hasWinners) {
    statusLabel = 'Итоги подведены';
    statusBadgeClass = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  } else if (isBeforeStart) {
    statusLabel = 'Скоро старт';
    statusBadgeClass = 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  } else if (isAfterEnd) {
    statusLabel = 'Ожидает розыгрыша';
    statusBadgeClass = 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  }

  const myOrderNumbers = new Set(orders.map((o) => o.orderNumber));
  const winnersWord = pluralizeRu(contest.winnersCount, 'победитель', 'победителя', 'победителей');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contest-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#0C0D0D]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/40 flex items-center justify-center text-[#FACC15] shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="contest-modal-title"
                  className="font-display text-lg sm:text-xl font-semibold text-white truncate"
                >
                  {contest.title}
                </h2>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusBadgeClass}`}
                >
                  {statusLabel}
                </span>
              </div>
              <p className="text-xs text-white/60 mt-0.5">
                Розыгрыш среди выполненных заказов магазина «ПИКНИК»
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно розыгрыша"
            className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Prize highlight */}
          <div className="rounded-xl border border-[#FACC15]/35 bg-gradient-to-br from-[#FACC15]/15 via-[#171918] to-[#0C0D0D] p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#FACC15]">
              <Gift className="w-4 h-4" />
              <span>Приз и условия</span>
            </div>
            <p className="text-sm sm:text-base font-medium text-white leading-relaxed">
              {contest.prizeDescription}
            </p>
          </div>

          {/* Rules grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-white/10 bg-[#0C0D0D] p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-white/55">
                <Calendar className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>Даты проведения</span>
              </div>
              <div className="font-semibold text-white">
                {formatContestDateRu(contest.startDate)} — {formatContestDateRu(contest.endDate)}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0C0D0D] p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-white/55">
                <Trophy className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>Количество призовых мест</span>
              </div>
              <div className="font-semibold text-white">
                {contest.winnersCount} {winnersWord}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0C0D0D] p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-white/55">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>Какие заказы участвуют</span>
              </div>
              <div className="font-semibold text-white">
                Выполненные заказы
                {contest.minOrderTotal > 0
                  ? ` от ${formatPrice(contest.minOrderTotal)}`
                  : ' на любую сумму'}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0C0D0D] p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-white/55">
                <Ticket className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>Начисление билетов</span>
              </div>
              <div className="font-semibold text-white">
                {contest.ticketMode === 'per_step'
                  ? `1 билет за каждые ${formatPrice(contest.ticketStepAmount)}`
                  : '1 выполненный заказ = 1 билет'}
              </div>
            </div>
          </div>

          {/* Public Winners */}
          {hasWinners && contest.lastDraw && (
            <div className="rounded-xl border border-emerald-500/35 bg-[#0C0D0D] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                  <Trophy className="w-4 h-4" />
                  <span>Победители розыгрыша</span>
                </div>
                <span className="text-[11px] text-white/50">
                  Участвовало заказов: {contest.lastDraw.eligibleOrdersCount}
                </span>
              </div>
              <div className="space-y-2">
                {contest.lastDraw.winners.map((w) => {
                  const isMine = myOrderNumbers.has(w.orderNumber);
                  return (
                    <div
                      key={`${w.place}_${w.orderNumber}`}
                      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs ${
                        isMine
                          ? 'border-[#FACC15] bg-[#FACC15]/15'
                          : 'border-white/10 bg-[#171918]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-[#FACC15] text-[#0C0D0D] font-bold flex items-center justify-center shrink-0">
                          {w.place}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {w.maskedName}{' '}
                            {isMine && (
                              <span className="ml-1 text-[#FACC15] font-bold">— Это вы!</span>
                            )}
                          </div>
                          <div className="text-[11px] text-white/55">
                            Заказ {w.orderNumber}
                          </div>
                        </div>
                      </div>
                      <span className="tabular-nums font-semibold text-white/85 shrink-0">
                        {formatPrice(w.total)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Customer's own participation */}
          <div className="rounded-xl border border-white/10 bg-[#0C0D0D] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Ваше участие</h3>
              {myContestOrders.totalTickets > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FACC15]/15 border border-[#FACC15]/40 text-xs font-semibold text-[#FACC15]">
                  <Ticket className="w-3.5 h-3.5" />
                  {myContestOrders.totalTickets}{' '}
                  {pluralizeRu(myContestOrders.totalTickets, 'билет', 'билета', 'билетов')}
                </span>
              )}
            </div>

            {myContestOrders.participating.length === 0 && myContestOrders.pending.length === 0 ? (
              <p className="text-xs text-white/65 leading-relaxed">
                У вас пока нет заказов за период проведения конкурса. Оформите заказ на сайте — как только мы его выполним, он автоматически примет участие в розыгрыше!
              </p>
            ) : (
              <div className="space-y-2">
                {myContestOrders.participating.map(({ order, tickets }) => (
                  <div
                    key={order.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white">
                        Заказ {order.orderNumber} · {formatPrice(order.total)}
                      </div>
                      <div className="text-[11px] text-emerald-300">
                        Участвует в розыгрыше ({order.status})
                      </div>
                    </div>
                    <span className="shrink-0 font-bold text-[#FACC15] tabular-nums">
                      {tickets} {pluralizeRu(tickets, 'билет', 'билета', 'билетов')}
                    </span>
                  </div>
                ))}

                {myContestOrders.pending.map(({ order, tickets }) => (
                  <div
                    key={order.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#171918] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#FACC15]" />
                        <span>
                          Заказ {order.orderNumber} · {formatPrice(order.total)}
                        </span>
                      </div>
                      <div className="text-[11px] text-white/60">
                        Статус «{order.status}» — войдёт в розыгрыш после выполнения
                      </div>
                    </div>
                    <span className="shrink-0 text-white/70 tabular-nums">
                      +{tickets} {pluralizeRu(tickets, 'билет', 'билета', 'билетов')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/10 bg-[#0C0D0D] flex flex-wrap items-center justify-end gap-2.5">
          {onGoToCatalog && !isAfterEnd && !hasWinners && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToCatalog();
              }}
              className="px-4 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer"
            >
              Выбрать товары для заказа
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 h-10 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
