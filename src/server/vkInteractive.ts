import crypto from 'crypto';
import type { OrderStatus } from '../types/store.ts';
import type { VkMessagesStore } from './vkMessagesStore.ts';

export const VK_API_VERSION = '5.199';
export const VK_CHAT_PEER_ID_START = 2000000000;

export interface VkInlineButtonAction {
  type: 'callback';
  label: string;
  payload: string;
}

export interface VkInlineButton {
  action: VkInlineButtonAction;
  color: 'primary' | 'secondary' | 'positive' | 'negative';
}

export interface VkInlineKeyboard {
  inline: true;
  buttons: VkInlineButton[][];
}

export interface VkMessageEventObject {
  user_id?: number | string;
  peer_id?: number | string;
  event_id?: string;
  conversation_message_id?: number | string;
  message_id?: number | string;
  payload?: unknown;
}

export interface VkLongPollUpdate {
  type?: string;
  object?: VkMessageEventObject;
  group_id?: number;
  event_id?: string;
}

export interface VkOrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
}

export interface VkStatusChangeResult {
  order: VkOrderSummary;
  prevStatus: OrderStatus;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export function isVkPrivatePeerId(peerId: string | number): boolean {
  const num = typeof peerId === 'number' ? peerId : Number(String(peerId).trim());
  return Number.isSafeInteger(num) && num > 0 && num < VK_CHAT_PEER_ID_START;
}

export function isVkTerminalStatus(status: string): boolean {
  return status === 'Выполнен' || status === 'Завершён' || status === 'Отменён';
}

export function isVkLongPollDisabledByEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.K_SERVICE && env.K_SERVICE.trim().length > 0) return true;
  if (env.VK_LONGPOLL_DISABLED === '1' || env.VK_LONGPOLL_DISABLED === 'true') return true;
  if (env.NODE_ENV === 'test') return true;
  return false;
}

export function sanitizeVkLogText(text: string): string {
  return String(text || '')
    .replace(/(access_token|key)=([^&\s]+)/gi, '$1=[REDACTED]')
    .replace(/vk1\.[a-z0-9._-]+/gi, '[REDACTED_TOKEN]');
}

export function validateVkLongPollServerUrl(rawUrl: string): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port !== '' && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const isAllowedHost =
    host === 'vk.com' ||
    host.endsWith('.vk.com') ||
    host === 'vk.ru' ||
    host.endsWith('.vk.ru');

  if (!isAllowedHost) return null;
  return parsed;
}

export function buildVkOrderKeyboard(order: {
  orderNumber: string;
  status: string;
}): VkInlineKeyboard {
  if (isVkTerminalStatus(order.status)) {
    return {
      inline: true,
      buttons: [],
    };
  }

  return {
    inline: true,
    buttons: [
      [
        {
          action: {
            type: 'callback',
            label: '⏳ Принят',
            payload: JSON.stringify({
              cmd: 'status',
              status: 'accepted',
              order: order.orderNumber,
            }),
          },
          color: 'primary',
        },
        {
          action: {
            type: 'callback',
            label: '🚚 В доставке',
            payload: JSON.stringify({
              cmd: 'status',
              status: 'delivery',
              order: order.orderNumber,
            }),
          },
          color: 'secondary',
        },
      ],
      [
        {
          action: {
            type: 'callback',
            label: '✅ Завершен',
            payload: JSON.stringify({
              cmd: 'status',
              status: 'completed',
              order: order.orderNumber,
            }),
          },
          color: 'positive',
        },
        {
          action: {
            type: 'callback',
            label: '❌ Отменить',
            payload: JSON.stringify({
              cmd: 'status',
              status: 'cancelled',
              order: order.orderNumber,
            }),
          },
          color: 'negative',
        },
      ],
    ],
  };
}

export function extractVkSendResponseIds(responsePayload: unknown): {
  messageId: number | null;
  conversationMessageId: number | null;
} {
  if (typeof responsePayload === 'number' && Number.isSafeInteger(responsePayload) && responsePayload > 0) {
    return { messageId: responsePayload, conversationMessageId: null };
  }

  const candidate = Array.isArray(responsePayload)
    ? responsePayload[0]
    : responsePayload && typeof responsePayload === 'object'
      ? responsePayload
      : null;

  if (!candidate || typeof candidate !== 'object') {
    return { messageId: null, conversationMessageId: null };
  }

  const obj = candidate as {
    message_id?: unknown;
    conversation_message_id?: unknown;
    cmid?: unknown;
  };
  const msgId =
    typeof obj.message_id === 'number' && Number.isSafeInteger(obj.message_id) && obj.message_id > 0
      ? obj.message_id
      : null;
  const rawCmid = obj.conversation_message_id ?? obj.cmid;
  const cmid =
    typeof rawCmid === 'number' && Number.isSafeInteger(rawCmid) && rawCmid > 0 ? rawCmid : null;

  return {
    messageId: msgId,
    conversationMessageId: cmid,
  };
}

export function buildVkMessagesSendParams(opts: {
  peerId: string;
  message: string;
  token: string;
  randomId: number;
  order?: { orderNumber: string; status: string } | null;
  explicitKeyboard?: VkInlineKeyboard | null;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set('peer_id', opts.peerId);
  params.set('random_id', String(opts.randomId));
  params.set('message', opts.message.slice(0, 4000));

  const keyboard =
    opts.explicitKeyboard !== undefined
      ? opts.explicitKeyboard
      : opts.order && isVkPrivatePeerId(opts.peerId)
        ? buildVkOrderKeyboard(opts.order)
        : null;

  if (keyboard) {
    params.set('keyboard', JSON.stringify(keyboard));
  }

  params.set('access_token', opts.token);
  params.set('v', VK_API_VERSION);
  return params;
}

export async function sendVkOrderCardToPeer(
  opts: {
    token: string;
    peerId: string;
    text: string;
    order?: { orderNumber: string; status: string } | null;
    vkMessagesStore?: VkMessagesStore;
    randomId?: number;
  },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<{
  ok: boolean;
  peerId: string;
  messageId: number | null;
  conversationMessageId: number | null;
  sentWithKeyboard: boolean;
  errorCode?: number;
  errorMsg?: string;
}> {
  const cleanPeer = String(opts.peerId || '').trim();
  const isDm = isVkPrivatePeerId(cleanPeer);
  const attachOrder = isDm && opts.order ? opts.order : null;
  const params = buildVkMessagesSendParams({
    peerId: cleanPeer,
    message: opts.text,
    token: opts.token,
    randomId: opts.randomId ?? crypto.randomInt(1, 2147483647),
    order: attachOrder,
  });
  const sentWithKeyboard = params.has('keyboard');

  try {
    const res = await fetchImpl('https://api.vk.com/method/messages.send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        ok: false,
        peerId: cleanPeer,
        messageId: null,
        conversationMessageId: null,
        sentWithKeyboard,
      };
    }
    const json = (await res.json().catch(() => ({}))) as {
      response?: unknown;
      error?: { error_code?: number; error_msg?: string };
    };
    if (json.error) {
      return {
        ok: false,
        peerId: cleanPeer,
        messageId: null,
        conversationMessageId: null,
        sentWithKeyboard,
        errorCode: json.error.error_code,
        errorMsg: json.error.error_msg,
      };
    }
    const { messageId, conversationMessageId } = extractVkSendResponseIds(json.response);
    if (isDm && opts.order && opts.vkMessagesStore && (messageId || conversationMessageId)) {
      opts.vkMessagesStore.upsertMessage({
        orderNumber: opts.order.orderNumber,
        peerId: cleanPeer,
        messageId,
        conversationMessageId,
        text: opts.text.slice(0, 4000),
      });
    }
    return {
      ok: json.response !== undefined,
      peerId: cleanPeer,
      messageId,
      conversationMessageId,
      sentWithKeyboard,
    };
  } catch {
    return {
      ok: false,
      peerId: cleanPeer,
      messageId: null,
      conversationMessageId: null,
      sentWithKeyboard,
    };
  }
}

export function mapVkCallbackPayloadToOrderStatus(rawStatus: unknown): OrderStatus | null {
  if (typeof rawStatus !== 'string') return null;
  const normalized = rawStatus.trim().toLowerCase();
  switch (normalized) {
    case 'accept':
    case 'accepted':
    case 'принят':
      return 'Принят';
    case 'delivery':
    case 'shipping':
    case 'в доставке':
      return 'В доставке';
    case 'completed':
    case 'complete':
    case 'done':
    case 'завершен':
    case 'завершён':
      return 'Завершён';
    case 'выполнен':
      return 'Выполнен';
    case 'cancelled':
    case 'canceled':
    case 'cancel':
    case 'отменен':
    case 'отменён':
      return 'Отменён';
    default:
      return null;
  }
}

export function parseVkEventPayload(
  rawPayload: unknown,
): { cmd: string; status: string; order: string } | null {
  let obj: unknown = rawPayload;
  if (typeof rawPayload === 'string') {
    try {
      obj = JSON.parse(rawPayload);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  const cmd = typeof rec.cmd === 'string' ? rec.cmd.trim() : '';
  const status = typeof rec.status === 'string' ? rec.status.trim() : '';
  const order = typeof rec.order === 'string' ? rec.order.trim() : '';
  if (!cmd || !status) return null;
  return { cmd, status, order };
}

export async function callVkApiMethod<T = unknown>(
  method: string,
  token: string,
  formParams: Record<string, string>,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  timeoutMs = 8000,
): Promise<{
  ok: boolean;
  response?: T;
  errorCode?: number;
  errorMsg?: string;
  httpStatus?: number;
}> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(formParams)) {
    params.set(k, v);
  }
  params.set('access_token', token);
  params.set('v', VK_API_VERSION);

  try {
    const res = await fetchImpl(`https://api.vk.com/method/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, httpStatus: res.status };
    }
    const json = (await res.json().catch(() => ({}))) as {
      response?: T;
      error?: { error_code?: number; error_msg?: string };
    };
    if (json.error) {
      return {
        ok: false,
        errorCode: json.error.error_code,
        errorMsg: json.error.error_msg,
      };
    }
    if (json.response === undefined) {
      return { ok: false };
    }
    return { ok: true, response: json.response };
  } catch {
    return { ok: false };
  }
}

export async function sendVkMessageEventSnackbar(
  opts: {
    token: string;
    eventId: string;
    userId: string;
    peerId: string;
    text: string;
  },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<boolean> {
  if (!opts.token || !opts.eventId || !opts.userId || !opts.peerId) return false;
  const res = await callVkApiMethod<number>(
    'messages.sendMessageEventAnswer',
    opts.token,
    {
      event_id: opts.eventId,
      user_id: opts.userId,
      peer_id: opts.peerId,
      event_data: JSON.stringify({
        type: 'show_snackbar',
        text: opts.text.slice(0, 90),
      }),
    },
    fetchImpl,
  );
  return res.ok;
}

export async function editVkOrderCardMessage(
  opts: {
    token: string;
    peerId: string;
    messageId?: number | null;
    conversationMessageId?: number | null;
    text: string;
    keyboard: VkInlineKeyboard;
  },
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<boolean> {
  if (!opts.token || !opts.peerId) return false;
  if (!opts.messageId && !opts.conversationMessageId) return false;

  const params: Record<string, string> = {
    peer_id: opts.peerId,
    message: opts.text.slice(0, 4000),
    keyboard: JSON.stringify(opts.keyboard),
  };

  if (opts.messageId && Number.isInteger(opts.messageId) && opts.messageId > 0) {
    params.message_id = String(opts.messageId);
  } else if (
    opts.conversationMessageId &&
    Number.isInteger(opts.conversationMessageId) &&
    opts.conversationMessageId > 0
  ) {
    params.cmid = String(opts.conversationMessageId);
  }

  const res = await callVkApiMethod<number>('messages.edit', opts.token, params, fetchImpl);
  if (!res.ok && res.errorCode) {
    console.warn(
      `[VK] messages.edit failed for peer ${opts.peerId}: code=${res.errorCode} ${sanitizeVkLogText(res.errorMsg || '')}`,
    );
  }
  return res.ok;
}

export async function syncVkOrderMessagesForOrder(opts: {
  order: VkOrderSummary;
  token: string;
  plainText: string;
  vkMessagesStore: VkMessagesStore;
  fetchImpl?: FetchLike;
}): Promise<{ editedCount: number }> {
  if (!opts.token) return { editedCount: 0 };

  const savedCards = opts.vkMessagesStore.getByOrderNumber(opts.order.orderNumber);
  if (savedCards.length === 0) return { editedCount: 0 };

  const keyboard = buildVkOrderKeyboard(opts.order);
  const fetchImpl = opts.fetchImpl || (fetch as unknown as FetchLike);
  let editedCount = 0;

  await Promise.allSettled(
    savedCards.map(async (card) => {
      if (!isVkPrivatePeerId(card.peerId)) return;
      const ok = await editVkOrderCardMessage(
        {
          token: opts.token,
          peerId: card.peerId,
          messageId: card.messageId,
          conversationMessageId: card.conversationMessageId,
          text: opts.plainText,
          keyboard,
        },
        fetchImpl,
      );
      if (ok) {
        editedCount += 1;
        opts.vkMessagesStore.updateMessageContent({
          id: card.id,
          text: opts.plainText,
        });
      }
    }),
  );

  return { editedCount };
}

export interface HandleVkMessageEventDeps {
  getToken: () => string;
  getAllowedPeerIds: () => string[];
  vkMessagesStore: VkMessagesStore;
  findOrderByRef: (ref: string) => VkOrderSummary | null;
  applyOrderStatusChange: (params: {
    orderId: string;
    nextStatus: OrderStatus;
    actorPeerId: string;
  }) => Promise<VkStatusChangeResult | null>;
  renderOrderPlainText: (order: VkOrderSummary) => string;
  fetchImpl?: FetchLike;
}

export interface HandleVkMessageEventResult {
  ok: boolean;
  authorized: boolean;
  updated: boolean;
  reason?: string;
  newStatus?: OrderStatus;
}

export async function handleVkMessageEvent(
  eventObj: VkMessageEventObject | undefined | null,
  deps: HandleVkMessageEventDeps,
): Promise<HandleVkMessageEventResult> {
  const fetchImpl = deps.fetchImpl || (fetch as unknown as FetchLike);
  const token = deps.getToken();

  const eventId = typeof eventObj?.event_id === 'string' ? eventObj.event_id.trim() : '';
  const userIdNum = Number(eventObj?.user_id);
  const peerIdNum = Number(eventObj?.peer_id);
  const cmidNum =
    eventObj?.conversation_message_id !== undefined && eventObj?.conversation_message_id !== null
      ? Number(eventObj.conversation_message_id)
      : NaN;
  const msgIdNum =
    eventObj?.message_id !== undefined && eventObj?.message_id !== null
      ? Number(eventObj.message_id)
      : NaN;

  const conversationMessageId =
    Number.isSafeInteger(cmidNum) && cmidNum > 0 ? cmidNum : null;
  const messageId = Number.isSafeInteger(msgIdNum) && msgIdNum > 0 ? msgIdNum : null;

  const sendDeniedSnackbar = async () => {
    if (
      token &&
      eventId &&
      Number.isSafeInteger(userIdNum) &&
      userIdNum > 0 &&
      Number.isSafeInteger(peerIdNum) &&
      peerIdNum > 0
    ) {
      await sendVkMessageEventSnackbar(
        {
          token,
          eventId,
          userId: String(userIdNum),
          peerId: String(peerIdNum),
          text: 'Нет доступа',
        },
        fetchImpl,
      );
    }
  };

  // Strict fail-closed authorization:
  // 1) Must be valid positive integers
  // 2) Must be private DM (peer_id < 2000000000)
  // 3) peer_id must strictly equal user_id
  // 4) user_id must be in non-empty configured admin peer allowlist
  const isPrivateDm = isVkPrivatePeerId(peerIdNum);
  const isMatchingUser = Number.isSafeInteger(userIdNum) && userIdNum > 0 && peerIdNum === userIdNum;
  const allowedDmIds = deps.getAllowedPeerIds().filter((id) => isVkPrivatePeerId(id));
  const isAllowed =
    isPrivateDm &&
    isMatchingUser &&
    allowedDmIds.length > 0 &&
    allowedDmIds.includes(String(userIdNum));

  if (!isAllowed) {
    await sendDeniedSnackbar();
    return {
      ok: false,
      authorized: false,
      updated: false,
      reason: 'unauthorized',
    };
  }

  const parsedPayload = parseVkEventPayload(eventObj?.payload);
  if (
    !parsedPayload ||
    (parsedPayload.cmd !== 'status' && parsedPayload.cmd !== 'order_status')
  ) {
    if (token && eventId) {
      await sendVkMessageEventSnackbar(
        {
          token,
          eventId,
          userId: String(userIdNum),
          peerId: String(peerIdNum),
          text: 'Некорректная команда кнопки',
        },
        fetchImpl,
      );
    }
    return {
      ok: false,
      authorized: true,
      updated: false,
      reason: 'invalid_payload',
    };
  }

  const targetStatus = mapVkCallbackPayloadToOrderStatus(parsedPayload.status);
  if (!targetStatus) {
    if (token && eventId) {
      await sendVkMessageEventSnackbar(
        {
          token,
          eventId,
          userId: String(userIdNum),
          peerId: String(peerIdNum),
          text: 'Неизвестный статус',
        },
        fetchImpl,
      );
    }
    return {
      ok: false,
      authorized: true,
      updated: false,
      reason: 'unknown_status',
    };
  }

  const peerIdStr = String(peerIdNum);
  let matchedOrder = parsedPayload.order ? deps.findOrderByRef(parsedPayload.order) : null;
  if (!matchedOrder && (conversationMessageId || messageId)) {
    const storedMsg = deps.vkMessagesStore.findByPeerAndMessageIds(peerIdStr, {
      conversationMessageId,
      messageId,
    });
    if (storedMsg) {
      matchedOrder = deps.findOrderByRef(storedMsg.orderNumber);
    }
  }

  if (!matchedOrder) {
    if (token && eventId) {
      await sendVkMessageEventSnackbar(
        {
          token,
          eventId,
          userId: String(userIdNum),
          peerId: peerIdStr,
          text: 'Заказ не найден в базе',
        },
        fetchImpl,
      );
    }
    return {
      ok: false,
      authorized: true,
      updated: false,
      reason: 'order_not_found',
    };
  }

  if (conversationMessageId) {
    deps.vkMessagesStore.backfillConversationMessageId(
      matchedOrder.orderNumber,
      peerIdStr,
      conversationMessageId,
    );
  }

  const transition = await deps.applyOrderStatusChange({
    orderId: matchedOrder.id,
    nextStatus: targetStatus,
    actorPeerId: peerIdStr,
  });

  if (!transition) {
    if (token && eventId) {
      await sendVkMessageEventSnackbar(
        {
          token,
          eventId,
          userId: String(userIdNum),
          peerId: peerIdStr,
          text: 'Не удалось обновить заказ',
        },
        fetchImpl,
      );
    }
    return {
      ok: false,
      authorized: true,
      updated: false,
      reason: 'update_failed',
    };
  }

  const snackbarText = `Заказ ${transition.order.orderNumber}: ${transition.order.status}`;
  const updatedPlainText = deps.renderOrderPlainText(transition.order);

  await Promise.allSettled([
    token && eventId
      ? sendVkMessageEventSnackbar(
          {
            token,
            eventId,
            userId: String(userIdNum),
            peerId: peerIdStr,
            text: snackbarText,
          },
          fetchImpl,
        )
      : Promise.resolve(false),
    syncVkOrderMessagesForOrder({
      order: transition.order,
      token,
      plainText: updatedPlainText,
      vkMessagesStore: deps.vkMessagesStore,
      fetchImpl,
    }),
  ]);

  return {
    ok: true,
    authorized: true,
    updated: true,
    newStatus: transition.order.status,
  };
}

export interface VkLongPollSession {
  tokenHash: string;
  groupId: number;
  server: URL;
  key: string;
  ts: string;
}

export interface VkBotsLongPollRunnerDeps {
  getToken: () => string;
  onMessageEvent: (eventObj: VkMessageEventObject) => Promise<unknown>;
  fetchImpl?: FetchLike;
  waitSeconds?: number;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function extractGroupIdFromGroupsGetByIdResponse(responsePayload: unknown): number | null {
  if (Array.isArray(responsePayload) && responsePayload[0] && typeof responsePayload[0] === 'object') {
    const id = Number((responsePayload[0] as { id?: unknown }).id);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  if (responsePayload && typeof responsePayload === 'object') {
    const groups = (responsePayload as { groups?: unknown }).groups;
    if (Array.isArray(groups) && groups[0] && typeof groups[0] === 'object') {
      const id = Number((groups[0] as { id?: unknown }).id);
      return Number.isSafeInteger(id) && id > 0 ? id : null;
    }
  }
  return null;
}

export class VkBotsLongPollRunner {
  private readonly deps: VkBotsLongPollRunnerDeps;
  private session: VkLongPollSession | null = null;
  private started = false;
  private wakeAbortController: AbortController | null = null;
  private statusState: {
    active: boolean;
    disabledReason?: string;
    groupId?: number;
    lastPollAt?: string;
    lastEventAt?: string;
    lastError?: string;
  } = { active: false };

  constructor(deps: VkBotsLongPollRunnerDeps) {
    this.deps = deps;
  }

  getStatus() {
    return { ...this.statusState };
  }

  getSessionForTest(): VkLongPollSession | null {
    return this.session ? { ...this.session } : null;
  }

  resetSession(): void {
    this.session = null;
  }

  notifyConfigChanged(): void {
    this.resetSession();
    if (this.wakeAbortController) {
      this.wakeAbortController.abort();
      this.wakeAbortController = null;
    }
  }

  private async sleepInterruptible(ms: number): Promise<void> {
    const controller = new AbortController();
    this.wakeAbortController = controller;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        if (this.wakeAbortController === controller) {
          this.wakeAbortController = null;
        }
        resolve();
      }, ms);
      controller.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }

  private async ensureSession(token: string, forceNewServer = false): Promise<VkLongPollSession | null> {
    const fetchImpl = this.deps.fetchImpl || (fetch as unknown as FetchLike);
    const tokenHash = hashToken(token);

    if (this.session && this.session.tokenHash !== tokenHash) {
      this.session = null;
    }

    let groupId = this.session?.groupId || 0;
    if (!groupId) {
      const groupRes = await callVkApiMethod('groups.getById', token, {}, fetchImpl, 8000);
      if (!groupRes.ok) {
        const errText = groupRes.errorCode
          ? `groups.getById ошибка ${groupRes.errorCode}: ${sanitizeVkLogText(groupRes.errorMsg || '')}`
          : 'groups.getById не ответил';
        this.statusState.lastError = errText;
        return null;
      }
      const resolvedId = extractGroupIdFromGroupsGetByIdResponse(groupRes.response);
      if (!resolvedId) {
        this.statusState.lastError = 'Не удалось определить ID группы ВК по токену';
        return null;
      }
      groupId = resolvedId;
      this.statusState.groupId = groupId;
    }

    if (!this.session || forceNewServer) {
      const lpRes = await callVkApiMethod<{
        key?: string;
        server?: string;
        ts?: string | number;
      }>(
        'groups.getLongPollServer',
        token,
        { group_id: String(groupId) },
        fetchImpl,
        8000,
      );

      if (!lpRes.ok || !lpRes.response) {
        const errText = lpRes.errorCode
          ? `groups.getLongPollServer ошибка ${lpRes.errorCode}: ${sanitizeVkLogText(lpRes.errorMsg || '')}`
          : 'Не удалось получить сервер Long Poll (проверьте права ключа manage и Long Poll API 5.199)';
        this.statusState.lastError = errText;
        return null;
      }

      const validatedServer = validateVkLongPollServerUrl(String(lpRes.response.server || ''));
      if (!validatedServer) {
        this.statusState.lastError = 'Отклонён небезопасный URL сервера Long Poll ВКонтакте';
        console.warn('[VK] Rejected untrusted Long Poll server URL');
        this.session = null;
        return null;
      }

      const key = typeof lpRes.response.key === 'string' ? lpRes.response.key : '';
      const rawTs = lpRes.response.ts !== undefined ? String(lpRes.response.ts) : '';
      const preservedTs =
        this.session && !forceNewServer ? this.session.ts : rawTs;

      if (!key || !rawTs) {
        this.statusState.lastError = 'Пустой ответ groups.getLongPollServer';
        return null;
      }

      this.session = {
        tokenHash,
        groupId,
        server: validatedServer,
        key,
        ts: forceNewServer && this.session?.ts ? this.session.ts : rawTs || preservedTs,
      };
      this.statusState.lastError = undefined;
    }

    return this.session;
  }

  async step(): Promise<{
    polled: boolean;
    eventsProcessed: number;
    backoffMs?: number;
  }> {
    const token = this.deps.getToken().trim();
    if (!token) {
      this.session = null;
      this.statusState.groupId = undefined;
      this.statusState.lastError = undefined;
      return { polled: false, eventsProcessed: 0, backoffMs: 5000 };
    }

    const session = await this.ensureSession(token, false);
    if (!session) {
      return { polled: false, eventsProcessed: 0, backoffMs: 8000 };
    }

    // Re-validate stored server URL before every request (defense-in-depth SSRF check)
    const verifiedServer = validateVkLongPollServerUrl(session.server.toString());
    if (!verifiedServer) {
      this.session = null;
      return { polled: false, eventsProcessed: 0, backoffMs: 8000 };
    }

    const waitSeconds = this.deps.waitSeconds ?? 25;
    const pollUrl = new URL(verifiedServer.toString());
    pollUrl.searchParams.set('act', 'a_check');
    pollUrl.searchParams.set('key', session.key);
    pollUrl.searchParams.set('ts', session.ts);
    pollUrl.searchParams.set('wait', String(waitSeconds));

    const controller = new AbortController();
    this.wakeAbortController = controller;
    const timeoutTimer = setTimeout(() => controller.abort(), (waitSeconds + 10) * 1000);
    const fetchImpl = this.deps.fetchImpl || (fetch as unknown as FetchLike);

    try {
      this.statusState.lastPollAt = new Date().toISOString();
      const resp = await fetchImpl(pollUrl.toString(), {
        method: 'GET',
        signal: controller.signal,
      });

      if (!resp.ok) {
        this.statusState.lastError = `Long Poll HTTP ${resp.status}`;
        this.session = null;
        return { polled: true, eventsProcessed: 0, backoffMs: 5000 };
      }

      const data = (await resp.json().catch(() => ({}))) as {
        failed?: number;
        ts?: string | number;
        updates?: VkLongPollUpdate[];
      };

      if (data.failed) {
        if (data.failed === 1) {
          if (data.ts !== undefined && this.session) {
            this.session.ts = String(data.ts);
          }
          return { polled: true, eventsProcessed: 0, backoffMs: 100 };
        }
        if (data.failed === 2) {
          // Key expired, refresh key while keeping ts if present
          const savedTs = this.session?.ts;
          await this.ensureSession(token, true);
          if (this.session && savedTs && data.ts === undefined) {
            this.session.ts = savedTs;
          }
          return { polled: true, eventsProcessed: 0, backoffMs: 150 };
        }
        if (data.failed === 3) {
          // Both key and ts expired: full session reset
          this.session = null;
          await this.ensureSession(token, true);
          return { polled: true, eventsProcessed: 0, backoffMs: 150 };
        }
        this.session = null;
        return { polled: true, eventsProcessed: 0, backoffMs: 4000 };
      }

      if (data.ts !== undefined && this.session) {
        this.session.ts = String(data.ts);
      }
      this.statusState.lastError = undefined;

      const updates = Array.isArray(data.updates) ? data.updates : [];
      let eventsProcessed = 0;
      for (const upd of updates) {
        if (upd?.type === 'message_event' && upd.object) {
          this.statusState.lastEventAt = new Date().toISOString();
          eventsProcessed += 1;
          try {
            await this.deps.onMessageEvent(upd.object);
          } catch (err) {
            console.warn('[VK] onMessageEvent handler error:', sanitizeVkLogText(String(err)));
          }
        }
      }

      return { polled: true, eventsProcessed };
    } catch (err) {
      const msg = err instanceof Error ? err.name : '';
      if (msg !== 'AbortError') {
        this.statusState.lastError = sanitizeVkLogText(err instanceof Error ? err.message : 'Long Poll error');
        return { polled: false, eventsProcessed: 0, backoffMs: 4000 };
      }
      return { polled: false, eventsProcessed: 0, backoffMs: 100 };
    } finally {
      clearTimeout(timeoutTimer);
      if (this.wakeAbortController === controller) {
        this.wakeAbortController = null;
      }
    }
  }

  start(): void {
    if (this.started) return;
    if (isVkLongPollDisabledByEnv()) {
      this.statusState.active = false;
      this.statusState.disabledReason = process.env.K_SERVICE
        ? 'Отключён в preview-среде (K_SERVICE)'
        : 'Отключён настройкой окружения';
      console.info(`[VK] Bots Long Poll skipped: ${this.statusState.disabledReason}`);
      return;
    }

    this.started = true;
    this.statusState.active = true;
    this.statusState.disabledReason = undefined;

    const runLoop = async () => {
      while (this.started) {
        const res = await this.step();
        const delayMs = res.backoffMs ?? 50;
        if (delayMs > 0) {
          await this.sleepInterruptible(delayMs);
        }
      }
    };

    void runLoop();
  }

  stop(): void {
    this.started = false;
    this.statusState.active = false;
    if (this.wakeAbortController) {
      this.wakeAbortController.abort();
      this.wakeAbortController = null;
    }
  }
}
