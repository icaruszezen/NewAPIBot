import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import type { ChannelMonitorImageTheme } from "../db/repositories.js";
import {
  formatTimeInTimezone,
  type ChannelMonitorBeat,
  type ChannelMonitorHealthStatus,
  type ChannelMonitorItem,
  type ChannelMonitoringSnapshot,
} from "./newApiClient.js";

export interface RenderChannelMonitorImageOptions {
  theme?: ChannelMonitorImageTheme;
  columns?: number;
  onlyAbnormal?: boolean;
  timeZone?: string;
  scale?: number;
}

export interface RenderedMonitorImage {
  pngBuffer: Buffer;
  svg: string;
  width: number;
  height: number;
  displayedMonitors: number;
}

const SCORE_COLORS = [
  "#ef4343", // score0
  "#f87171", // score1
  "#fb7185", // score2
  "#f97316", // score3
  "#f59e0b", // score4
  "#fbbf24", // score5
  "#facc15", // score6
  "#a3e635", // score7
  "#4ade80", // score8
  "#22c55e", // score9
  "#16a34a", // score10
] as const;

interface ThemePalette {
  canvasBg: string;
  canvasAccent: string;
  cardBg: string;
  cardBorder: string;
  subCardBg: string;
  subCardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  divider: string;
  iconCircleBg: string;
  beatUnknown: string;
  badgeUpBg: string;
  badgeUpText: string;
  badgeDegradedBg: string;
  badgeDegradedText: string;
  badgeDownBg: string;
  badgeDownText: string;
  badgeUnknownBg: string;
  badgeUnknownText: string;
  headerBadgeBg: string;
  headerBadgeText: string;
  uptimeLightness: number;
}

const LIGHT_PALETTE: ThemePalette = {
  canvasBg: "#f8fafc",
  canvasAccent: "#eef2ff",
  cardBg: "#ffffff",
  cardBorder: "#e2e8f0",
  subCardBg: "#f8fafc",
  subCardBorder: "#e2e8f0",
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#64748b",
  divider: "#e2e8f0",
  iconCircleBg: "#f1f5f9",
  beatUnknown: "#cbd5e1",
  badgeUpBg: "#dcfce7",
  badgeUpText: "#15803d",
  badgeDegradedBg: "#fef3c7",
  badgeDegradedText: "#b45309",
  badgeDownBg: "#fee2e2",
  badgeDownText: "#b91c1c",
  badgeUnknownBg: "#f1f5f9",
  badgeUnknownText: "#475569",
  headerBadgeBg: "#0f172a",
  headerBadgeText: "#ffffff",
  uptimeLightness: 39,
};

const DARK_PALETTE: ThemePalette = {
  canvasBg: "#09090b",
  canvasAccent: "#111827",
  cardBg: "#18181b",
  cardBorder: "#27272a",
  subCardBg: "#111114",
  subCardBorder: "#27272a",
  textPrimary: "#f8fafc",
  textSecondary: "#cbd5e1",
  textMuted: "#94a3b8",
  divider: "#27272a",
  iconCircleBg: "#27272a",
  beatUnknown: "#3f3f46",
  badgeUpBg: "#052e16",
  badgeUpText: "#4ade80",
  badgeDegradedBg: "#451a03",
  badgeDegradedText: "#fbbf24",
  badgeDownBg: "#450a0a",
  badgeDownText: "#f87171",
  badgeUnknownBg: "#27272a",
  badgeUnknownText: "#a1a1aa",
  headerBadgeBg: "#fafafa",
  headerBadgeText: "#09090b",
  uptimeLightness: 52,
};

let cachedFontConfig: { fontFiles: string[]; primaryFamily: string } | null = null;

function resolveFontConfig(): { fontFiles: string[]; primaryFamily: string } {
  if (cachedFontConfig) return cachedFontConfig;
  const pickFirst = (candidates: string[]) =>
    candidates.find((filePath) => {
      try {
        return fs.existsSync(filePath);
      } catch {
        return false;
      }
    });

  const cjkRegular = pickFirst([
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  ]);
  const cjkBold = pickFirst([
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc",
  ]);
  const latinRegular = pickFirst(["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]);
  const latinBold = pickFirst(["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]);
  const monoFont = pickFirst([
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
  ]);

  const existing = Array.from(
    new Set([cjkRegular, cjkBold, latinRegular, latinBold, monoFont].filter(Boolean) as string[]),
  );

  let primaryFamily = "sans-serif";
  if (cjkRegular?.includes("NotoSansCJK")) {
    primaryFamily = "Noto Sans CJK SC";
  } else if (cjkRegular?.includes("wqy-zenhei")) {
    primaryFamily = "WenQuanYi Zen Hei";
  } else if (cjkRegular?.includes("wqy-microhei")) {
    primaryFamily = "WenQuanYi Micro Hei";
  } else if (cjkRegular?.includes("DejaVuSans")) {
    primaryFamily = "DejaVu Sans";
  }

  cachedFontConfig = { fontFiles: existing, primaryFamily };
  return cachedFontConfig;
}

const FONT_STACK =
  "Noto Sans CJK SC, WenQuanYi Zen Hei, WenQuanYi Micro Hei, PingFang SC, Microsoft YaHei, DejaVu Sans, sans-serif";
const LATIN_STACK =
  "DejaVu Sans, Noto Sans CJK SC, WenQuanYi Zen Hei, sans-serif";
const MONO_STACK =
  "DejaVu Sans Mono, DejaVu Sans, Noto Sans CJK SC, WenQuanYi Zen Hei, monospace";

function escXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Estimates display units (CJK = 1.85, wide uppercase = 1.05, normal ASCII = 0.92)
 * and truncates cleanly with ellipsis so SVG text never overflows card bounds.
 */
function truncateVisual(text: string, maxUnits: number): string {
  const clean = text.trim();
  let units = 0;
  let out = "";
  for (const ch of clean) {
    const code = ch.codePointAt(0) ?? 0;
    const w =
      code > 0x2e7f ? 1.85 : ch >= "A" && ch <= "Z" ? 1.08 : ch === " " || ch === "." || ch === "-" ? 0.55 : 0.92;
    if (units + w > maxUnits) {
      return `${out.trimEnd()}…`;
    }
    units += w;
    out += ch;
  }
  return clean;
}

function formatNumber(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "--";
  return Math.round(val).toLocaleString("en-US");
}

function uptimeColor(uptime: number | null, palette: ThemePalette): string {
  if (uptime === null || Number.isNaN(uptime)) {
    return palette.textMuted;
  }
  const clamped = Math.max(0, Math.min(100, uptime));
  const hue = Math.round(clamped * 1.2);
  return `hsl(${hue}, 72%, ${palette.uptimeLightness}%)`;
}

function beatColor(beat: ChannelMonitorBeat | undefined, palette: ThemePalette): string {
  if (!beat) return palette.beatUnknown;
  const total = beat.request_total ?? 0;
  let rate: number | null = null;
  if (total > 0) {
    const good = (beat.request_up ?? 0) + (beat.request_slow ?? 0);
    rate = (good / total) * 100;
  } else if (beat.status === 1 || beat.status === 2) {
    rate = 100;
  } else if (beat.status === 3) {
    rate = 0;
  }
  if (rate === null || Number.isNaN(rate)) {
    return palette.beatUnknown;
  }
  const idx = Math.max(0, Math.min(10, Math.round(Math.max(0, Math.min(100, rate)) / 10)));
  return SCORE_COLORS[idx] ?? palette.beatUnknown;
}

function beatHeightRatio(beat: ChannelMonitorBeat | undefined): number {
  if (!beat) return 0.18;
  if (beat.status === 1) return 1.0;
  if (beat.status === 2) return 0.65;
  if (beat.status === 3) return 0.35;
  return 0.18;
}

function statusMeta(
  status: ChannelMonitorHealthStatus,
  palette: ThemePalette,
): { label: string; bg: string; fg: string; accent: string | null } {
  switch (status) {
    case "up":
      return {
        label: "正常",
        bg: palette.badgeUpBg,
        fg: palette.badgeUpText,
        accent: null,
      };
    case "degraded":
      return {
        label: "波动",
        bg: palette.badgeDegradedBg,
        fg: palette.badgeDegradedText,
        accent: "#f59e0b",
      };
    case "down":
      return {
        label: "异常",
        bg: palette.badgeDownBg,
        fg: palette.badgeDownText,
        accent: "#ef4444",
      };
    default:
      return {
        label: "无数据",
        bg: palette.badgeUnknownBg,
        fg: palette.badgeUnknownText,
        accent: null,
      };
  }
}

function renderProviderBadgeSvg(
  iconName: string,
  cx: number,
  cy: number,
  theme: ChannelMonitorImageTheme,
): string {
  const provider = iconName.split(".")[0]?.toLowerCase() ?? "";

  let bg = theme === "dark" ? "#27272a" : "#f1f5f9";
  let fg = theme === "dark" ? "#e4e4e7" : "#334155";
  let glyph = "";

  if (provider.includes("openai")) {
    bg = theme === "dark" ? "#052e16" : "#ecfdf5";
    fg = theme === "dark" ? "#34d399" : "#059669";
    // Stylized hexagonal knot / AI blossom
    glyph = `
      <circle cx="${cx}" cy="${cy}" r="6.2" fill="none" stroke="${fg}" stroke-width="1.8" />
      <circle cx="${cx}" cy="${cy - 4.5}" r="3.4" fill="none" stroke="${fg}" stroke-width="1.5" />
      <circle cx="${cx + 3.9}" cy="${cy + 2.3}" r="3.4" fill="none" stroke="${fg}" stroke-width="1.5" />
      <circle cx="${cx - 3.9}" cy="${cy + 2.3}" r="3.4" fill="none" stroke="${fg}" stroke-width="1.5" />
    `;
  } else if (provider.includes("claude") || provider.includes("anthropic")) {
    bg = theme === "dark" ? "#431407" : "#fff7ed";
    fg = theme === "dark" ? "#fb923c" : "#ea580c";
    // Sunburst / starburst mark inspired by Claude
    const rays: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const ang = (i * Math.PI) / 4;
      const x1 = (cx + Math.cos(ang) * 2.5).toFixed(1);
      const y1 = (cy + Math.sin(ang) * 2.5).toFixed(1);
      const x2 = (cx + Math.cos(ang) * 8.2).toFixed(1);
      const y2 = (cy + Math.sin(ang) * 8.2).toFixed(1);
      rays.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${fg}" stroke-width="2" stroke-linecap="round" />`);
    }
    glyph = `${rays.join("")}<circle cx="${cx}" cy="${cy}" r="2.2" fill="${fg}" />`;
  } else if (provider.includes("gemini") || provider.includes("google")) {
    bg = theme === "dark" ? "#172554" : "#eff6ff";
    fg = theme === "dark" ? "#60a5fa" : "#2563eb";
    // Four-point star
    glyph = `<path d="M ${cx} ${cy - 8.5} Q ${cx} ${cy} ${cx + 8.5} ${cy} Q ${cx} ${cy} ${cx} ${cy + 8.5} Q ${cx} ${cy} ${cx - 8.5} ${cy} Q ${cx} ${cy} ${cx} ${cy - 8.5} Z" fill="${fg}" />`;
  } else if (provider.includes("deepseek")) {
    bg = theme === "dark" ? "#1e1b4b" : "#eef2ff";
    fg = theme === "dark" ? "#818cf8" : "#4f46e5";
    glyph = `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="700" fill="${fg}">DS</text>`;
  } else if (provider.includes("xai") || provider.includes("grok")) {
    bg = theme === "dark" ? "#27272a" : "#f1f5f9";
    fg = theme === "dark" ? "#f8fafc" : "#0f172a";
    glyph = `
      <line x1="${cx - 5.5}" y1="${cy - 5.5}" x2="${cx + 5.5}" y2="${cy + 5.5}" stroke="${fg}" stroke-width="2.2" stroke-linecap="round" />
      <line x1="${cx + 5.5}" y1="${cy - 5.5}" x2="${cx - 5.5}" y2="${cy + 5.5}" stroke="${fg}" stroke-width="2.2" stroke-linecap="round" />
    `;
  } else if (provider.includes("zhipu") || provider.includes("glm")) {
    bg = theme === "dark" ? "#164e63" : "#ecfeff";
    fg = theme === "dark" ? "#22d3ee" : "#0891b2";
    glyph = `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="700" fill="${fg}">Z</text>`;
  } else if (provider.includes("qwen") || provider.includes("alibaba")) {
    bg = theme === "dark" ? "#3b0764" : "#faf5ff";
    fg = theme === "dark" ? "#c084fc" : "#9333ea";
    glyph = `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="700" fill="${fg}">Q</text>`;
  } else {
    const letter = (provider[0] ?? "A").toUpperCase();
    glyph = `<text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" font-weight="700" fill="${fg}">${escXml(letter)}</text>`;
  }

  return `<circle cx="${cx}" cy="${cy}" r="18" fill="${bg}" />${glyph}`;
}

function renderMonitorCardSvg(
  monitor: ChannelMonitorItem,
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    slots: number;
    palette: ThemePalette;
    theme: ChannelMonitorImageTheme;
  },
): string {
  const { x, y, width, height, slots, palette, theme } = opts;
  const pad = 18;
  const innerW = width - pad * 2;
  const meta = statusMeta(monitor.status, palette);

  const badgeW = meta.label.length >= 3 ? 52 : 44;
  const badgeH = 22;
  const badgeX = x + width - pad - badgeW;
  const badgeY = y + 18;

  const titleMaxUnits = Math.max(12, Math.floor((innerW - 46 - badgeW - 10) / 8.2));
  const titleText = truncateVisual(monitor.name, titleMaxUnits);

  const providerName = monitor.icon.split(".")[0] || "";
  const subLabelRaw = providerName && monitor.model
    ? `${providerName} · ${monitor.model}`
    : monitor.model || providerName || "默认渠道";
  const subMaxUnits = Math.max(16, Math.floor((innerW - 46) / 6.8));
  const subLabel = truncateVisual(subLabelRaw, subMaxUnits);

  // Metric sub-cards
  const metricGap = 10;
  const metricW = (innerW - metricGap) / 2;
  const metricY = y + 72;
  const metricH = 56;
  const ttftValue = monitor.avg_ttft_ms > 0 ? formatNumber(monitor.avg_ttft_ms) : "--";
  const pingValue = monitor.ping_ms > 0 ? formatNumber(monitor.ping_ms) : "--";

  // Success rate row
  const uptimeY = y + 154;
  const uptimeStr = monitor.uptime === null ? "--" : `${monitor.uptime.toFixed(2)}%`;
  const uptimeFill = uptimeColor(monitor.uptime, palette);

  // Heartbeat bars
  const barLabelY = y + 178;
  const barAreaY = y + 186;
  const barAreaH = 28;
  const beatCount = Math.max(10, Math.min(90, slots));
  const recentBeats = monitor.beats.slice(-beatCount);
  const gapSlots = Math.max(0, beatCount - recentBeats.length);
  const barGap = 2;
  const barW = Math.max(2, (innerW - barGap * (beatCount - 1)) / beatCount);

  const barRects: string[] = [];
  for (let i = 0; i < beatCount; i += 1) {
    const beat = i < gapSlots ? undefined : recentBeats[i - gapSlots];
    const ratio = beatHeightRatio(beat);
    const h = Math.max(4, Math.round(barAreaH * ratio));
    const bx = x + pad + i * (barW + barGap);
    const by = barAreaY + (barAreaH - h);
    const fill = beatColor(beat, palette);
    barRects.push(
      `<rect x="${bx.toFixed(2)}" y="${by.toFixed(2)}" width="${barW.toFixed(2)}" height="${h}" rx="1.5" fill="${fill}" />`,
    );
  }

  const axisY = y + 228;
  const accentStrip = meta.accent
    ? `<rect x="${x + 1}" y="${y + 1}" width="${width - 2}" height="3.5" rx="1.75" fill="${meta.accent}" />`
    : "";

  return `
    <g>
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="14" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1" />
      ${accentStrip}

      ${renderProviderBadgeSvg(monitor.icon, x + pad + 18, y + 36, theme)}

      <text x="${x + pad + 46}" y="${y + 33}" font-family="${FONT_STACK}" font-size="14.5" font-weight="700" fill="${palette.textPrimary}">${escXml(titleText)}</text>
      <text x="${x + pad + 46}" y="${y + 52}" font-family="${MONO_STACK}" font-size="11.5" fill="${palette.textMuted}">${escXml(subLabel)}</text>

      <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="11" fill="${meta.bg}" />
      <text x="${badgeX + badgeW / 2}" y="${badgeY + 15}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${meta.fg}">${escXml(meta.label)}</text>

      <!-- First Token (TTFT) -->
      <rect x="${x + pad}" y="${metricY}" width="${metricW.toFixed(2)}" height="${metricH}" rx="10" fill="${palette.subCardBg}" stroke="${palette.subCardBorder}" stroke-width="1" />
      <text x="${x + pad + 11}" y="${metricY + 19}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">首字延迟 (TTFT)</text>
      <text x="${x + pad + 11}" y="${metricY + 43}" font-family="${LATIN_STACK}" font-size="18.5" font-weight="700" fill="${palette.textPrimary}">${escXml(ttftValue)}${monitor.avg_ttft_ms > 0 ? `<tspan dx="3" font-size="11" font-weight="400" fill="${palette.textMuted}">ms</tspan>` : ""}</text>

      <!-- Endpoint Ping -->
      <rect x="${(x + pad + metricW + metricGap).toFixed(2)}" y="${metricY}" width="${metricW.toFixed(2)}" height="${metricH}" rx="10" fill="${palette.subCardBg}" stroke="${palette.subCardBorder}" stroke-width="1" />
      <text x="${(x + pad + metricW + metricGap + 11).toFixed(2)}" y="${metricY + 19}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">端点延迟 (Ping)</text>
      <text x="${(x + pad + metricW + metricGap + 11).toFixed(2)}" y="${metricY + 43}" font-family="${LATIN_STACK}" font-size="18.5" font-weight="700" fill="${palette.textPrimary}">${escXml(pingValue)}${monitor.ping_ms > 0 ? `<tspan dx="3" font-size="11" font-weight="400" fill="${palette.textMuted}">ms</tspan>` : ""}</text>

      <!-- Success Rate -->
      <text x="${x + pad}" y="${uptimeY}" font-family="${FONT_STACK}" font-size="12" fill="${palette.textMuted}">成功率</text>
      <text x="${x + width - pad}" y="${uptimeY + 2}" text-anchor="end" font-family="${LATIN_STACK}" font-size="21" font-weight="700" fill="${uptimeFill}">${escXml(uptimeStr)}</text>

      <!-- Availability Trend -->
      <text x="${x + pad}" y="${barLabelY}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">可用性趋势</text>
      <text x="${x + width - pad}" y="${barLabelY}" text-anchor="end" font-family="${LATIN_STACK}" font-size="10.5" fill="${palette.textMuted}">${recentBeats.length}/${beatCount}</text>

      ${barRects.join("\n      ")}

      <text x="${x + pad}" y="${axisY}" font-family="${LATIN_STACK}" font-size="9.5" font-weight="600" letter-spacing="1.2" fill="${palette.textMuted}">PAST</text>
      <text x="${x + width - pad}" y="${axisY}" text-anchor="end" font-family="${LATIN_STACK}" font-size="9.5" font-weight="600" letter-spacing="1.2" fill="${palette.textMuted}">NOW</text>
    </g>
  `;
}

export function buildChannelMonitoringSvg(
  snapshot: ChannelMonitoringSnapshot,
  options: RenderChannelMonitorImageOptions = {},
): { svg: string; logicalWidth: number; logicalHeight: number; displayedMonitors: number } {
  const theme: ChannelMonitorImageTheme = options.theme === "dark" ? "dark" : "light";
  const palette = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const columns = Math.max(1, Math.min(4, Math.round(options.columns ?? 3)));
  const onlyAbnormal = Boolean(options.onlyAbnormal);
  const timeZone = options.timeZone ?? "Asia/Shanghai";

  const visibleMonitors = onlyAbnormal
    ? snapshot.monitors.filter((m) => m.status !== "up")
    : snapshot.monitors;

  const padX = 32;
  const padTop = 28;
  const padBottom = 24;
  const cardGap = 16;
  const cardWidth = columns === 4 ? 336 : columns === 2 ? 404 : 368;
  const cardHeight = 242;
  const logicalWidth = padX * 2 + cardWidth * columns + cardGap * (columns - 1);

  const headerH = 74;
  const kpiGap = 14;
  const kpiY = padTop + headerH + 14;
  const kpiH = 76;
  const gridY = kpiY + kpiH + 20;

  const rows = visibleMonitors.length > 0 ? Math.ceil(visibleMonitors.length / columns) : 0;
  const emptyCardH = 140;
  const gridH =
    rows > 0 ? rows * cardHeight + (rows - 1) * cardGap : emptyCardH;

  const footerY = gridY + gridH + 20;
  const footerH = 26;
  const logicalHeight = footerY + footerH + padBottom;

  // Overall status pill
  let overallLabel = "全部渠道运行正常";
  let overallBg = palette.badgeUpBg;
  let overallFg = palette.badgeUpText;
  let overallDot = "#16a34a";

  if (!snapshot.enabled) {
    overallLabel = "站点未开启渠道监控";
    overallBg = palette.badgeUnknownBg;
    overallFg = palette.badgeUnknownText;
    overallDot = "#64748b";
  } else if (snapshot.stats.down > 0) {
    overallLabel = `${snapshot.stats.down} 个渠道异常`;
    overallBg = palette.badgeDownBg;
    overallFg = palette.badgeDownText;
    overallDot = "#ef4444";
  } else if (snapshot.stats.degraded > 0) {
    overallLabel = `${snapshot.stats.degraded} 个渠道波动`;
    overallBg = palette.badgeDegradedBg;
    overallFg = palette.badgeDegradedText;
    overallDot = "#f59e0b";
  } else if (snapshot.stats.total === 0) {
    overallLabel = "暂无监控渠道";
    overallBg = palette.badgeUnknownBg;
    overallFg = palette.badgeUnknownText;
    overallDot = "#64748b";
  }

  const pillW = Math.max(134, overallLabel.length * 13 + 38);
  const pillX = logicalWidth - padX - pillW;
  const pillY = padTop + 4;

  const cleanSourceUrl = snapshot.pageUrl.replace(/^https?:\/\//, "");
  const subtitleText = `${truncateVisual(cleanSourceUrl, 48)} · 每 ${snapshot.sampleWindowSeconds}s 采样 · 近 ${snapshot.beatLimit} 节点${onlyAbnormal ? " · 仅展示异常" : ""}`;
  const updatedText = `更新于 ${formatTimeInTimezone(snapshot.fetchedAt, timeZone)}`;

  // 4 KPI Cards
  const kpiWidth = (logicalWidth - padX * 2 - kpiGap * 3) / 4;
  const kpiBreakdown = [
    `正常 ${snapshot.stats.up}`,
    snapshot.stats.degraded > 0 ? `波动 ${snapshot.stats.degraded}` : null,
    snapshot.stats.down > 0 ? `异常 ${snapshot.stats.down}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const kpis = [
    {
      label: "监控渠道总数",
      value: String(snapshot.stats.total),
      unit: "个",
      sub: kpiBreakdown || "等待采样数据",
      valueColor: palette.textPrimary,
    },
    {
      label: "平均可用率",
      value: snapshot.stats.avgUptime !== null ? `${snapshot.stats.avgUptime.toFixed(2)}%` : "--",
      unit: "",
      sub: `共 ${snapshot.stats.total} 路实时统计`,
      valueColor: uptimeColor(snapshot.stats.avgUptime, palette),
    },
    {
      label: "平均首字延迟 (TTFT)",
      value: formatNumber(snapshot.stats.avgTtftMs),
      unit: snapshot.stats.avgTtftMs !== null ? "ms" : "",
      sub: "流式首字响应均值",
      valueColor: palette.textPrimary,
    },
    {
      label: "平均端点延迟 (Ping)",
      value: formatNumber(snapshot.stats.avgPingMs),
      unit: snapshot.stats.avgPingMs !== null ? "ms" : "",
      sub: "上游节点网络连通耗时",
      valueColor: palette.textPrimary,
    },
  ];

  const kpiSvgs = kpis
    .map((kpi, idx) => {
      const kx = padX + idx * (kpiWidth + kpiGap);
      return `
        <g>
          <rect x="${kx.toFixed(2)}" y="${kpiY}" width="${kpiWidth.toFixed(2)}" height="${kpiH}" rx="12" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1" />
          <text x="${(kx + 16).toFixed(2)}" y="${kpiY + 23}" font-family="${FONT_STACK}" font-size="11.5" fill="${palette.textMuted}">${escXml(kpi.label)}</text>
          <text x="${(kx + 16).toFixed(2)}" y="${kpiY + 51}" font-family="${FONT_STACK}" font-size="22" font-weight="700" fill="${kpi.valueColor}">${escXml(kpi.value)}${kpi.unit ? `<tspan dx="4" font-size="12" font-weight="500" fill="${palette.textMuted}">${escXml(kpi.unit)}</tspan>` : ""}</text>
          <text x="${(kx + 16).toFixed(2)}" y="${kpiY + 67}" font-family="${FONT_STACK}" font-size="10.5" fill="${palette.textMuted}">${escXml(kpi.sub)}</text>
        </g>
      `;
    })
    .join("\n");

  let gridContent = "";
  if (visibleMonitors.length > 0) {
    gridContent = visibleMonitors
      .map((monitor, idx) => {
        const col = idx % columns;
        const row = Math.floor(idx / columns);
        const cx = padX + col * (cardWidth + cardGap);
        const cy = gridY + row * (cardHeight + cardGap);
        return renderMonitorCardSvg(monitor, {
          x: cx,
          y: cy,
          width: cardWidth,
          height: cardHeight,
          slots: snapshot.beatLimit || 60,
          palette,
          theme,
        });
      })
      .join("\n");
  } else {
    const emptyTitle = onlyAbnormal
      ? `所有 ${snapshot.stats.total} 个监控渠道均运行正常`
      : snapshot.enabled
        ? "暂无已配置的渠道监控项"
        : "目标 New API 站点尚未开启渠道监控功能";
    const emptySub = onlyAbnormal
      ? "当前已开启「仅展示异常渠道」筛选模式，未检测到异常或波动节点"
      : "请在目标 New API 管理后台确认「渠道监控」配置项并等待流式采样";
    const iconColor = onlyAbnormal ? "#16a34a" : palette.textMuted;

    gridContent = `
      <g>
        <rect x="${padX}" y="${gridY}" width="${logicalWidth - padX * 2}" height="${emptyCardH}" rx="14" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1" />
        <circle cx="${logicalWidth / 2}" cy="${gridY + 46}" r="18" fill="${onlyAbnormal ? palette.badgeUpBg : palette.subCardBg}" />
        <path d="M ${logicalWidth / 2 - 7} ${gridY + 46} L ${logicalWidth / 2 - 2} ${gridY + 51} L ${logicalWidth / 2 + 8} ${gridY + 40}" fill="none" stroke="${iconColor}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        <text x="${logicalWidth / 2}" y="${gridY + 86}" text-anchor="middle" font-family="${FONT_STACK}" font-size="16" font-weight="700" fill="${palette.textPrimary}">${escXml(emptyTitle)}</text>
        <text x="${logicalWidth / 2}" y="${gridY + 109}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" fill="${palette.textMuted}">${escXml(emptySub)}</text>
      </g>
    `;
  }

  const headerTitle = `${truncateVisual(snapshot.siteName, 26)} · 渠道监控`;
  const footerRight = snapshot.newApiVersion
    ? `New API ${snapshot.newApiVersion} · Generated by NewAPIBot`
    : "Generated by NewAPIBot";

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${logicalWidth}" height="${logicalHeight}" viewBox="0 0 ${logicalWidth} ${logicalHeight}">
  <defs>
    <linearGradient id="brandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme === "dark" ? "#10b981" : "#0f172a"}" />
      <stop offset="100%" stop-color="${theme === "dark" ? "#059669" : "#334155"}" />
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect width="${logicalWidth}" height="${logicalHeight}" fill="${palette.canvasBg}" />

  <!-- Header -->
  <g>
    <rect x="${padX}" y="${padTop + 4}" width="44" height="44" rx="12" fill="url(#brandGrad)" />
    <polyline points="${padX + 10},${padTop + 26} ${padX + 17},${padTop + 26} ${padX + 20},${padTop + 17} ${padX + 24},${padTop + 34} ${padX + 28},${padTop + 23} ${padX + 34},${padTop + 26}" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />

    <text x="${padX + 58}" y="${padTop + 25}" font-family="${FONT_STACK}" font-size="22" font-weight="700" fill="${palette.textPrimary}">${escXml(headerTitle)}</text>
    <text x="${padX + 58}" y="${padTop + 47}" font-family="${FONT_STACK}" font-size="12.5" fill="${palette.textMuted}">${escXml(subtitleText)}</text>

    <!-- Status Pill -->
    <rect x="${pillX}" y="${pillY}" width="${pillW}" height="30" rx="15" fill="${overallBg}" />
    <circle cx="${pillX + 16}" cy="${pillY + 15}" r="4.5" fill="${overallDot}" />
    <text x="${pillX + 28}" y="${pillY + 19.5}" font-family="${FONT_STACK}" font-size="12.5" font-weight="600" fill="${overallFg}">${escXml(overallLabel)}</text>

    <text x="${logicalWidth - padX}" y="${padTop + 52}" text-anchor="end" font-family="${FONT_STACK}" font-size="11.5" fill="${palette.textMuted}">${escXml(updatedText)}</text>
  </g>

  <!-- KPI Row -->
  ${kpiSvgs}

  <!-- Monitor Cards Grid -->
  ${gridContent}

  <!-- Footer -->
  <g>
    <line x1="${padX}" y1="${footerY - 6}" x2="${logicalWidth - padX}" y2="${footerY - 6}" stroke="${palette.divider}" stroke-width="1" />
    <circle cx="${padX + 6}" cy="${footerY + 11}" r="4" fill="#16a34a" />
    <text x="${padX + 15}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">正常</text>

    <circle cx="${padX + 58}" cy="${footerY + 11}" r="4" fill="#f59e0b" />
    <text x="${padX + 67}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">较慢 / 波动</text>

    <circle cx="${padX + 144}" cy="${footerY + 11}" r="4" fill="#ef4343" />
    <text x="${padX + 153}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">异常 / 失败</text>

    <circle cx="${padX + 230}" cy="${footerY + 11}" r="4" fill="${palette.beatUnknown}" />
    <text x="${padX + 239}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">无采样数据</text>

    <text x="${logicalWidth - padX}" y="${footerY + 15}" text-anchor="end" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">${escXml(footerRight)}</text>
  </g>
</svg>`;

  return {
    svg,
    logicalWidth,
    logicalHeight,
    displayedMonitors: visibleMonitors.length,
  };
}

export function renderChannelMonitoringImage(
  snapshot: ChannelMonitoringSnapshot,
  options: RenderChannelMonitorImageOptions = {},
): RenderedMonitorImage {
  const scale = Math.max(1, Math.min(2, options.scale ?? 1.5));
  const { svg, displayedMonitors } = buildChannelMonitoringSvg(snapshot, options);
  const { fontFiles, primaryFamily } = resolveFontConfig();

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "zoom",
      value: scale,
    },
    font: {
      fontFiles,
      loadSystemFonts: fontFiles.length === 0,
      defaultFontFamily: primaryFamily,
    },
  });

  const rendered = resvg.render();
  const pngBuffer = Buffer.from(rendered.asPng());

  return {
    pngBuffer,
    svg,
    width: rendered.width,
    height: rendered.height,
    displayedMonitors,
  };
}
