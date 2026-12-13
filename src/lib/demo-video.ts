import { DEMO_DURATION_SECONDS } from "./types";

export const DEMO_SOURCE_WIDTH = 1280;
export const DEMO_SOURCE_HEIGHT = 720;

interface TerminalLine {
  appearAt: number;
  text: string;
  tone: "prompt" | "info" | "ok" | "dim" | "accent";
  typed?: boolean;
  typeDuration?: number;
}

const SCRIPT_LINES: readonly TerminalLine[] = [
  {
    appearAt: 0.2,
    text: "$ pnpm test --run",
    tone: "prompt",
    typed: true,
    typeDuration: 0.75,
  },
  { appearAt: 1.1, text: " RUN  v5.1.2  ~/workspace/kadraj", tone: "dim" },
  { appearAt: 1.5, text: "  ✓ src/lib/camera.test.ts (11 tests) 14ms", tone: "ok" },
  { appearAt: 1.85, text: "  ✓ src/lib/aspect.test.ts (10 tests) 9ms", tone: "ok" },
  { appearAt: 2.2, text: "  ✓ src/lib/storage.test.ts (4 tests) 6ms", tone: "ok" },
  { appearAt: 2.65, text: "  Test Files  3 passed (3)  ·  Tests  25 passed", tone: "accent" },
  { appearAt: 3.4, text: "", tone: "dim" },
  {
    appearAt: 3.6,
    text: "$ pnpm build --static",
    tone: "prompt",
    typed: true,
    typeDuration: 0.85,
  },
  { appearAt: 4.65, text: "  ▲ Next.js 15 (static export)", tone: "info" },
  { appearAt: 5.05, text: "  ✓ Compiled Canvas 2D compositor & spring engine", tone: "ok" },
  { appearAt: 5.55, text: "  ✓ Bundled WebCodecs H.264 + mp4-muxer pipeline", tone: "ok" },
  { appearAt: 6.1, text: "  ✓ Exported static bundle to ./out (0 warnings)", tone: "ok" },
  { appearAt: 6.75, text: "", tone: "dim" },
  {
    appearAt: 7.0,
    text: "$ kadraj check --codec avc1 --fps 60",
    tone: "prompt",
    typed: true,
    typeDuration: 1.0,
  },
  { appearAt: 8.2, text: "  codec     H.264 High (avc1.640028) [hardware]", tone: "info" },
  { appearAt: 8.65, text: "  pipeline  1920x1080 @ 60fps · zero server upload", tone: "info" },
  { appearAt: 9.1, text: "  status    READY TO EXPORT", tone: "accent" },
];

const TONE_COLORS: Record<TerminalLine["tone"], string> = {
  prompt: "#f4f4f5",
  info: "#d4d4d8",
  ok: "#34d399",
  dim: "#71717a",
  accent: "#fbbf24",
};

function drawRoundedPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a deterministic synthetic developer terminal demo frame for timestamp `timeSec`.
 * Used as the immediate interactive default video source in Kadraj (no external assets).
 */
export function renderSyntheticTerminalFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
): void {
  const t = ((timeSec % DEMO_DURATION_SECONDS) + DEMO_DURATION_SECONDS) % DEMO_DURATION_SECONDS;

  ctx.save();
  ctx.scale(width / DEMO_SOURCE_WIDTH, height / DEMO_SOURCE_HEIGHT);

  // Base terminal surface
  ctx.fillStyle = "#0b0d10";
  ctx.fillRect(0, 0, DEMO_SOURCE_WIDTH, DEMO_SOURCE_HEIGHT);

  // Subtle vertical split background grid
  ctx.strokeStyle = "#181c22";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(790, 24);
  ctx.lineTo(790, DEMO_SOURCE_HEIGHT - 24);
  ctx.stroke();

  // Top status strip inside terminal session
  ctx.fillStyle = "#12151a";
  drawRoundedPanel(ctx, 28, 22, DEMO_SOURCE_WIDTH - 56, 38, 8);
  ctx.fill();
  ctx.strokeStyle = "#222730";
  ctx.stroke();

  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillStyle = "#fbbf24";
  ctx.fillText("SESSION", 46, 46);
  ctx.fillStyle = "#a1a1aa";
  ctx.fillText("kadraj-studio · main · local-only", 122, 46);

  const progressPct = Math.round((t / DEMO_DURATION_SECONDS) * 100);
  ctx.fillStyle = "#71717a";
  ctx.textAlign = "right";
  ctx.fillText(
    `FRAME ${String(Math.floor(t * 60)).padStart(3, "0")}  |  ${String(progressPct).padStart(3, " ")}%`,
    DEMO_SOURCE_WIDTH - 46,
    46,
  );
  ctx.textAlign = "left";

  // Left pane: interactive command transcript
  const startX = 40;
  let y = 104;
  const lineHeight = 32;

  ctx.font = '500 17px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  for (const line of SCRIPT_LINES) {
    if (t < line.appearAt) break;

    let displayText = line.text;
    let isTypingNow = false;

    if (line.typed && line.typeDuration) {
      const elapsed = t - line.appearAt;
      const ratio = Math.min(1, elapsed / line.typeDuration);
      const count = Math.floor(ratio * line.text.length);
      displayText = line.text.slice(0, count);
      isTypingNow = ratio < 1;
    }

    if (line.tone === "prompt" && displayText.startsWith("$")) {
      ctx.fillStyle = "#fbbf24";
      ctx.fillText("$", startX, y);
      ctx.fillStyle = TONE_COLORS.prompt;
      ctx.fillText(displayText.slice(1), startX + 12, y);
    } else {
      ctx.fillStyle = TONE_COLORS[line.tone];
      ctx.fillText(displayText, startX, y);
    }

    if (isTypingNow) {
      const cursorX = startX + ctx.measureText(displayText).width + 4;
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(cursorX, y - 15, 9, 19);
    }

    y += lineHeight;
  }

  // Blinking idle cursor at bottom
  if (Math.floor(t * 2.5) % 2 === 0 && t > 9.1) {
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(startX, y - 14, 10, 19);
  }

  // Right pane: live TUI telemetry widget
  const rx = 820;
  const rw = 428;

  // Card 1: Pipeline status
  ctx.fillStyle = "#111419";
  drawRoundedPanel(ctx, rx, 84, rw, 232, 10);
  ctx.fill();
  ctx.strokeStyle = "#222730";
  ctx.stroke();

  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillStyle = "#a1a1aa";
  ctx.fillText("PIPELINE STAGES", rx + 20, 114);

  const stages = [
    { label: "Unit Tests (Vitest)", doneAt: 2.5, startAt: 0.4 },
    { label: "Static Export Build", doneAt: 6.1, startAt: 3.6 },
    { label: "Canvas 2D Compositor", doneAt: 7.4, startAt: 5.0 },
    { label: "WebCodecs MP4 Muxer", doneAt: 9.0, startAt: 7.0 },
  ];

  stages.forEach((stage, idx) => {
    const sy = 148 + idx * 40;
    const isDone = t >= stage.doneAt;
    const isRunning = !isDone && t >= stage.startAt;

    ctx.fillStyle = isDone ? "#34d399" : isRunning ? "#fbbf24" : "#3f3f46";
    ctx.beginPath();
    ctx.arc(rx + 28, sy - 5, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '500 15px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = isDone || isRunning ? "#e4e4e7" : "#71717a";
    ctx.fillText(stage.label, rx + 46, sy);

    ctx.textAlign = "right";
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = isDone ? "#34d399" : isRunning ? "#fbbf24" : "#52525b";
    ctx.fillText(isDone ? "DONE" : isRunning ? "ACTIVE" : "QUEUE", rx + rw - 20, sy);
    ctx.textAlign = "left";
  });

  // Card 2: Frame pacing sparkline
  const cy = 340;
  ctx.fillStyle = "#111419";
  drawRoundedPanel(ctx, rx, cy, rw, 210, 10);
  ctx.fill();
  ctx.strokeStyle = "#222730";
  ctx.stroke();

  ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillStyle = "#a1a1aa";
  ctx.fillText("FRAME TIME (ms)", rx + 20, cy + 30);

  const currentMs = 6.2 + Math.sin(t * 2.4) * 1.1 + Math.cos(t * 5.1) * 0.4;
  ctx.textAlign = "right";
  ctx.fillStyle = "#fbbf24";
  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillText(`${currentMs.toFixed(1)} ms`, rx + rw - 20, cy + 32);
  ctx.textAlign = "left";

  // Sparkline bars
  const barCount = 34;
  const chartX = rx + 20;
  const chartY = cy + 178;
  const chartW = rw - 40;
  const barGap = 4;
  const barW = (chartW - barGap * (barCount - 1)) / barCount;

  for (let i = 0; i < barCount; i++) {
    const sampleT = Math.max(0, t - (barCount - 1 - i) * 0.08);
    const val = 0.35 + 0.25 * Math.sin(sampleT * 2.7 + i * 0.15) + 0.14 * Math.cos(sampleT * 5.2);
    const barH = Math.max(12, Math.min(110, val * 135));
    const bx = chartX + i * (barW + barGap);

    ctx.fillStyle = i === barCount - 1 ? "#fbbf24" : "#2e3540";
    drawRoundedPanel(ctx, bx, chartY - barH, barW, barH, 2);
    ctx.fill();
  }

  // Card 3: Output summary strip
  const by = 574;
  ctx.fillStyle = "#111419";
  drawRoundedPanel(ctx, rx, by, rw, 104, 10);
  ctx.fill();
  ctx.strokeStyle = "#222730";
  ctx.stroke();

  const metrics = [
    { label: "ENGINE", value: "Canvas 2D" },
    { label: "CAMERA", value: "Spring" },
    { label: "PRIVACY", value: "100% Local" },
  ];

  metrics.forEach((m, idx) => {
    const mx = rx + 22 + idx * 136;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = "#71717a";
    ctx.fillText(m.label, mx, by + 36);

    ctx.font = '600 16px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = idx === 1 ? "#fbbf24" : "#f4f4f5";
    ctx.fillText(m.value, mx, by + 68);
  });

  ctx.restore();
}
