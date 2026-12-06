import type { QQIntentDefinition } from "./api";

export const QQ_INTENT_CATALOG: QQIntentDefinition[] = [
  {
    key: "GROUP_AND_C2C_EVENT",
    name: "QQ 群聊与单聊事件",
    bit: 25,
    value: 1 << 25,
    category: "group_c2c",
    requiresApproval: false,
    description: "接收 QQ 群 @消息、全量群消息、单聊消息以及好友/进退群通知",
    events: [
      "C2C_MESSAGE_CREATE",
      "GROUP_AT_MESSAGE_CREATE",
      "GROUP_MESSAGE_CREATE",
      "FRIEND_ADD",
      "GROUP_ADD_ROBOT",
    ],
  },
  {
    key: "PUBLIC_GUILD_MESSAGES",
    name: "频道公域 @消息",
    bit: 30,
    value: 1 << 30,
    category: "guild_public",
    requiresApproval: false,
    description: "默认基础权限：接收频道内 @机器人消息与公域消息撤回",
    events: ["AT_MESSAGE_CREATE", "PUBLIC_MESSAGE_DELETE"],
  },
  {
    key: "GUILDS",
    name: "频道与子频道变更",
    bit: 0,
    value: 1 << 0,
    category: "guild_public",
    requiresApproval: false,
    description: "默认基础权限：机器人加入/退出频道与子频道管理变更",
    events: ["GUILD_CREATE", "GUILD_UPDATE", "CHANNEL_CREATE", "CHANNEL_DELETE"],
  },
  {
    key: "GUILD_MEMBERS",
    name: "频道成员变更",
    bit: 1,
    value: 1 << 1,
    category: "guild_public",
    requiresApproval: false,
    description: "默认基础权限：频道成员加入、资料更新或移除事件",
    events: ["GUILD_MEMBER_ADD", "GUILD_MEMBER_UPDATE", "GUILD_MEMBER_REMOVE"],
  },
  {
    key: "INTERACTION",
    name: "消息互动回调",
    bit: 26,
    value: 1 << 26,
    category: "interaction",
    requiresApproval: false,
    description: "监听 Markdown 键盘按钮点击等消息互动事件",
    events: ["INTERACTION_CREATE"],
  },
  {
    key: "MESSAGE_AUDIT",
    name: "消息审核通知",
    bit: 27,
    value: 1 << 27,
    category: "interaction",
    requiresApproval: false,
    description: "接收主动消息审核通过或驳回的异步通知",
    events: ["MESSAGE_AUDIT_PASS", "MESSAGE_AUDIT_REJECT"],
  },
  {
    key: "DIRECT_MESSAGE",
    name: "频道私信消息",
    bit: 12,
    value: 1 << 12,
    category: "guild_public",
    requiresApproval: true,
    description: "接收频道私信会话消息（需在开放平台开通对应能力）",
    events: ["DIRECT_MESSAGE_CREATE", "DIRECT_MESSAGE_DELETE"],
  },
  {
    key: "GUILD_MESSAGE_REACTIONS",
    name: "频道消息表情表态",
    bit: 10,
    value: 1 << 10,
    category: "guild_public",
    requiresApproval: true,
    description: "接收频道内对消息添加/取消表情表态通知",
    events: ["MESSAGE_REACTION_ADD", "MESSAGE_REACTION_REMOVE"],
  },
  {
    key: "GUILD_MESSAGES",
    name: "频道全量消息（私域）",
    bit: 9,
    value: 1 << 9,
    category: "guild_private",
    requiresApproval: true,
    description: "仅私域机器人可申请：监听频道内全部普通消息",
    events: ["MESSAGE_CREATE", "MESSAGE_DELETE"],
  },
  {
    key: "OPEN_FORUMS_EVENT",
    name: "频道论坛事件（公域）",
    bit: 18,
    value: 1 << 18,
    category: "guild_public",
    requiresApproval: true,
    description: "公域频道发帖与评论变更通知",
    events: ["OPEN_FORUM_THREAD_CREATE", "OPEN_FORUM_POST_CREATE"],
  },
  {
    key: "AUDIO_OR_LIVE_CHANNEL_MEMBER",
    name: "音视频/直播子频道成员",
    bit: 19,
    value: 1 << 19,
    category: "guild_public",
    requiresApproval: true,
    description: "成员进出音视频或直播子频道事件",
    events: ["AUDIO_OR_LIVE_CHANNEL_MEMBER_ENTER", "AUDIO_OR_LIVE_CHANNEL_MEMBER_EXIT"],
  },
  {
    key: "FORUMS_EVENT",
    name: "频道论坛事件（私域）",
    bit: 28,
    value: 1 << 28,
    category: "guild_private",
    requiresApproval: true,
    description: "仅私域机器人可申请：论坛主题/帖子/回复全量事件",
    events: ["FORUM_THREAD_CREATE", "FORUM_POST_CREATE", "FORUM_REPLY_CREATE"],
  },
  {
    key: "AUDIO_ACTION",
    name: "音频播放控制事件",
    bit: 29,
    value: 1 << 29,
    category: "guild_private",
    requiresApproval: true,
    description: "音频子频道播放控制与上下麦通知",
    events: ["AUDIO_START", "AUDIO_FINISH", "AUDIO_ON_MIC", "AUDIO_OFF_MIC"],
  },
];

export const DEFAULT_INTENTS_VALUE = (1 << 25) | (1 << 30);

export function hasIntentBit(mask: number, bit: number): boolean {
  return (mask & (1 << bit)) !== 0;
}

export function toggleIntentBit(mask: number, bit: number, checked: boolean): number {
  if (checked) {
    return (mask | (1 << bit)) >>> 0;
  }
  return (mask & ~(1 << bit)) >>> 0;
}

export function countSelectedIntents(mask: number): number {
  return QQ_INTENT_CATALOG.filter((item) => hasIntentBit(mask, item.bit)).length;
}
