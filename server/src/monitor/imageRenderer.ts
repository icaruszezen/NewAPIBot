import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import type { ChannelMonitorImageTheme } from "../db/repositories.js";
import {
  alignMonitorBeats,
  formatSampleIntervalLabel,
  formatTimeInTimezone,
  formatWindowSpanLabel,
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

interface ThemePalette {
  canvasBg: string;
  cardBg: string;
  cardBorder: string;
  subCardBg: string;
  subCardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  divider: string;
  beatEmptySlot: string;
  badgeUpBg: string;
  badgeUpText: string;
  badgeDegradedBg: string;
  badgeDegradedText: string;
  badgeDownBg: string;
  badgeDownText: string;
  badgeUnknownBg: string;
  badgeUnknownText: string;
  uptimeLightness: number;
}

const LIGHT_PALETTE: ThemePalette = {
  canvasBg: "#f5f8fc",
  cardBg: "#ffffff",
  cardBorder: "#e2e8f0",
  subCardBg: "#f8fafc",
  subCardBorder: "#e8eef5",
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#64748b",
  divider: "#e2e8f0",
  beatEmptySlot: "#e2e8f0",
  badgeUpBg: "#dcfce7",
  badgeUpText: "#15803d",
  badgeDegradedBg: "#fef3c7",
  badgeDegradedText: "#b45309",
  badgeDownBg: "#fee2e2",
  badgeDownText: "#b91c1c",
  badgeUnknownBg: "#f1f5f9",
  badgeUnknownText: "#475569",
  uptimeLightness: 37,
};

const DARK_PALETTE: ThemePalette = {
  canvasBg: "#09090b",
  cardBg: "#141418",
  cardBorder: "#27272a",
  subCardBg: "#1c1c22",
  subCardBorder: "#2e2e36",
  textPrimary: "#f8fafc",
  textSecondary: "#cbd5e1",
  textMuted: "#94a3b8",
  divider: "#27272a",
  beatEmptySlot: "#27272a",
  badgeUpBg: "#052e16",
  badgeUpText: "#4ade80",
  badgeDegradedBg: "#451a03",
  badgeDegradedText: "#fbbf24",
  badgeDownBg: "#450a0a",
  badgeDownText: "#f87171",
  badgeUnknownBg: "#27272a",
  badgeUnknownText: "#a1a1aa",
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
const LATIN_STACK = "DejaVu Sans, Noto Sans CJK SC, WenQuanYi Zen Hei, sans-serif";

function escXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Estimates display units (CJK = 1.85, wide uppercase = 1.08, normal ASCII = 0.92)
 * and truncates cleanly with ellipsis so SVG text never overflows card bounds.
 */
function truncateVisual(text: string, maxUnits: number): string {
  const clean = text.trim();
  let units = 0;
  let out = "";
  for (const ch of clean) {
    const code = ch.codePointAt(0) ?? 0;
    const w =
      code > 0x2e7f
        ? 1.85
        : ch >= "A" && ch <= "Z"
          ? 1.08
          : ch === " " || ch === "." || ch === "-" || ch === "(" || ch === ")"
            ? 0.58
            : 0.92;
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

function formatCacheRateValue(val: number | null): { text: string; hasUnit: boolean } {
  if (val === null || !Number.isFinite(val)) {
    return { text: "--", hasUnit: false };
  }
  return { text: val.toFixed(1), hasUnit: true };
}

function uptimeColor(uptime: number | null, palette: ThemePalette): string {
  if (uptime === null || Number.isNaN(uptime)) {
    return palette.textMuted;
  }
  const clamped = Math.max(0, Math.min(100, uptime));
  if (clamped >= 99.5) {
    return palette.badgeUpText;
  }
  if (clamped >= 95) {
    // 95..99.5 maps smoothly from yellow-green (82deg) to emerald (142deg)
    const hue = Math.round(82 + ((clamped - 95) / 4.5) * 60);
    return `hsl(${hue}, 74%, ${palette.uptimeLightness}%)`;
  }
  const hue = Math.round((clamped / 95) * 78);
  return `hsl(${hue}, 76%, ${palette.uptimeLightness}%)`;
}

/**
 * Maps a channel monitoring beat to a smooth color from emerald (100%) through
 * lime/yellow-green (degraded) and amber/orange down to red (0% / abnormal).
 * Empty slots return an equal-height subtle neutral bar (`palette.beatEmptySlot`).
 */
export function resolveBeatColor(beat: ChannelMonitorBeat | null, palette: ThemePalette): string {
  if (!beat) return palette.beatEmptySlot;

  let rate: number | null =
    beat.success_rate !== null && Number.isFinite(beat.success_rate) ? beat.success_rate : null;
  if (rate === null) {
    if (beat.status === 1) rate = 100;
    else if (beat.status === 2) rate = 80;
    else if (beat.status === 3) rate = 0;
  }

  if (rate === null || Number.isNaN(rate)) {
    return palette.beatEmptySlot;
  }

  const clamped = Math.max(0, Math.min(100, rate));
  if (beat.status === 3 || clamped <= 0) return "#ef4343";
  if (clamped >= 99.5 && beat.status !== 2) return "#16a34a";
  if (clamped >= 95) return "#84cc16";
  if (clamped >= 88) return "#a3e635";
  if (clamped >= 75) return "#eab308";
  if (clamped >= 55) return "#f59e0b";
  if (clamped >= 25) return "#f97316";
  return "#f87171";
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
  vendor: string,
  bx: number,
  by: number,
  theme: ChannelMonitorImageTheme,
): string {
  const size = 36;
  const cx = bx + size / 2;
  const cy = by + size / 2;
  const provider = (iconName.split(".")[0] || vendor).toLowerCase();

  let bg = theme === "dark" ? "#27272a" : "#f1f5f9";
  let border = theme === "dark" ? "#3f3f46" : "#e2e8f0";
  let fg = theme === "dark" ? "#e4e4e7" : "#334155";
  let glyph = "";

  if (provider.includes("openai")) {
    bg = theme === "dark" ? "#18181b" : "#f8fafc";
    border = theme === "dark" ? "#3f3f46" : "#e2e8f0";
    fg = theme === "dark" ? "#f4f4f5" : "#0f172a";
    glyph = `
      <circle cx="${cx}" cy="${cy}" r="6.0" fill="none" stroke="${fg}" stroke-width="1.7" />
      <circle cx="${cx}" cy="${cy - 4.4}" r="3.2" fill="none" stroke="${fg}" stroke-width="1.45" />
      <circle cx="${cx + 3.8}" cy="${cy + 2.2}" r="3.2" fill="none" stroke="${fg}" stroke-width="1.45" />
      <circle cx="${cx - 3.8}" cy="${cy + 2.2}" r="3.2" fill="none" stroke="${fg}" stroke-width="1.45" />
    `;
  } else if (provider.includes("claude") || provider.includes("anthropic")) {
    bg = theme === "dark" ? "#3b1708" : "#fff7ed";
    border = theme === "dark" ? "#7c2d12" : "#fed7aa";
    fg = theme === "dark" ? "#fb923c" : "#ea580c";
    const rays: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const ang = (i * Math.PI) / 4;
      const x1 = (cx + Math.cos(ang) * 2.4).toFixed(1);
      const y1 = (cy + Math.sin(ang) * 2.4).toFixed(1);
      const x2 = (cx + Math.cos(ang) * 8.0).toFixed(1);
      const y2 = (cy + Math.sin(ang) * 8.0).toFixed(1);
      rays.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${fg}" stroke-width="1.9" stroke-linecap="round" />`,
      );
    }
    glyph = `${rays.join("")}<circle cx="${cx}" cy="${cy}" r="2.1" fill="${fg}" />`;
  } else if (provider.includes("gemini") || provider.includes("google")) {
    bg = theme === "dark" ? "#172554" : "#eff6ff";
    border = theme === "dark" ? "#1e40af" : "#bfdbfe";
    fg = theme === "dark" ? "#60a5fa" : "#2563eb";
    glyph = `<path d="M ${cx} ${cy - 8.5} Q ${cx} ${cy} ${cx + 8.5} ${cy} Q ${cx} ${cy} ${cx} ${cy + 8.5} Q ${cx} ${cy} ${cx - 8.5} ${cy} Q ${cx} ${cy} ${cx} ${cy - 8.5} Z" fill="${fg}" />`;
  } else if (provider.includes("deepseek")) {
    bg = theme === "dark" ? "#1e1b4b" : "#eef2ff";
    border = theme === "dark" ? "#3730a3" : "#c7d2fe";
    fg = theme === "dark" ? "#818cf8" : "#4f46e5";
    glyph = `<text x="${cx}" y="${cy + 4.3}" text-anchor="middle" font-family="${LATIN_STACK}" font-size="11.5" font-weight="700" fill="${fg}">DS</text>`;
  } else if (provider === "xai" || provider.includes("grok")) {
    bg = theme === "dark" ? "#18181b" : "#f1f5f9";
    border = theme === "dark" ? "#3f3f46" : "#cbd5e1";
    fg = theme === "dark" ? "#f8fafc" : "#0f172a";
    glyph = `
      <line x1="${cx - 5.5}" y1="${cy - 5.5}" x2="${cx + 5.5}" y2="${cy + 5.5}" stroke="${fg}" stroke-width="2.2" stroke-linecap="round" />
      <line x1="${cx + 5.5}" y1="${cy - 5.5}" x2="${cx - 5.5}" y2="${cy + 5.5}" stroke="${fg}" stroke-width="2.2" stroke-linecap="round" />
    `;
  } else if (provider.includes("zhipu") || provider.includes("glm")) {
    bg = theme === "dark" ? "#164e63" : "#ecfeff";
    border = theme === "dark" ? "#155e75" : "#a5f3fc";
    fg = theme === "dark" ? "#22d3ee" : "#0891b2";
    glyph = `<text x="${cx}" y="${cy + 4.4}" text-anchor="middle" font-family="${LATIN_STACK}" font-size="12" font-weight="700" fill="${fg}">Z</text>`;
  } else if (provider.includes("minimax")) {
    bg = theme === "dark" ? "#4c0519" : "#fff1f2";
    border = theme === "dark" ? "#9f1239" : "#fecdd3";
    fg = theme === "dark" ? "#fb7185" : "#e11d48";
    // Stylized dual-peak MiniMax wave mark
    glyph = `
      <path d="M ${cx - 7.2} ${cy + 4.6} L ${cx - 7.2} ${cy - 3.6} Q ${cx - 7.2} ${cy - 6.2} ${cx - 4.4} ${cy - 4.0} L ${cx} ${cy + 0.5} L ${cx + 4.4} ${cy - 4.0} Q ${cx + 7.2} ${cy - 6.2} ${cx + 7.2} ${cy - 3.6} L ${cx + 7.2} ${cy + 4.6}" fill="none" stroke="${fg}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else if (provider.includes("qwen") || provider.includes("alibaba")) {
    bg = theme === "dark" ? "#3b0764" : "#faf5ff";
    border = theme === "dark" ? "#6b21a8" : "#e9d5ff";
    fg = theme === "dark" ? "#c084fc" : "#9333ea";
    glyph = `<text x="${cx}" y="${cy + 4.4}" text-anchor="middle" font-family="${LATIN_STACK}" font-size="12" font-weight="700" fill="${fg}">Q</text>`;
  } else {
    const letter = (vendor[0] ?? provider[0] ?? "A").toUpperCase();
    glyph = `<text x="${cx}" y="${cy + 4.4}" text-anchor="middle" font-family="${FONT_STACK}" font-size="12" font-weight="700" fill="${fg}">${escXml(letter)}</text>`;
  }

  return `<rect x="${bx}" y="${by}" width="${size}" height="${size}" rx="10" fill="${bg}" stroke="${border}" stroke-width="1" />${glyph}`;
}

function renderMiniClockIcon(x: number, y: number, color: string): string {
  return `
    <circle cx="${(x + 4.5).toFixed(1)}" cy="${(y + 4.5).toFixed(1)}" r="4.1" fill="none" stroke="${color}" stroke-width="1.15" />
    <polyline points="${(x + 4.5).toFixed(1)},${(y + 2.3).toFixed(1)} ${(x + 4.5).toFixed(1)},${(y + 4.7).toFixed(1)} ${(x + 6.3).toFixed(1)},${(y + 5.7).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" />
  `;
}

function renderMiniDatabaseIcon(x: number, y: number, color: string): string {
  return `
    <ellipse cx="${(x + 4.5).toFixed(1)}" cy="${(y + 2.0).toFixed(1)}" rx="3.9" ry="1.5" fill="none" stroke="${color}" stroke-width="1.1" />
    <path d="M ${(x + 0.6).toFixed(1)} ${(y + 2.0).toFixed(1)} L ${(x + 0.6).toFixed(1)} ${(y + 7.2).toFixed(1)} A 3.9 1.5 0 0 0 ${(x + 8.4).toFixed(1)} ${(y + 7.2).toFixed(1)} L ${(x + 8.4).toFixed(1)} ${(y + 2.0).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.1" />
    <path d="M ${(x + 0.6).toFixed(1)} ${(y + 4.6).toFixed(1)} A 3.9 1.5 0 0 0 ${(x + 8.4).toFixed(1)} ${(y + 4.6).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.0" />
  `;
}

function renderMonitorCardSvg(
  monitor: ChannelMonitorItem,
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    columns: number;
    showCacheRate: boolean;
    windowStartTs: number | null;
    sampleWindowSeconds: number;
    beatLimit: number;
    windowSpanLabel: string;
    palette: ThemePalette;
    theme: ChannelMonitorImageTheme;
  },
): string {
  const {
    x,
    y,
    width,
    height,
    columns,
    showCacheRate,
    windowStartTs,
    sampleWindowSeconds,
    beatLimit,
    windowSpanLabel,
    palette,
    theme,
  } = opts;

  const pad = 18;
  const innerW = width - pad * 2;
  const meta = statusMeta(monitor.status, palette);

  const badgeW = meta.label.length >= 3 ? 52 : 44;
  const badgeH = 22;
  const badgeX = x + width - pad - badgeW;
  const badgeY = y + 17;

  const titleMaxUnits = Math.max(11, Math.floor((innerW - 48 - badgeW - 12) / 8.8));
  const titleText = truncateVisual(monitor.name, titleMaxUnits);
  const vendorText = truncateVisual(monitor.vendor || "其他", 22);

  // Middle single-row metrics: Left = Success Rate, Right = First Token (+ Cache Rate if enabled)
  const metricRowY = y + 66;
  const metricBoxH = 54;
  const compact = columns >= 4;
  const leftW = showCacheRate
    ? Math.min(compact ? 106 : 122, Math.round(innerW * 0.34))
    : Math.round(innerW * 0.44);
  const rightGap = 10;
  const rightX = x + pad + leftW + rightGap;
  const rightW = innerW - leftW - rightGap;

  const uptimeStr = monitor.uptime === null ? "--" : `${monitor.uptime.toFixed(2)}%`;
  const uptimeFill = uptimeColor(monitor.uptime, palette);
  const uptimeFontSize = compact ? 19.5 : 22;

  const ttftValue = monitor.avg_ttft_ms > 0 ? formatNumber(monitor.avg_ttft_ms) : "--";
  const cacheFmt = formatCacheRateValue(monitor.cache_rate);
  const boxValFontSize = compact ? 14.5 : 16;

  let rightMetricBoxes = "";
  if (showCacheRate) {
    const subGap = 8;
    const subW = (rightW - subGap) / 2;
    const box1X = rightX;
    const box2X = rightX + subW + subGap;
    const innerPad = compact ? 8 : 10;

    rightMetricBoxes = `
      <!-- First Token (TTFT) -->
      <rect x="${box1X.toFixed(2)}" y="${metricRowY}" width="${subW.toFixed(2)}" height="${metricBoxH}" rx="9" fill="${palette.subCardBg}" stroke="${palette.subCardBorder}" stroke-width="1" />
      ${renderMiniClockIcon(box1X + innerPad, metricRowY + 9.5, palette.textMuted)}
      <text x="${(box1X + innerPad + 13).toFixed(2)}" y="${metricRowY + 18}" font-family="${FONT_STACK}" font-size="10.5" fill="${palette.textMuted}">首字延迟</text>
      <text x="${(box1X + innerPad).toFixed(2)}" y="${metricRowY + 42}" font-family="${LATIN_STACK}" font-size="${boxValFontSize}" font-weight="700" fill="${palette.textPrimary}">${escXml(ttftValue)}${monitor.avg_ttft_ms > 0 ? `<tspan dx="2.5" font-size="10.5" font-weight="400" fill="${palette.textMuted}">ms</tspan>` : ""}</text>

      <!-- Cache Rate -->
      <rect x="${box2X.toFixed(2)}" y="${metricRowY}" width="${subW.toFixed(2)}" height="${metricBoxH}" rx="9" fill="${palette.subCardBg}" stroke="${palette.subCardBorder}" stroke-width="1" />
      ${renderMiniDatabaseIcon(box2X + innerPad, metricRowY + 9.5, palette.textMuted)}
      <text x="${(box2X + innerPad + 13).toFixed(2)}" y="${metricRowY + 18}" font-family="${FONT_STACK}" font-size="10.5" fill="${palette.textMuted}">缓存率</text>
      <text x="${(box2X + innerPad).toFixed(2)}" y="${metricRowY + 42}" font-family="${LATIN_STACK}" font-size="${boxValFontSize}" font-weight="700" fill="${palette.textPrimary}">${escXml(cacheFmt.text)}${cacheFmt.hasUnit ? `<tspan dx="2" font-size="10.5" font-weight="400" fill="${palette.textMuted}">%</tspan>` : ""}</text>
    `;
  } else {
    rightMetricBoxes = `
      <!-- First Token (Full Width when cache rate disabled) -->
      <rect x="${rightX.toFixed(2)}" y="${metricRowY}" width="${rightW.toFixed(2)}" height="${metricBoxH}" rx="9" fill="${palette.subCardBg}" stroke="${palette.subCardBorder}" stroke-width="1" />
      ${renderMiniClockIcon(rightX + 12, metricRowY + 9.5, palette.textMuted)}
      <text x="${(rightX + 25).toFixed(2)}" y="${metricRowY + 18}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">首字延迟</text>
      <text x="${(rightX + 12).toFixed(2)}" y="${metricRowY + 42}" font-family="${LATIN_STACK}" font-size="17" font-weight="700" fill="${palette.textPrimary}">${escXml(ttftValue)}${monitor.avg_ttft_ms > 0 ? `<tspan dx="3" font-size="11" font-weight="400" fill="${palette.textMuted}">ms</tspan>` : ""}</text>
    `;
  }

  // Uniform-height 48-slot timestamp-aligned availability trend
  const slots = alignMonitorBeats(monitor.beats, {
    windowStartTs,
    sampleWindowSeconds,
    beatLimit,
  });
  const validSlots = slots.filter((s) => s.beat !== null).length;

  const barLabelY = y + 141;
  const barAreaY = y + 149;
  const barAreaH = 24;
  const barGap = slots.length > 60 ? 1.5 : 2;
  const barW = Math.max(2, (innerW - barGap * (slots.length - 1)) / slots.length);

  const barRects = slots.map((slot, i) => {
    const bx = x + pad + i * (barW + barGap);
    const fill = resolveBeatColor(slot.beat, palette);
    return `<rect x="${bx.toFixed(2)}" y="${barAreaY}" width="${barW.toFixed(2)}" height="${barAreaH}" rx="1.6" fill="${fill}" />`;
  });

  const axisY = y + 189;
  const accentStrip = meta.accent
    ? `<rect x="${x + 1}" y="${y + 1}" width="${width - 2}" height="3.5" rx="1.75" fill="${meta.accent}" />`
    : "";

  return `
    <g>
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="14" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1" />
      ${accentStrip}

      ${renderProviderBadgeSvg(monitor.icon, monitor.vendor, x + pad, y + 16, theme)}

      <text x="${x + pad + 46}" y="${y + 32}" font-family="${FONT_STACK}" font-size="14.5" font-weight="700" fill="${palette.textPrimary}">${escXml(titleText)}</text>
      <text x="${x + pad + 46}" y="${y + 49}" font-family="${FONT_STACK}" font-size="11.5" fill="${palette.textMuted}">${escXml(vendorText)}</text>

      <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="11" fill="${meta.bg}" />
      <text x="${badgeX + badgeW / 2}" y="${badgeY + 15}" text-anchor="middle" font-family="${FONT_STACK}" font-size="11" font-weight="600" fill="${meta.fg}">${escXml(meta.label)}</text>

      <!-- Success Rate (Left) -->
      <text x="${x + pad}" y="${metricRowY + 17}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">成功率</text>
      <text x="${x + pad}" y="${metricRowY + 45}" font-family="${LATIN_STACK}" font-size="${uptimeFontSize}" font-weight="700" fill="${uptimeFill}">${escXml(uptimeStr)}</text>

      ${rightMetricBoxes}

      <!-- Availability Trend -->
      <text x="${x + pad}" y="${barLabelY}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">可用性趋势</text>
      <text x="${x + width - pad}" y="${barLabelY}" text-anchor="end" font-family="${FONT_STACK}" font-size="10.5" fill="${palette.textMuted}">${validSlots}/${slots.length} 有效</text>

      ${barRects.join("\n      ")}

      <text x="${x + pad}" y="${axisY}" font-family="${FONT_STACK}" font-size="10" fill="${palette.textMuted}">${escXml(`${windowSpanLabel}前`)}</text>
      <text x="${x + width - pad}" y="${axisY}" text-anchor="end" font-family="${FONT_STACK}" font-size="10" fill="${palette.textMuted}">现在</text>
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

  // Keep upstream API order so vendor grouping matches the live monitoring page
  const visibleMonitors = onlyAbnormal
    ? snapshot.monitors.filter((m) => m.status !== "up")
    : snapshot.monitors;

  const padX = 32;
  const padTop = 28;
  const padBottom = 24;
  const cardGap = 16;
  const cardWidth = columns === 4 ? 352 : columns === 3 ? 392 : columns === 2 ? 424 : 520;
  const cardHeight = 204;
  const logicalWidth = padX * 2 + cardWidth * columns + cardGap * (columns - 1);

  const headerH = 74;
  const kpiGap = 14;
  const kpiY = padTop + headerH + 14;
  const kpiH = 78;
  const gridY = kpiY + kpiH + 20;

  const rows = visibleMonitors.length > 0 ? Math.ceil(visibleMonitors.length / columns) : 0;
  const emptyCardH = 140;
  const gridH = rows > 0 ? rows * cardHeight + (rows - 1) * cardGap : emptyCardH;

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

  let labelUnits = 0;
  for (const ch of overallLabel) {
    const code = ch.codePointAt(0) ?? 0;
    labelUnits += code > 0x2e7f ? 1.0 : ch === " " ? 0.35 : 0.6;
  }
  const pillW = Math.max(112, Math.round(labelUnits * 12.8 + 44));
  const pillX = logicalWidth - padX - pillW;
  const pillY = padTop + 4;

  const intervalLabel = formatSampleIntervalLabel(snapshot.sampleWindowSeconds);
  const windowSpanLabel = formatWindowSpanLabel(snapshot.sampleWindowSeconds, snapshot.beatLimit);
  const cleanSourceUrl = snapshot.pageUrl.replace(/^https?:\/\//, "");
  const subtitleText = `${truncateVisual(cleanSourceUrl, 44)} · ${intervalLabel}采样 · 近 ${windowSpanLabel}（${snapshot.beatLimit} 节点）${onlyAbnormal ? " · 仅展示异常" : ""}`;
  const updatedText = `更新于 ${formatTimeInTimezone(snapshot.fetchedAt, timeZone)}`;

  // 4 Chinese KPI Cards
  const kpiWidth = (logicalWidth - padX * 2 - kpiGap * 3) / 4;
  const kpiBreakdown =
    snapshot.stats.total > 0 && snapshot.stats.up === snapshot.stats.total
      ? "全部在线 · 运行平稳"
      : [
          `正常 ${snapshot.stats.up}`,
          snapshot.stats.degraded > 0 ? `波动 ${snapshot.stats.degraded}` : null,
          snapshot.stats.down > 0 ? `异常 ${snapshot.stats.down}` : null,
          snapshot.stats.unknown > 0 ? `无数据 ${snapshot.stats.unknown}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "等待采样数据";

  const fourthKpi = snapshot.showCacheRate
    ? {
        label: "平均缓存率",
        value:
          snapshot.stats.avgCacheRate !== null
            ? `${snapshot.stats.avgCacheRate.toFixed(1)}%`
            : "--",
        unit: "",
        sub:
          snapshot.stats.cacheRateSampleCount > 0
            ? `统计 ${snapshot.stats.cacheRateSampleCount} 路有效缓存均值`
            : "暂无大于 0% 的缓存数据",
        valueColor: palette.textPrimary,
      }
    : {
        label: "异常情况",
        value: String(snapshot.stats.anomalies),
        unit: "个问题",
        sub:
          snapshot.stats.anomalies === 0
            ? "一切正常"
            : [
                snapshot.stats.down > 0 ? `异常 ${snapshot.stats.down}` : null,
                snapshot.stats.degraded > 0 ? `波动 ${snapshot.stats.degraded}` : null,
              ]
                .filter(Boolean)
                .join(" · "),
        valueColor:
          snapshot.stats.down > 0
            ? palette.badgeDownText
            : snapshot.stats.degraded > 0
              ? palette.badgeDegradedText
              : palette.badgeUpText,
      };

  const kpis = [
    {
      label: "在线渠道",
      value: String(snapshot.stats.up),
      unit: `/ ${snapshot.stats.total}`,
      sub: kpiBreakdown,
      valueColor: palette.textPrimary,
    },
    {
      label: "平均可用率",
      value: snapshot.stats.avgUptime !== null ? `${snapshot.stats.avgUptime.toFixed(2)}%` : "--",
      unit: "",
      sub: `近 ${windowSpanLabel}实时统计`,
      valueColor: uptimeColor(snapshot.stats.avgUptime, palette),
    },
    {
      label: "平均首字延迟",
      value: formatNumber(snapshot.stats.avgTtftMs),
      unit: snapshot.stats.avgTtftMs !== null ? "ms" : "",
      sub: "流式首字响应均值",
      valueColor: palette.textPrimary,
    },
    fourthKpi,
  ];

  const kpiSvgs = kpis
    .map((kpi, idx) => {
      const kx = padX + idx * (kpiWidth + kpiGap);
      return `
        <g>
          <rect x="${kx.toFixed(2)}" y="${kpiY}" width="${kpiWidth.toFixed(2)}" height="${kpiH}" rx="12" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1" />
          <text x="${(kx + 16).toFixed(2)}" y="${kpiY + 23}" font-family="${FONT_STACK}" font-size="11.5" fill="${palette.textMuted}">${escXml(kpi.label)}</text>
          <text x="${(kx + 16).toFixed(2)}" y="${kpiY + 52}" font-family="${LATIN_STACK}" font-size="22" font-weight="700" fill="${kpi.valueColor}">${escXml(kpi.value)}${kpi.unit ? `<tspan dx="4" font-family="${FONT_STACK}" font-size="12.5" font-weight="500" fill="${palette.textMuted}">${escXml(kpi.unit)}</tspan>` : ""}</text>
          <text x="${(kx + 16).toFixed(2)}" y="${kpiY + 69}" font-family="${FONT_STACK}" font-size="10.5" fill="${palette.textMuted}">${escXml(kpi.sub)}</text>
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
          columns,
          showCacheRate: snapshot.showCacheRate,
          windowStartTs: snapshot.windowStartTs,
          sampleWindowSeconds: snapshot.sampleWindowSeconds,
          beatLimit: snapshot.beatLimit,
          windowSpanLabel,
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
      <stop offset="0%" stop-color="${theme === "dark" ? "#10b981" : "#0f766e"}" />
      <stop offset="100%" stop-color="${theme === "dark" ? "#059669" : "#10b981"}" />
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

    <circle cx="${padX + 58}" cy="${footerY + 11}" r="4" fill="#84cc16" />
    <text x="${padX + 67}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">波动 / 降级</text>

    <circle cx="${padX + 146}" cy="${footerY + 11}" r="4" fill="#ef4343" />
    <text x="${padX + 155}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">异常 / 失败</text>

    <circle cx="${padX + 234}" cy="${footerY + 11}" r="4" fill="${palette.beatEmptySlot}" />
    <text x="${padX + 243}" y="${footerY + 15}" font-family="${FONT_STACK}" font-size="11" fill="${palette.textMuted}">无采样数据</text>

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

