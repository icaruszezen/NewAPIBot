export const QQ_API_V2_URLS = {
  tokenEndpoint: "https://api.bot.qq.com/app/getAppAccessToken",
  productionApiBase: "https://api.bot.qq.com",
  sandboxApiBase: "https://sandbox.api.sgroup.qq.com",
  docsUrl: "https://bot.q.qq.com/wiki/develop/api-v2/",
  consoleUrl: "https://q.qq.com/",
} as const;

export const QQ_ALLOWED_WEBHOOK_PORTS = [80, 443, 8080, 8443] as const;

export const QQ_OPCODES = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  IDENTIFY: 2,
  RESUME: 6,
  RECONNECT: 7,
  INVALID_SESSION: 9,
  HELLO: 10,
  HEARTBEAT_ACK: 11,
  HTTP_CALLBACK_ACK: 12,
  CALLBACK_VALIDATION: 13,
} as const;

export interface QQIntentDefinition {
  key: string;
  name: string;
  bit: number;
  value: number;
  category: "group_c2c" | "guild_public" | "guild_private" | "interaction";
  requiresApproval: boolean;
  description: string;
  events: string[];
}

export const QQ_INTENTS: QQIntentDefinition[] = [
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
      "FRIEND_DEL",
      "GROUP_ADD_ROBOT",
      "GROUP_DEL_ROBOT",
    ],
  },
  {
    key: "PUBLIC_GUILD_MESSAGES",
    name: "频道公域 @消息",
    bit: 30,
    value: 1 << 30,
    category: "guild_public",
    requiresApproval: false,
    description: "基础默认权限：接收频道内 @机器人 消息与公域消息撤回事件",
    events: ["AT_MESSAGE_CREATE", "PUBLIC_MESSAGE_DELETE"],
  },
  {
    key: "GUILDS",
    name: "频道与子频道变更",
    bit: 0,
    value: 1 << 0,
    category: "guild_public",
    requiresApproval: false,
    description: "基础默认权限：机器人加入/退出频道、子频道创建/更新/删除事件",
    events: [
      "GUILD_CREATE",
      "GUILD_UPDATE",
      "GUILD_DELETE",
      "CHANNEL_CREATE",
      "CHANNEL_UPDATE",
      "CHANNEL_DELETE",
    ],
  },
  {
    key: "GUILD_MEMBERS",
    name: "频道成员变更",
    bit: 1,
    value: 1 << 1,
    category: "guild_public",
    requiresApproval: false,
    description: "基础默认权限：频道成员加入、资料更新或退出事件",
    events: ["GUILD_MEMBER_ADD", "GUILD_MEMBER_UPDATE", "GUILD_MEMBER_REMOVE"],
  },
  {
    key: "INTERACTION",
    name: "消息互动回调",
    bit: 26,
    value: 1 << 26,
    category: "interaction",
    requiresApproval: false,
    description: "接收 Markdown 按钮组件点击等互动事件",
    events: ["INTERACTION_CREATE"],
  },
  {
    key: "MESSAGE_AUDIT",
    name: "消息审核通知",
    bit: 27,
    value: 1 << 27,
    category: "interaction",
    requiresApproval: false,
    description: "接收主动消息审核通过/不通过异步回执",
    events: ["MESSAGE_AUDIT_PASS", "MESSAGE_AUDIT_REJECT"],
  },
  {
    key: "DIRECT_MESSAGE",
    name: "频道私信消息",
    bit: 12,
    value: 1 << 12,
    category: "guild_public",
    requiresApproval: true,
    description: "接收频道私信会话消息（需开放平台权限）",
    events: ["DIRECT_MESSAGE_CREATE", "DIRECT_MESSAGE_DELETE"],
  },
  {
    key: "GUILD_MESSAGE_REACTIONS",
    name: "频道消息表情表态",
    bit: 10,
    value: 1 << 10,
    category: "guild_public",
    requiresApproval: true,
    description: "监听用户对子频道消息添加或取消表情表态",
    events: ["MESSAGE_REACTION_ADD", "MESSAGE_REACTION_REMOVE"],
  },
  {
    key: "GUILD_MESSAGES",
    name: "频道全量消息（私域）",
    bit: 9,
    value: 1 << 9,
    category: "guild_private",
    requiresApproval: true,
    description: "仅私域机器人可用：接收频道内所有普通消息",
    events: ["MESSAGE_CREATE", "MESSAGE_DELETE"],
  },
  {
    key: "OPEN_FORUMS_EVENT",
    name: "频道论坛事件（公域）",
    bit: 18,
    value: 1 << 18,
    category: "guild_public",
    requiresApproval: true,
    description: "接收公域频道帖子与评论变更通知",
    events: ["OPEN_FORUM_THREAD_CREATE", "OPEN_FORUM_POST_CREATE"],
  },
  {
    key: "AUDIO_OR_LIVE_CHANNEL_MEMBER",
    name: "音视频/直播子频道成员",
    bit: 19,
    value: 1 << 19,
    category: "guild_public",
    requiresApproval: true,
    description: "监听用户进出音视频或直播子频道事件",
    events: ["AUDIO_OR_LIVE_CHANNEL_MEMBER_ENTER", "AUDIO_OR_LIVE_CHANNEL_MEMBER_EXIT"],
  },
  {
    key: "FORUMS_EVENT",
    name: "频道论坛事件（私域）",
    bit: 28,
    value: 1 << 28,
    category: "guild_private",
    requiresApproval: true,
    description: "仅私域机器人可用：完整论坛主题、帖子与回复事件",
    events: ["FORUM_THREAD_CREATE", "FORUM_POST_CREATE", "FORUM_REPLY_CREATE"],
  },
  {
    key: "AUDIO_ACTION",
    name: "音频播放控制事件",
    bit: 29,
    value: 1 << 29,
    category: "guild_private",
    requiresApproval: true,
    description: "音频子频道播放开始/结束、上麦/下麦事件",
    events: ["AUDIO_START", "AUDIO_FINISH", "AUDIO_ON_MIC", "AUDIO_OFF_MIC"],
  },
];

export const DEFAULT_QQ_INTENTS = (1 << 25) | (1 << 30);

export const QQ_TOKEN_ERROR_CODES: Record<number, string> = {
  100001: "请求过于频繁（Too many requests），请稍后重试",
  100007: "AppID 无效，或机器人已被封禁/删除，请核对 QQ 开放平台配置",
  100016: "AppID 或 AppSecret（ClientSecret）不匹配，请核对开放平台凭证",
  10004: "AppID 对应的机器人不存在，请检查 AppID 是否填写正确",
};

export const QQ_WS_CLOSE_CODES: Record<number, { message: string; canResume: boolean; canIdentify: boolean }> = {
  4001: { message: "无效的 OpCode", canResume: false, canIdentify: false },
  4002: { message: "无效的 Payload", canResume: false, canIdentify: false },
  4006: { message: "Session ID 已失效，需重新 Identify", canResume: false, canIdentify: true },
  4007: { message: "序列号 seq 错误，需重新 Identify", canResume: false, canIdentify: true },
  4008: { message: "发送频率过快，触发频控", canResume: true, canIdentify: true },
  4009: { message: "连接已过期，可发起 Resume 重连", canResume: true, canIdentify: true },
  4010: { message: "无效的 Shard 分片参数", canResume: false, canIdentify: false },
  4011: { message: "单连接承载 Guild 过多，需要增加分片数", canResume: false, canIdentify: false },
  4012: { message: "无效的网关版本", canResume: false, canIdentify: false },
  4013: { message: "无效的 Intents 参数", canResume: false, canIdentify: false },
  4014: { message: "包含无权限订阅的 Intents，请精简事件订阅范围", canResume: false, canIdentify: false },
  4914: { message: "机器人已下架，仅允许连接沙箱环境", canResume: false, canIdentify: false },
  4915: { message: "机器人已被封禁，请联系 QQ 开放平台解封", canResume: false, canIdentify: false },
};
