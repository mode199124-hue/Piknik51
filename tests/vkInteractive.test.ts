/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import type { OrderStatus } from '../src/types/store.ts';
import {
  VkBotsLongPollRunner,
  buildVkOrderKeyboard,
  handleVkMessageEvent,
  isVkLongPollDisabledByEnv,
  isVkPrivatePeerId,
  sanitizeVkLogText,
  sendVkOrderCardToPeer,
  syncVkOrderMessagesForOrder,
  validateVkLongPollServerUrl,
  type FetchLike,
} from '../src/server/vkInteractive.ts';
import { VkMessagesStore } from '../src/server/vkMessagesStore.ts';

interface CapturedFetchCall {
  url: string;
  method: string;
  params: URLSearchParams;
}

function createMockFetch(
  handler: (call: CapturedFetchCall) => {
    ok?: boolean;
    status?: number;
    body: unknown;
  },
): { fetchImpl: FetchLike; calls: CapturedFetchCall[] } {
  const calls: CapturedFetchCall[] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    const parsedUrl = new URL(input);
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    const params =
      init?.method === 'POST' ? new URLSearchParams(bodyText) : parsedUrl.searchParams;
    const call: CapturedFetchCall = {
      url: input,
      method: init?.method || 'GET',
      params,
    };
    calls.push(call);
    const out = handler(call);
    return {
      ok: out.ok ?? true,
      status: out.status ?? 200,
      json: async () => out.body,
    };
  };
  return { fetchImpl, calls };
}

test('sendVkOrderCardToPeer attaches inline buttons for DM and omits buttons for group chats', async () => {
  const store = new VkMessagesStore(':memory:');
  try {
    const { fetchImpl, calls } = createMockFetch((call) => {
      const peerId = call.params.get('peer_id');
      return {
        body: { response: peerId === '123456' ? 9001 : 9002 },
      };
    });

    const order = { orderNumber: 'П-1055', status: 'Новый' as OrderStatus };
    const dmRes = await sendVkOrderCardToPeer(
      {
        token: 'vk1.a.secret_token_value',
        peerId: '123456',
        text: 'ПИКНИК · Заказ П-1055\n📌 Статус: 🆕 Новый',
        order,
        vkMessagesStore: store,
        randomId: 101,
      },
      fetchImpl,
    );

    const chatRes = await sendVkOrderCardToPeer(
      {
        token: 'vk1.a.secret_token_value',
        peerId: '2000000001',
        text: 'ПИКНИК · Заказ П-1055\n📌 Статус: 🆕 Новый',
        order,
        vkMessagesStore: store,
        randomId: 102,
      },
      fetchImpl,
    );

    assert.equal(dmRes.ok, true);
    assert.equal(dmRes.sentWithKeyboard, true);
    assert.equal(dmRes.messageId, 9001);

    assert.equal(chatRes.ok, true);
    assert.equal(chatRes.sentWithKeyboard, false);
    assert.equal(calls.length, 2);

    // DM request has keyboard with required 4 callback buttons + API 5.199
    assert.equal(calls[0].params.get('v'), '5.199');
    const dmKeyboard = JSON.parse(calls[0].params.get('keyboard') || '{}') as {
      inline: boolean;
      buttons: Array<Array<{ action: { type: string; label: string; payload: string } }>>;
    };
    assert.equal(dmKeyboard.inline, true);
    const flatButtons = dmKeyboard.buttons.flat();
    assert.deepEqual(
      flatButtons.map((b) => b.action.label),
      ['⏳ Принят', '🚚 В доставке', '✅ Завершен', '❌ Отменить'],
    );
    const firstPayload = JSON.parse(flatButtons[0].action.payload) as {
      cmd: string;
      status: string;
      order: string;
    };
    assert.deepEqual(firstPayload, {
      cmd: 'status',
      status: 'accepted',
      order: 'П-1055',
    });

    // Group chat request has NO keyboard
    assert.equal(calls[1].params.get('v'), '5.199');
    assert.equal(calls[1].params.get('keyboard'), null);

    // SQLite vk_messages stores DM only (not group chat)
    const saved = store.getByOrderNumber('П-1055');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].peerId, '123456');
    assert.equal(saved[0].messageId, 9001);
  } finally {
    store.close();
  }
});

test('isVkPrivatePeerId distinguishes DM IDs from group chats and invalid IDs', () => {
  assert.equal(isVkPrivatePeerId('123456'), true);
  assert.equal(isVkPrivatePeerId(1999999999), true);
  assert.equal(isVkPrivatePeerId(2000000000), false);
  assert.equal(isVkPrivatePeerId('2000000001'), false);
  assert.equal(isVkPrivatePeerId('-100500'), false);
  assert.equal(isVkPrivatePeerId(0), false);
});

test('handleVkMessageEvent enforces fail-closed authorization (empty allowlist, foreign user, chat peer, mismatched peer/user)', async () => {
  const store = new VkMessagesStore(':memory:');
  try {
    let statusMutations = 0;
    const mockOrder = { id: 'ord_1', orderNumber: 'П-2001', status: 'Новый' as OrderStatus };

    const runAuthCase = async (
      allowedPeerIds: string[],
      eventObj: { user_id: number; peer_id: number; event_id: string },
    ) => {
      const { fetchImpl, calls } = createMockFetch(() => ({ body: { response: 1 } }));
      const res = await handleVkMessageEvent(
        {
          ...eventObj,
          payload: JSON.stringify({ cmd: 'status', status: 'accepted', order: 'П-2001' }),
        },
        {
          getToken: () => 'vk1.a.test_token',
          getAllowedPeerIds: () => allowedPeerIds,
          vkMessagesStore: store,
          findOrderByRef: () => mockOrder,
          applyOrderStatusChange: async () => {
            statusMutations += 1;
            return null;
          },
          renderOrderPlainText: () => 'text',
          fetchImpl,
        },
      );
      return { res, calls };
    };

    // 1. Empty allowlist
    const emptyCase = await runAuthCase([], {
      user_id: 111222,
      peer_id: 111222,
      event_id: 'evt_1',
    });
    assert.equal(emptyCase.res.authorized, false);
    assert.equal(emptyCase.calls[0].url.includes('messages.sendMessageEventAnswer'), true);
    assert.equal(
      JSON.parse(emptyCase.calls[0].params.get('event_data') || '{}').text,
      'Нет доступа',
    );

    // 2. Foreign user not in allowlist
    const foreignCase = await runAuthCase(['111222'], {
      user_id: 999888,
      peer_id: 999888,
      event_id: 'evt_2',
    });
    assert.equal(foreignCase.res.authorized, false);
    assert.equal(
      JSON.parse(foreignCase.calls[0].params.get('event_data') || '{}').text,
      'Нет доступа',
    );

    // 3. Callback coming from group chat peer (>= 2000000000)
    const chatCase = await runAuthCase(['111222', '2000000001'], {
      user_id: 111222,
      peer_id: 2000000001,
      event_id: 'evt_3',
    });
    assert.equal(chatCase.res.authorized, false);

    // 4. Mismatched peer_id !== user_id
    const mismatchCase = await runAuthCase(['111222', '333444'], {
      user_id: 111222,
      peer_id: 333444,
      event_id: 'evt_4',
    });
    assert.equal(mismatchCase.res.authorized, false);

    // Zero order status mutations occurred across all 4 rejected requests
    assert.equal(statusMutations, 0);
  } finally {
    store.close();
  }
});

test('handleVkMessageEvent updates order status, answers snackbar, edits VK card, and clears buttons on completion/cancellation', async () => {
  const store = new VkMessagesStore(':memory:');
  try {
    let currentOrder: { id: string; orderNumber: string; status: OrderStatus } = {
      id: 'ord_77',
      orderNumber: 'П-3007',
      status: 'Новый',
    };
    let finalizedCount = 0;

    store.upsertMessage({
      orderNumber: 'П-3007',
      peerId: '555666',
      messageId: 7001,
      conversationMessageId: null,
      text: 'ПИКНИК · Заказ П-3007\n📌 Статус: 🆕 Новый',
    });

    const { fetchImpl, calls } = createMockFetch(() => ({ body: { response: 1 } }));

    const deps = {
      getToken: () => 'vk1.a.test_token',
      getAllowedPeerIds: () => ['555666', '2000000001'],
      vkMessagesStore: store,
      findOrderByRef: (ref: string) =>
        ref === currentOrder.orderNumber || ref === currentOrder.id ? currentOrder : null,
      applyOrderStatusChange: async ({ nextStatus }: { orderId: string; nextStatus: OrderStatus }) => {
        const prevStatus = currentOrder.status;
        currentOrder = { ...currentOrder, status: nextStatus };
        if (nextStatus === 'Завершён' || nextStatus === 'Выполнен') {
          finalizedCount += 1;
        }
        return { order: currentOrder, prevStatus };
      },
      renderOrderPlainText: (o: { orderNumber: string; status: OrderStatus }) =>
        `ПИКНИК · Заказ ${o.orderNumber}\n📌 Статус: ${o.status}`,
      fetchImpl,
    };

    // 1. Authorized step: "accepted" -> buttons still active, text edited, cmid backfilled
    const resAccept = await handleVkMessageEvent(
      {
        user_id: 555666,
        peer_id: 555666,
        event_id: 'evt_accept',
        conversation_message_id: 88,
        payload: JSON.stringify({ cmd: 'status', status: 'accepted', order: 'П-3007' }),
      },
      deps,
    );
    assert.equal(resAccept.ok, true);
    assert.equal(resAccept.newStatus, 'Принят');
    assert.equal(currentOrder.status, 'Принят');

    const storedAfterAccept = store.getByOrderNumber('П-3007')[0];
    assert.equal(storedAfterAccept.conversationMessageId, 88);
    assert.equal(storedAfterAccept.text.includes('Статус: Принят'), true);

    const snackbarCall1 = calls.find((c) => c.url.includes('messages.sendMessageEventAnswer'));
    assert.ok(snackbarCall1);
    assert.equal(
      JSON.parse(snackbarCall1.params.get('event_data') || '{}').text,
      'Заказ П-3007: Принят',
    );

    const editCall1 = calls.find((c) => c.url.includes('messages.edit'));
    assert.ok(editCall1);
    assert.equal(editCall1.params.get('message_id'), '7001');
    const kb1 = JSON.parse(editCall1.params.get('keyboard') || '{}') as { buttons: unknown[] };
    assert.equal(kb1.buttons.length, 2);

    // 2. Authorized step: "completed" -> status updated, finalization called, buttons cleared!
    calls.length = 0;
    const resComplete = await handleVkMessageEvent(
      {
        user_id: 555666,
        peer_id: 555666,
        event_id: 'evt_complete',
        conversation_message_id: 88,
        payload: JSON.stringify({ cmd: 'status', status: 'completed', order: 'П-3007' }),
      },
      deps,
    );
    assert.equal(resComplete.ok, true);
    assert.equal(resComplete.newStatus, 'Завершён');
    assert.equal(finalizedCount, 1);

    const editCall2 = calls.find((c) => c.url.includes('messages.edit'));
    assert.ok(editCall2);
    assert.deepEqual(JSON.parse(editCall2.params.get('keyboard') || '{}'), {
      inline: true,
      buttons: [],
    });

    // 3. External sync (e.g., cancelled from Admin / customer) -> syncVkOrderMessagesForOrder clears buttons
    calls.length = 0;
    const cancelledKeyboard = buildVkOrderKeyboard({ orderNumber: 'П-3007', status: 'Отменён' });
    assert.deepEqual(cancelledKeyboard, { inline: true, buttons: [] });
    const syncRes = await syncVkOrderMessagesForOrder({
      order: { id: 'ord_77', orderNumber: 'П-3007', status: 'Отменён' },
      token: 'vk1.a.test_token',
      plainText: 'ПИКНИК · Заказ П-3007\n📌 Статус: Отменён',
      vkMessagesStore: store,
      fetchImpl,
    });
    assert.equal(syncRes.editedCount, 1);
    assert.deepEqual(JSON.parse(calls[0].params.get('keyboard') || '{}'), {
      inline: true,
      buttons: [],
    });
  } finally {
    store.close();
  }
});

test('VK Bots Long Poll validates server URLs, respects K_SERVICE preview disable, handles failed=1/2/3, and hot-reloads token', async () => {
  // SSRF allowlist validation
  assert.ok(validateVkLongPollServerUrl('https://lp.vk.com/wh123456'));
  assert.ok(validateVkLongPollServerUrl('https://lp.vk.ru/wh123456'));
  assert.ok(validateVkLongPollServerUrl('https://vk.com/bots'));
  assert.equal(validateVkLongPollServerUrl('http://lp.vk.com/wh123456'), null);
  assert.equal(validateVkLongPollServerUrl('https://evilvk.com/wh'), null);
  assert.equal(validateVkLongPollServerUrl('https://vk.com.evil.org/wh'), null);
  assert.equal(validateVkLongPollServerUrl('https://127.0.0.1/wh'), null);
  assert.equal(validateVkLongPollServerUrl('https://lp.vk.com:8443/wh'), null);

  // Cloud Run preview detection
  assert.equal(isVkLongPollDisabledByEnv({ K_SERVICE: 'ais-dev-preview' }), true);
  assert.equal(isVkLongPollDisabledByEnv({ NODE_ENV: 'production' }), false);

  // Log sanitization never leaks tokens or keys
  const sanitized = sanitizeVkLogText(
    'GET https://lp.vk.com/wh?act=a_check&key=supersecretkey&access_token=vk1.a.abcd_123',
  );
  assert.equal(sanitized.includes('supersecretkey'), false);
  assert.equal(sanitized.includes('vk1.a.abcd_123'), false);

  // Runner lifecycle: groups.getById -> getLongPollServer -> a_check (updates + failed=1/2/3) + hot-reload
  let activeToken = 'token_alpha';
  let lpServerCalls = 0;
  let pollStep = 0;
  const receivedEvents: unknown[] = [];

  const { fetchImpl } = createMockFetch((call) => {
    if (call.url.includes('groups.getById')) {
      return { body: { response: { groups: [{ id: 223344 }] } } };
    }
    if (call.url.includes('groups.getLongPollServer')) {
      lpServerCalls += 1;
      return {
        body: {
          response: {
            key: `lp_key_${lpServerCalls}`,
            server: 'https://lp.vk.com/wh223344',
            ts: String(100 * lpServerCalls),
          },
        },
      };
    }
    if (call.url.startsWith('https://lp.vk.com/wh223344')) {
      pollStep += 1;
      if (pollStep === 1) {
        return {
          body: {
            ts: '101',
            updates: [
              {
                type: 'message_event',
                object: { event_id: 'lp_evt_1', user_id: 123, peer_id: 123 },
              },
            ],
          },
        };
      }
      if (pollStep === 2) {
        // failed=1 -> update ts without re-fetching getLongPollServer
        return { body: { failed: 1, ts: '105' } };
      }
      if (pollStep === 3) {
        // failed=2 -> key expired, re-fetch getLongPollServer while preserving ts
        return { body: { failed: 2 } };
      }
      if (pollStep === 4) {
        // failed=3 -> key & ts expired, full session reset
        return { body: { failed: 3 } };
      }
      return { body: { ts: call.params.get('ts'), updates: [] } };
    }
    return { status: 404, ok: false, body: {} };
  });

  const runner = new VkBotsLongPollRunner({
    getToken: () => activeToken,
    onMessageEvent: async (evt) => {
      receivedEvents.push(evt);
    },
    fetchImpl,
  });

  // Step 1: receives message_event & advances ts to 101
  const s1 = await runner.step();
  assert.equal(s1.eventsProcessed, 1);
  assert.equal(receivedEvents.length, 1);
  assert.equal(runner.getSessionForTest()?.groupId, 223344);
  assert.equal(runner.getSessionForTest()?.ts, '101');
  assert.equal(lpServerCalls, 1);

  // Step 2: failed=1 -> ts updates to 105, getLongPollServer NOT called again
  await runner.step();
  assert.equal(runner.getSessionForTest()?.ts, '105');
  assert.equal(lpServerCalls, 1);

  // Step 3: failed=2 -> getLongPollServer called for new key, ts preserved at 105
  await runner.step();
  assert.equal(lpServerCalls, 2);
  assert.equal(runner.getSessionForTest()?.key, 'lp_key_2');
  assert.equal(runner.getSessionForTest()?.ts, '105');

  // Step 4: failed=3 -> full reset, new key and ts=300
  await runner.step();
  assert.equal(lpServerCalls, 3);
  assert.equal(runner.getSessionForTest()?.key, 'lp_key_3');
  assert.equal(runner.getSessionForTest()?.ts, '300');

  // Hot-reload token without restart
  activeToken = 'token_beta';
  runner.notifyConfigChanged();
  await runner.step();
  assert.equal(lpServerCalls, 4);
  assert.equal(runner.getSessionForTest()?.key, 'lp_key_4');
});
