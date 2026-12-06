import { parseTriggerKeywords, type QQBotRow, type Repository } from "../db/repositories.js";
import type { ChannelMonitorService } from "../monitor/monitorService.js";
import type { QQBotApiClient } from "./client.js";
import { QQ_OPCODES } from "./constants.js";

export interface QQDispatchPayload {
  id?: string;
  op: number;
  s?: number;
  t?: string;
  d?: Record<string, unknown>;
}

export const QQ_CHAT_MESSAGE_EVENT_TYPES = new Set([
  "C2C_MESSAGE_CREATE",
  "GROUP_AT_MESSAGE_CREATE",
  "GROUP_MESSAGE_CREATE",
  "AT_MESSAGE_CREATE",
  "MESSAGE_CREATE",
  "DIRECT_MESSAGE_CREATE",
]);

export function isQQChatMessageEvent(eventType?: string): boolean {
  return Boolean(eventType && QQ_CHAT_MESSAGE_EVENT_TYPES.has(eventType));
}

export function stripQQMessageMentions(content: string): string {
  return content
    .replace(/<@!?\d+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isBotAuthorPayload(data?: Record<string, unknown>): boolean {
  const author = data?.author as Record<string, unknown> | undefined;
  return author?.bot === true;
}

export interface QQAutoReplyMatchResult {
  matched: boolean;
  replied: boolean;
  matchedKeyword?: string;
}

export type QQMessageDispatchOutcome =
  | {
      replied: true;
      feature: "channel_monitor" | "auto_reply";
      matchedKeyword: string;
    }
  | {
      replied: false;
      reason:
        | "not_dispatch"
        | "not_chat_message"
        | "bot_disabled"
        | "bot_author"
        | "empty_content"
        | "cooldown_skipped"
        | "feature_error"
        | "unmatched_silent";
      matchedKeyword?: string;
    };

export function summarizeQQEvent(eventType: string, data?: Record<string, unknown>): string {
  const content =
    typeof data?.content === "string" ? data.content.trim().slice(0, 120) : undefined;

  switch (eventType) {
    case "C2C_MESSAGE_CREATE":
      return content ? `单聊消息：${content}` : "收到 QQ 单聊消息";
    case "GROUP_AT_MESSAGE_CREATE":
      return content ? `群聊 @消息：${content}` : "收到 QQ 群 @机器人消息";
    case "GROUP_MESSAGE_CREATE":
      return content ? `群全量消息：${content}` : "收到 QQ 群消息";
    case "AT_MESSAGE_CREATE":
      return content ? `频道 @消息：${content}` : "收到频道 @机器人消息";
    case "MESSAGE_CREATE":
      return content ? `频道消息：${content}` : "收到频道消息";
    case "DIRECT_MESSAGE_CREATE":
      return content ? `频道私信：${content}` : "收到频道私信消息";
    case "FRIEND_ADD":
      return "用户添加了机器人为好友";
    case "FRIEND_DEL":
      return "用户移除了机器人好友";
    case "GROUP_ADD_ROBOT":
      return "机器人被拉入新的 QQ 群";
    case "GROUP_DEL_ROBOT":
      return "机器人已移出 QQ 群";
    case "INTERACTION_CREATE":
      return "收到互动按钮回调事件";
    case "READY":
      return "WebSocket 网关鉴权成功 (READY)";
    case "RESUMED":
      return "WebSocket 会话断线恢复成功 (RESUMED)";
    default:
      return content ? `${eventType}: ${content}` : `收到事件 ${eventType}`;
  }
}

export function formatEventSummaryWithOutcome(
  baseSummary: string,
  outcome: QQMessageDispatchOutcome,
): string {
  if (outcome.replied) {
    if (outcome.feature === "channel_monitor") {
      return `${baseSummary}（命中「${outcome.matchedKeyword}」，已回复渠道监控）`;
    }
    return `${baseSummary}（命中「${outcome.matchedKeyword}」，已触发连通测试回复）`;
  }

  switch (outcome.reason) {
    case "unmatched_silent":
      return `${baseSummary}（未命中平台功能提示词，已静默不回复）`;
    case "empty_content":
      return `${baseSummary}（消息无有效文本，已静默不回复）`;
    case "cooldown_skipped":
      return outcome.matchedKeyword
        ? `${baseSummary}（命中「${outcome.matchedKeyword}」，冷却期内静默不回复）`
        : `${baseSummary}（冷却期内静默不回复）`;
    case "feature_error":
      return outcome.matchedKeyword
        ? `${baseSummary}（命中「${outcome.matchedKeyword}」，执行异常未回复）`
        : `${baseSummary}（执行异常未回复）`;
    case "bot_author":
      return `${baseSummary}（忽略机器人消息，静默不回复）`;
    case "bot_disabled":
      return `${baseSummary}（机器人已停用，静默不回复）`;
    default:
      return baseSummary;
  }
}

/**
 * Matches and sends the optional bot connectivity test keyword reply (e.g. `/ping`).
 * Uses strict exact matching against mention-stripped content so regular chat never triggers false replies.
 */
export async function handleAutoReplyIfMatched(
  bot: QQBotRow,
  payload: QQDispatchPayload,
  client: QQBotApiClient,
  repo: Repository,
): Promise<QQAutoReplyMatchResult> {
  if (bot.enabled !== 1 || bot.auto_reply_enabled !== 1 || !payload.t || !payload.d) {
    return { matched: false, replied: false };
  }

  if (!isQQChatMessageEvent(payload.t) || isBotAuthorPayload(payload.d)) {
    return { matched: false, replied: false };
  }

  const rawContent = typeof payload.d.content === "string" ? payload.d.content : "";
  const cleanedContent = stripQQMessageMentions(rawContent);
  const replyText = bot.auto_reply_text.trim();
  const keywords = parseTriggerKeywords(bot.auto_reply_keyword);

  if (!cleanedContent || !replyText || keywords.length === 0) {
    return { matched: false, replied: false };
  }

  const normalizedContent = cleanedContent.toLowerCase();
  const matchedKeyword = keywords.find((kw) => normalizedContent === kw.toLowerCase());
  if (!matchedKeyword) {
    return { matched: false, replied: false };
  }

  const msgId = typeof payload.d.id === "string" ? payload.d.id : undefined;
  try {
    if (payload.t === "C2C_MESSAGE_CREATE") {
      const author = payload.d.author as Record<string, unknown> | undefined;
      const openid = typeof author?.user_openid === "string" ? author.user_openid.trim() : "";
      if (!openid) return { matched: true, replied: false, matchedKeyword };
      await client.sendC2CMessage(bot, openid, {
        content: replyText,
        msg_id: msgId,
      });
      return { matched: true, replied: true, matchedKeyword };
    }

    if (payload.t === "GROUP_AT_MESSAGE_CREATE" || payload.t === "GROUP_MESSAGE_CREATE") {
      const groupOpenId =
        typeof payload.d.group_openid === "string" ? payload.d.group_openid.trim() : "";
      if (!groupOpenId) return { matched: true, replied: false, matchedKeyword };
      await client.sendGroupMessage(bot, groupOpenId, {
        content: replyText,
        msg_id: msgId,
      });
      return { matched: true, replied: true, matchedKeyword };
    }

    if (payload.t === "AT_MESSAGE_CREATE" || payload.t === "MESSAGE_CREATE") {
      const channelId =
        typeof payload.d.channel_id === "string" ? payload.d.channel_id.trim() : "";
      if (!channelId) return { matched: true, replied: false, matchedKeyword };
      await client.sendChannelMessage(bot, channelId, {
        content: replyText,
        msg_id: msgId,
      });
      return { matched: true, replied: true, matchedKeyword };
    }

    return { matched: true, replied: false, matchedKeyword };
  } catch (err) {
    const message = err instanceof Error ? err.message : "自动回复发送失败";
    repo.updateBotRuntime(bot.id, { lastError: `自动回复失败: ${message}` });
    return { matched: true, replied: false, matchedKeyword };
  }
}

/**
 * Central incoming QQ event dispatcher shared by WebSocket Gateway and HTTP Webhook.
 *
 * Strict silent-on-miss guarantee:
 * Any conversation message that does NOT match an enabled platform feature trigger keyword
 * (Channel Monitor keywords, or explicitly enabled bot connectivity keyword) is ignored silently
 * with zero outgoing QQ API calls and zero reply content.
 */
export async function dispatchIncomingQQEvent(params: {
  bot: QQBotRow;
  payload: QQDispatchPayload;
  client: QQBotApiClient;
  repo: Repository;
  monitorService?: ChannelMonitorService;
  eventLogId?: number;
  baseSummary?: string;
}): Promise<QQMessageDispatchOutcome> {
  const { bot, payload, client, repo, monitorService, eventLogId } = params;

  const finalize = (outcome: QQMessageDispatchOutcome): QQMessageDispatchOutcome => {
    if (eventLogId !== undefined && payload.t && isQQChatMessageEvent(payload.t)) {
      const baseSummary = params.baseSummary ?? summarizeQQEvent(payload.t, payload.d);
      const updatedSummary = formatEventSummaryWithOutcome(baseSummary, outcome);
      if (updatedSummary !== baseSummary) {
        try {
          repo.updateEventLogSummary(eventLogId, updatedSummary);
        } catch {
          // Non-fatal logging update failure
        }
      }
    }
    return outcome;
  };

  if (payload.op !== QQ_OPCODES.DISPATCH || !payload.t || !payload.d) {
    return { replied: false, reason: "not_dispatch" };
  }

  if (!isQQChatMessageEvent(payload.t)) {
    return { replied: false, reason: "not_chat_message" };
  }

  if (bot.enabled !== 1) {
    return finalize({ replied: false, reason: "bot_disabled" });
  }

  if (isBotAuthorPayload(payload.d)) {
    return finalize({ replied: false, reason: "bot_author" });
  }

  const rawContent = typeof payload.d.content === "string" ? payload.d.content : "";
  const cleanedContent = stripQQMessageMentions(rawContent);
  if (!cleanedContent) {
    return finalize({ replied: false, reason: "empty_content" });
  }

  // Feature 1: Channel Monitor keyword triggers
  if (monitorService) {
    const monitorResult = await monitorService.handleIncomingQQEvent(bot, payload);
    if (monitorResult.replied) {
      return finalize({
        replied: true,
        feature: "channel_monitor",
        matchedKeyword: monitorResult.matchedKeywords.join(", "),
      });
    }
    if (monitorResult.matched) {
      return finalize({
        replied: false,
        reason: monitorResult.skippedByCooldown ? "cooldown_skipped" : "feature_error",
        matchedKeyword: monitorResult.matchedKeywords.join(", ") || undefined,
      });
    }
  }

  // Feature 2: Optional Bot connectivity test keyword reply (exact match only)
  const autoReplyResult = await handleAutoReplyIfMatched(bot, payload, client, repo);
  if (autoReplyResult.replied && autoReplyResult.matchedKeyword) {
    return finalize({
      replied: true,
      feature: "auto_reply",
      matchedKeyword: autoReplyResult.matchedKeyword,
    });
  }
  if (autoReplyResult.matched) {
    return finalize({
      replied: false,
      reason: "feature_error",
      matchedKeyword: autoReplyResult.matchedKeyword,
    });
  }

  // Default: Strictly silent — do not reply anything for non-matching conversations
  return finalize({ replied: false, reason: "unmatched_silent" });
}
