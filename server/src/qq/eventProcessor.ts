import type { QQBotRow, Repository } from "../db/repositories.js";
import type { QQBotApiClient } from "./client.js";

export interface QQDispatchPayload {
  id?: string;
  op: number;
  s?: number;
  t?: string;
  d?: Record<string, unknown>;
}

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

export async function handleAutoReplyIfMatched(
  bot: QQBotRow,
  payload: QQDispatchPayload,
  client: QQBotApiClient,
  repo: Repository,
): Promise<void> {
  if (bot.auto_reply_enabled !== 1 || !payload.t || !payload.d) {
    return;
  }

  const content = typeof payload.d.content === "string" ? payload.d.content.trim() : "";
  const keyword = bot.auto_reply_keyword.trim();
  if (!keyword || !content.includes(keyword)) {
    return;
  }

  const msgId = typeof payload.d.id === "string" ? payload.d.id : undefined;
  try {
    if (payload.t === "C2C_MESSAGE_CREATE") {
      const author = payload.d.author as Record<string, unknown> | undefined;
      const openid = typeof author?.user_openid === "string" ? author.user_openid : undefined;
      if (openid) {
        await client.sendC2CMessage(bot, openid, {
          content: bot.auto_reply_text,
          msg_id: msgId,
        });
      }
    } else if (payload.t === "GROUP_AT_MESSAGE_CREATE" || payload.t === "GROUP_MESSAGE_CREATE") {
      const groupOpenId =
        typeof payload.d.group_openid === "string" ? payload.d.group_openid : undefined;
      if (groupOpenId) {
        await client.sendGroupMessage(bot, groupOpenId, {
          content: bot.auto_reply_text,
          msg_id: msgId,
        });
      }
    } else if (payload.t === "AT_MESSAGE_CREATE") {
      const channelId =
        typeof payload.d.channel_id === "string" ? payload.d.channel_id : undefined;
      if (channelId) {
        await client.sendChannelMessage(bot, channelId, {
          content: bot.auto_reply_text,
          msg_id: msgId,
        });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "自动回复发送失败";
    repo.updateBotRuntime(bot.id, { lastError: `自动回复失败: ${message}` });
  }
}
