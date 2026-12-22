import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

export interface VkMessageRecord {
  id: number;
  orderNumber: string;
  peerId: string;
  messageId: number | null;
  conversationMessageId: number | null;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertVkMessageInput {
  orderNumber: string;
  peerId: string;
  messageId?: number | null;
  conversationMessageId?: number | null;
  text: string;
  nowIso?: string;
}

export interface UpdateVkMessageInput {
  id: number;
  messageId?: number | null;
  conversationMessageId?: number | null;
  text: string;
  nowIso?: string;
}

interface RawVkMessageRow {
  id: number;
  order_number: string;
  peer_id: string;
  message_id: number | null;
  conversation_message_id: number | null;
  text: string;
  created_at: string;
  updated_at: string;
}

function mapRow(row: RawVkMessageRow): VkMessageRecord {
  return {
    id: row.id,
    orderNumber: row.order_number,
    peerId: row.peer_id,
    messageId: row.message_id ?? null,
    conversationMessageId: row.conversation_message_id ?? null,
    text: row.text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class VkMessagesStore {
  private readonly db: Database.Database;
  private readonly stmtUpsert: Database.Statement;
  private readonly stmtGetByOrderNumber: Database.Statement;
  private readonly stmtFindByPeerAndMsgId: Database.Statement;
  private readonly stmtFindByPeerAndCmid: Database.Statement;
  private readonly stmtFindByOrderAndPeer: Database.Statement;
  private readonly stmtUpdateContent: Database.Statement;
  private readonly stmtBackfillCmid: Database.Statement;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    if (dbPath !== ':memory:') {
      this.db.pragma('journal_mode = WAL');
    }
    this.db.pragma('busy_timeout = 5000');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vk_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL,
        peer_id TEXT NOT NULL,
        message_id INTEGER,
        conversation_message_id INTEGER,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(order_number, peer_id)
      );
      CREATE INDEX IF NOT EXISTS idx_vk_messages_order_number
        ON vk_messages(order_number);
      CREATE INDEX IF NOT EXISTS idx_vk_messages_peer_cmid
        ON vk_messages(peer_id, conversation_message_id);
      CREATE INDEX IF NOT EXISTS idx_vk_messages_peer_msgid
        ON vk_messages(peer_id, message_id);
    `);

    this.stmtUpsert = this.db.prepare(`
      INSERT INTO vk_messages (
        order_number,
        peer_id,
        message_id,
        conversation_message_id,
        text,
        created_at,
        updated_at
      ) VALUES (
        @order_number,
        @peer_id,
        @message_id,
        @conversation_message_id,
        @text,
        @created_at,
        @updated_at
      )
      ON CONFLICT(order_number, peer_id) DO UPDATE SET
        message_id = COALESCE(excluded.message_id, vk_messages.message_id),
        conversation_message_id = COALESCE(excluded.conversation_message_id, vk_messages.conversation_message_id),
        text = excluded.text,
        updated_at = excluded.updated_at
    `);

    this.stmtGetByOrderNumber = this.db.prepare(`
      SELECT id, order_number, peer_id, message_id, conversation_message_id, text, created_at, updated_at
      FROM vk_messages
      WHERE order_number = ?
      ORDER BY id ASC
    `);

    this.stmtFindByPeerAndMsgId = this.db.prepare(`
      SELECT id, order_number, peer_id, message_id, conversation_message_id, text, created_at, updated_at
      FROM vk_messages
      WHERE peer_id = ? AND message_id = ?
      LIMIT 1
    `);

    this.stmtFindByPeerAndCmid = this.db.prepare(`
      SELECT id, order_number, peer_id, message_id, conversation_message_id, text, created_at, updated_at
      FROM vk_messages
      WHERE peer_id = ? AND conversation_message_id = ?
      LIMIT 1
    `);

    this.stmtFindByOrderAndPeer = this.db.prepare(`
      SELECT id, order_number, peer_id, message_id, conversation_message_id, text, created_at, updated_at
      FROM vk_messages
      WHERE order_number = ? AND peer_id = ?
      LIMIT 1
    `);

    this.stmtUpdateContent = this.db.prepare(`
      UPDATE vk_messages
      SET
        message_id = COALESCE(@message_id, message_id),
        conversation_message_id = COALESCE(@conversation_message_id, conversation_message_id),
        text = @text,
        updated_at = @updated_at
      WHERE id = @id
    `);

    this.stmtBackfillCmid = this.db.prepare(`
      UPDATE vk_messages
      SET
        conversation_message_id = COALESCE(conversation_message_id, @conversation_message_id),
        updated_at = @updated_at
      WHERE order_number = @order_number AND peer_id = @peer_id
    `);
  }

  upsertMessage(input: UpsertVkMessageInput): VkMessageRecord | null {
    const nowIso = input.nowIso || new Date().toISOString();
    const messageId =
      typeof input.messageId === 'number' && Number.isInteger(input.messageId) && input.messageId > 0
        ? input.messageId
        : null;
    const conversationMessageId =
      typeof input.conversationMessageId === 'number' &&
      Number.isInteger(input.conversationMessageId) &&
      input.conversationMessageId > 0
        ? input.conversationMessageId
        : null;

    this.stmtUpsert.run({
      order_number: String(input.orderNumber),
      peer_id: String(input.peerId),
      message_id: messageId,
      conversation_message_id: conversationMessageId,
      text: String(input.text),
      created_at: nowIso,
      updated_at: nowIso,
    });

    const row = this.stmtFindByOrderAndPeer.get(
      String(input.orderNumber),
      String(input.peerId),
    ) as RawVkMessageRow | undefined;
    return row ? mapRow(row) : null;
  }

  getByOrderNumber(orderNumber: string): VkMessageRecord[] {
    const rows = this.stmtGetByOrderNumber.all(String(orderNumber)) as RawVkMessageRow[];
    return rows.map(mapRow);
  }

  findByPeerAndMessageIds(
    peerId: string,
    opts: { messageId?: number | null; conversationMessageId?: number | null },
  ): VkMessageRecord | null {
    if (typeof opts.conversationMessageId === 'number' && opts.conversationMessageId > 0) {
      const byCmid = this.stmtFindByPeerAndCmid.get(
        String(peerId),
        opts.conversationMessageId,
      ) as RawVkMessageRow | undefined;
      if (byCmid) return mapRow(byCmid);
    }
    if (typeof opts.messageId === 'number' && opts.messageId > 0) {
      const byMsg = this.stmtFindByPeerAndMsgId.get(
        String(peerId),
        opts.messageId,
      ) as RawVkMessageRow | undefined;
      if (byMsg) return mapRow(byMsg);
    }
    return null;
  }

  updateMessageContent(input: UpdateVkMessageInput): void {
    const nowIso = input.nowIso || new Date().toISOString();
    this.stmtUpdateContent.run({
      id: input.id,
      message_id:
        typeof input.messageId === 'number' && Number.isInteger(input.messageId) && input.messageId > 0
          ? input.messageId
          : null,
      conversation_message_id:
        typeof input.conversationMessageId === 'number' &&
        Number.isInteger(input.conversationMessageId) &&
        input.conversationMessageId > 0
          ? input.conversationMessageId
          : null,
      text: String(input.text),
      updated_at: nowIso,
    });
  }

  backfillConversationMessageId(
    orderNumber: string,
    peerId: string,
    conversationMessageId: number,
    nowIso = new Date().toISOString(),
  ): void {
    if (!Number.isInteger(conversationMessageId) || conversationMessageId <= 0) return;
    this.stmtBackfillCmid.run({
      order_number: String(orderNumber),
      peer_id: String(peerId),
      conversation_message_id: conversationMessageId,
      updated_at: nowIso,
    });
  }

  close(): void {
    this.db.close();
  }
}
