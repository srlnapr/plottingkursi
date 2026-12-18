import { EventConfig, PublicSeat } from "./types";
import {
  formatSeatCode,
  getSectionDimensions,
  getTeamCompleteness,
  getTotalCapacity,
} from "./seat-algorithm";

export type ExportPngMode = "full" | "team_only";

const VIP_FRONT_ROW = [
  { name: "Acha", role: "(Lead)" },
  { name: "Nadira", role: "(Speaker)" },
  { name: "Pak Hanu", role: "" },
  { name: "Sirvanda", role: "" },
  { name: "Pak Abed", role: "" },
  { name: "Pak Yudha", role: "" },
];

function getCompletenessCanvasColors(
  kategori: "member" | "umum",
  hadirTim: number,
  totalTim: number
): { badge: string; bg: string; ink: string; bar: string; cardTint: string; border: string } {
  const comp = getTeamCompleteness(kategori, hadirTim, totalTim);
  switch (comp.kind) {
    case "complete":
      return {
        badge: comp.shortBadge,
        bg: "#dcfce7",
        ink: "#166534",
        bar: "#16a34a",
        cardTint: "#ffffff",
        border: "#86efac",
      };
    case "solo_1":
      return {
        badge: comp.shortBadge,
        bg: "#fee2e2",
        ink: "#991b1b",
        bar: "#dc2626",
        cardTint: "#ffffff",
        border: "#fca5a5",
      };
    case "umum":
      return {
        badge: "U",
        bg: "#ffedd5",
        ink: "#9a3412",
        bar: "#ea580c",
        cardTint: "#fffbeb",
        border: "#fdba74",
      };
    default:
      return {
        badge: comp.shortBadge,
        bg: "#fef3c7",
        ink: "#92400e",
        bar: "#d97706",
        cardTint: "#ffffff",
        border: "#fcd34d",
      };
  }
}

function getSafeExportScale(logicalW: number, logicalH: number, targetScale = 2): number {
  const isIOS =
    typeof navigator !== "undefined" && /iP(hone|ad|od)/i.test(navigator.userAgent);
  // iOS Safari enforces ~16.7M pixel canvas limit; desktop browsers handle 32M+ smoothly
  const maxPixels = isIOS ? 15_500_000 : 32_000_000;
  const maxScale = Math.sqrt(maxPixels / (logicalW * logicalH));
  return Math.max(1, Math.min(targetScale, Number(maxScale.toFixed(2))));
}

async function ensureFontsReady(): Promise<void> {
  if (typeof document !== "undefined" && "fonts" in document && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Word-wraps text into up to `maxLines` lines fitting within `maxWidth`, adding an ellipsis
 * only if the final line still overflows.
 */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const clean = text.trim();
  if (!clean) return [""];
  if (ctx.measureText(clean).width <= maxWidth || maxLines <= 1) {
    return [fitText(ctx, clean, maxWidth)];
  }

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (lines.length === maxLines - 1) {
        const remaining = current ? `${current} ${words.slice(i).join(" ")}` : words.slice(i).join(" ");
        lines.push(fitText(ctx, remaining, maxWidth));
        return lines;
      }
      if (current) {
        lines.push(current);
        current = word;
      } else {
        // Single very long word: split cleanly
        let chunk = word;
        while (chunk.length > 1 && ctx.measureText(chunk).width > maxWidth) {
          chunk = chunk.slice(0, -1);
        }
        lines.push(chunk);
        current = word.slice(chunk.length);
      }
    }
  }

  if (current) {
    lines.push(fitText(ctx, current, maxWidth));
  }
  return lines.slice(0, maxLines);
}

interface RowTeamRun {
  startCol: number; // 0-indexed
  span: number;
  seat: PublicSeat;
}

/**
 * Groups consecutive occupied seats in a row belonging to the same team (member category)
 * so team-only exports can display crisp, full, un-truncated team names across their seats.
 */
function buildRowTeamRuns(
  section: string,
  rowNumber: number,
  seatsPerRow: number,
  seatByCode: Map<string, PublicSeat>
): Array<{ type: "empty"; col: number } | { type: "run"; run: RowTeamRun }> {
  const result: Array<{ type: "empty"; col: number } | { type: "run"; run: RowTeamRun }> = [];
  let col = 0;

  while (col < seatsPerRow) {
    const code = formatSeatCode(section, rowNumber, col + 1);
    const occ = seatByCode.get(code);
    if (!occ) {
      result.push({ type: "empty", col });
      col++;
      continue;
    }

    let span = 1;
    if (occ.kategori === "member" && occ.noTim !== null) {
      while (col + span < seatsPerRow) {
        const nextCode = formatSeatCode(section, rowNumber, col + span + 1);
        const nextOcc = seatByCode.get(nextCode);
        if (
          nextOcc &&
          nextOcc.kategori === "member" &&
          nextOcc.noTim === occ.noTim
        ) {
          span++;
        } else {
          break;
        }
      }
    }

    result.push({
      type: "run",
      run: { startCol: col, span, seat: occ },
    });
    col += span;
  }

  return result;
}

function triggerCanvasDownload(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Gagal membuat file PNG."));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, "image/png");
  });
}

function formatShortTimestamp(iso: string | null): string {
  if (!iso) return "";
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

export interface ExportPngOptions {
  config: EventConfig;
  seats: PublicSeat[];
  /** "full" shows member name + team name; "team_only" hides person names and highlights team names */
  mode?: ExportPngMode;
}

/**
 * Exports the complete Aula Rachmat Effendi floorplan in ultra-sharp HiDPI PNG (up to 5600×3720).
 * - mode: "full" -> member name + team name on every seat
 * - mode: "team_only" -> no member names, merged consecutive team blocks with big readable team names
 */
export async function exportFullVenuePng({
  config,
  seats,
  mode = "full",
}: ExportPngOptions): Promise<void> {
  await ensureFontsReady();

  const isTeamOnly = mode === "team_only";
  const { sections } = config;
  const totalCapacity = getTotalCapacity(config);
  const W = 2800;
  const H = 1860;
  const scale = getSafeExportScale(W, H, 2);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak didukung di browser ini.");

  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const seatByCode = new Map<string, PublicSeat>();
  for (const s of seats) seatByCode.set(s.kode, s);

  // Background
  ctx.fillStyle = "#fafaf8";
  ctx.fillRect(0, 0, W, H);

  // Header (top-left)
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    isTeamOnly
      ? `Denah Kursi Tim · ${config.eventName}`
      : `Denah Kursi · ${config.eventName}`,
    64,
    68
  );

  ctx.fillStyle = "#475569";
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${config.venueName} · ${config.eventDate} · ${seats.length} / ${totalCapacity} kursi terisi (A/C 9×5 · B/D 12×4)${
      isTeamOnly ? " · Versi Nama Tim" : ""
    }`,
    64,
    102
  );

  // Exterior Top-Right: Registrasi Ulang Member
  const regW = 340;
  const regH = 92;
  const regX = W - 64 - regW - 220;
  const regY = 30;
  drawRoundedRect(ctx, regX, regY, regW, regH, 14);
  ctx.fillStyle = "#fffbeb";
  ctx.fill();
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#78350f";
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("Registrasi Ulang Member", regX + regW / 2, regY + 32);
  drawRoundedRect(ctx, regX + 86, regY + 48, 76, 28, 6);
  ctx.fillStyle = "#fde68a";
  ctx.fill();
  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawRoundedRect(ctx, regX + 178, regY + 48, 76, 28, 6);
  ctx.fillStyle = "#fde68a";
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "left";

  // Timestamp top-right corner
  ctx.textAlign = "right";
  ctx.fillStyle = "#64748b";
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(
    `Update: ${formatShortTimestamp(config.publishedAt ?? config.updatedAt)}`,
    W - 64,
    114
  );
  ctx.textAlign = "left";

  // Outer Room Perimeter Box
  const roomX = 64;
  const roomY = 142;
  const roomW = W - 128;
  const roomH = H - 224;

  drawRoundedRect(ctx, roomX, roomY, roomW, roomH, 20);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Right Wall Column geometry
  const rightColW = 188;
  const rightColX = roomX + roomW - rightColW - 22;
  const interiorX = roomX + 26;
  const interiorW = rightColX - interiorX - 24;

  // Vertical divider before right wall landmarks
  ctx.beginPath();
  ctx.moveTo(rightColX - 12, roomY + 22);
  ctx.lineTo(rightColX - 12, roomY + roomH - 22);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const drawWallBox = (
    y: number,
    h: number,
    title: string,
    subtitle: string,
    style: { bg: string; border: string; text: string; dashed?: boolean; lw?: number }
  ) => {
    ctx.save();
    drawRoundedRect(ctx, rightColX, y, rightColW, h, 14);
    ctx.fillStyle = style.bg;
    ctx.fill();
    if (style.dashed) ctx.setLineDash([8, 6]);
    ctx.strokeStyle = style.border;
    ctx.lineWidth = style.lw ?? 2;
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = "center";
    ctx.fillStyle = style.text;
    ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(title, rightColX + rightColW / 2, y + h / 2 + (subtitle ? -6 : 6));
    if (subtitle) {
      ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = style.text;
      ctx.globalAlpha = 0.85;
      ctx.fillText(subtitle, rightColX + rightColW / 2, y + h / 2 + 18);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = "left";
  };

  // Right wall landmarks top to bottom (generic labels on team_only export for sharing with members)
  drawWallBox(roomY + 22, 118, "PINTU MASUK", isTeamOnly ? "" : "Akses utama", {
    bg: "#dbeafe",
    border: "#1a73e8",
    text: "#1e40af",
    lw: 3,
  });
  drawWallBox(roomY + 340, 220, "STAND 1", isTeamOnly ? "" : "Inxora", {
    bg: "#fafaf8",
    border: "#475569",
    text: "#0f172a",
  });
  drawWallBox(roomY + 590, 220, "STAND 2", isTeamOnly ? "" : "Penelitian Pak Yudha", {
    bg: "#fafaf8",
    border: "#475569",
    text: "#0f172a",
  });
  drawWallBox(roomY + 900, 125, "PINTU KELUAR", isTeamOnly ? "" : "Sisi kanan bawah", {
    bg: "#f1f5f9",
    border: "#475569",
    text: "#0f172a",
  });
  drawWallBox(roomY + roomH - 220, 198, "MEJA", isTeamOnly ? "" : "Merchandise", {
    bg: "#fafaf8",
    border: "#475569",
    text: "#0f172a",
  });

  // Top Stage + 6 VIP Front Chairs
  const stageW = 940;
  const stageX = interiorX + (interiorW - stageW) / 2;
  const stageY = roomY + 22;
  const stageH = 96;

  drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 14);
  ctx.fillStyle = "#f1f5f9";
  ctx.fill();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#0f172a";
  if (isTeamOnly) {
    ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("PANGGUNG", stageX + stageW / 2, stageY + stageH / 2 + 9);
  } else {
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText("PANGGUNG · 2 Kursi Speaker", stageX + stageW / 2, stageY + 33);

    const spkW = 128;
    const spkGap = 28;
    const spkStartX = stageX + (stageW - (2 * spkW + spkGap)) / 2;
    ["Speaker 1", "Speaker 2"].forEach((lbl, k) => {
      const ex = spkStartX + k * (spkW + spkGap);
      drawRoundedRect(ctx, ex, stageY + 46, spkW, 35, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#334155";
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText(lbl, ex + spkW / 2, stageY + 69);
    });
  }

  // 6 VIP chairs below stage (hide individual VIP names in team_only shareable export)
  const vipW = 148;
  const vipGap = 14;
  const vipTotalW = VIP_FRONT_ROW.length * vipW + (VIP_FRONT_ROW.length - 1) * vipGap;
  const vipStartX = interiorX + (interiorW - vipTotalW) / 2;
  const vipY = stageY + stageH + 12;
  VIP_FRONT_ROW.forEach((vip, i) => {
    const vx = vipStartX + i * (vipW + vipGap);
    drawRoundedRect(ctx, vx, vipY, vipW, 42, 8);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (isTeamOnly) {
      ctx.fillStyle = "#475569";
      ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText("VIP", vx + vipW / 2, vipY + 26);
    } else {
      ctx.fillStyle = "#0f172a";
      ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(vip.name, vx + vipW / 2, vipY + (vip.role ? 18 : 26));
      if (vip.role) {
        ctx.fillStyle = "#64748b";
        ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(vip.role, vx + vipW / 2, vipY + 35);
      }
    }
  });
  ctx.textAlign = "left";

  // 2x2 Proportional Blocks Grid: Left (A, C = 9 cols) vs Right (B, D = 12 cols)
  const gridTopY = vipY + 56;
  const bottomBarH = 98;
  const gridBottomY = roomY + roomH - bottomBarH - 14;
  const gridAvailH = gridBottomY - gridTopY;

  const blockGapX = 36;
  const blockGapY = 22;
  const leftCols = getSectionDimensions(config, sections[0] ?? "A").seatsPerRow;
  const rightCols = getSectionDimensions(config, sections[1] ?? "B").seatsPerRow;
  const totalColsRatio = leftCols + rightCols;
  const leftBlockW = ((interiorW - blockGapX) * leftCols) / totalColsRatio;
  const rightBlockW = interiorW - blockGapX - leftBlockW;
  const blockH = (gridAvailH - blockGapY) / 2;

  const displaySections = sections.slice(0, 4);
  displaySections.forEach((section, idx) => {
    const dim = getSectionDimensions(config, section);
    const col = idx % 2;
    const rowGroup = Math.floor(idx / 2);
    const bx = col === 0 ? interiorX : interiorX + leftBlockW + blockGapX;
    const bw = col === 0 ? leftBlockW : rightBlockW;
    const by = gridTopY + rowGroup * (blockH + blockGapY);
    const isRight = col === 1;

    drawRoundedRect(ctx, bx, by, bw, blockH, 16);
    ctx.fillStyle = isRight ? "rgba(252, 231, 243, 0.45)" : "rgba(219, 234, 254, 0.45)";
    ctx.fill();
    ctx.strokeStyle = isRight ? "rgba(219, 39, 119, 0.42)" : "rgba(37, 99, 235, 0.42)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Block header
    const blockCap = dim.rows * dim.seatsPerRow;
    const occupiedInSec = seats.filter((s) => s.section === section).length;
    ctx.fillStyle = isRight ? "#9d174d" : "#1e40af";
    ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `Blok ${section} (${blockCap} Kursi · ${dim.seatsPerRow}×${dim.rows})`,
      bx + 18,
      by + 30
    );
    ctx.textAlign = "right";
    ctx.fillStyle = "#334155";
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`${occupiedInSec}/${blockCap} terisi`, bx + bw - 18, by + 29);
    ctx.textAlign = "left";

    // Seat grid inside block
    const padX = 14;
    const labelW = 28;
    const colHeaderH = 18;
    const seatsStartX = bx + padX + labelW;
    const seatsStartY = by + 44 + colHeaderH;
    const seatsAreaW = bw - padX * 2 - labelW;
    const seatsAreaH = blockH - (seatsStartY - by) - 14;

    const cellGapX = 6;
    const cellGapY = 6;
    const cellW = (seatsAreaW - (dim.seatsPerRow - 1) * cellGapX) / dim.seatsPerRow;
    const cellH = (seatsAreaH - (dim.rows - 1) * cellGapY) / dim.rows;

    // Column headers K1..Kn
    ctx.textAlign = "center";
    ctx.fillStyle = "#475569";
    ctx.font = '600 13px "JetBrains Mono", monospace';
    for (let s = 0; s < dim.seatsPerRow; s++) {
      ctx.fillText(`K${s + 1}`, seatsStartX + s * (cellW + cellGapX) + cellW / 2, by + 54);
    }
    ctx.textAlign = "left";

    // Rows B1..Bm
    for (let r = 0; r < dim.rows; r++) {
      const cy = seatsStartY + r * (cellH + cellGapY);
      ctx.fillStyle = "#475569";
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(`B${r + 1}`, bx + padX, cy + cellH / 2 + 5);

      if (isTeamOnly) {
        // TEAM-ONLY MODE: Merge consecutive same-team seats in the row so team names are HUGE & razor-sharp
        const items = buildRowTeamRuns(section, r + 1, dim.seatsPerRow, seatByCode);

        for (const item of items) {
          if (item.type === "empty") {
            const cx = seatsStartX + item.col * (cellW + cellGapX);
            ctx.save();
            drawRoundedRect(ctx, cx, cy, cellW, cellH, 9);
            ctx.fillStyle = "rgba(255,255,255,0.68)";
            ctx.fill();
            ctx.strokeStyle = "rgba(15,23,42,0.14)";
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.fillStyle = "#94a3b8";
            ctx.font = '500 11.5px "JetBrains Mono", monospace';
            ctx.fillText(`${r + 1}-${item.col + 1}`, cx + 8, cy + 18);
            ctx.restore();
            continue;
          }

          const { startCol, span, seat: occ } = item.run;
          const cx = seatsStartX + startCol * (cellW + cellGapX);
          const runW = span * cellW + (span - 1) * cellGapX;
          const compStyle = getCompletenessCanvasColors(
            occ.kategori,
            occ.hadirTim,
            occ.totalTim
          );

          ctx.save();
          drawRoundedRect(ctx, cx, cy, runW, cellH, 10);
          ctx.fillStyle = compStyle.cardTint;
          ctx.fill();
          ctx.strokeStyle = "#64748b";
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Subtle vertical dashed dividers inside merged team block to show individual seat slots
          if (span > 1) {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = "rgba(100, 116, 139, 0.28)";
            ctx.lineWidth = 1;
            for (let k = 1; k < span; k++) {
              const divX = cx + k * (cellW + cellGapX) - cellGapX / 2;
              ctx.beginPath();
              ctx.moveTo(divX, cy + 6);
              ctx.lineTo(divX, cy + cellH - 6);
              ctx.stroke();
            }
            ctx.restore();
          }

          // Left completeness color bar
          ctx.fillStyle = compStyle.bar;
          drawRoundedRect(ctx, cx + 1.5, cy + 5, 5, cellH - 10, 2.5);
          ctx.fill();

          // Seat coordinate range top-left
          const coordText =
            span > 1
              ? `${r + 1}-${startCol + 1}..${r + 1}-${startCol + span}`
              : `${r + 1}-${startCol + 1}`;
          ctx.fillStyle = "#64748b";
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.fillText(coordText, cx + 11, cy + 17);

          // Completeness pill top-right
          const badgeW = compStyle.badge.length > 2 ? 32 : 20;
          drawRoundedRect(ctx, cx + runW - badgeW - 5, cy + 5, badgeW, 16, 5);
          ctx.fillStyle = compStyle.bg;
          ctx.fill();
          ctx.textAlign = "center";
          ctx.fillStyle = compStyle.ink;
          ctx.font = '700 10.5px "JetBrains Mono", monospace';
          ctx.fillText(compStyle.badge, cx + runW - badgeW / 2 - 5, cy + 16.5);

          // Team Name centered cleanly in remaining space (NO member names!)
          const displayTeam = occ.kategori === "umum" ? "Umum" : occ.namaTim;
          const fontSize =
            span >= 3 ? (cellH >= 78 ? 22 : 19) : span === 2 ? (cellH >= 78 ? 18 : 16) : 13.5;
          const lineHeight = Math.round(fontSize * 1.18);
          ctx.fillStyle = "#0f172a";
          ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

          const textMaxW = runW - 22;
          const lines = wrapTextLines(ctx, displayTeam, textMaxW, span >= 2 ? 2 : 2);
          const bodyTop = cy + 23;
          const bodyH = cellH - 27;
          const blockTextH = lines.length * lineHeight;
          const firstBaselineY = bodyTop + (bodyH - blockTextH) / 2 + fontSize * 0.82;

          ctx.textAlign = span >= 2 ? "center" : "left";
          const anchorX = span >= 2 ? cx + runW / 2 + 2 : cx + 11;
          lines.forEach((line, lineIdx) => {
            ctx.fillText(line, anchorX, firstBaselineY + lineIdx * lineHeight);
          });
          ctx.textAlign = "left";
          ctx.restore();
        }
      } else {
        // FULL MODE: Individual seat boxes with Member Name + Team Name (crisp typography)
        for (let s = 0; s < dim.seatsPerRow; s++) {
          const cx = seatsStartX + s * (cellW + cellGapX);
          const code = formatSeatCode(section, r + 1, s + 1);
          const occ = seatByCode.get(code);

          ctx.save();
          drawRoundedRect(ctx, cx, cy, cellW, cellH, 8);
          ctx.fillStyle = occ
            ? occ.kategori === "umum"
              ? "#fffbeb"
              : "#ffffff"
            : "rgba(255,255,255,0.68)";
          ctx.fill();
          ctx.strokeStyle = occ ? "#64748b" : "rgba(15,23,42,0.14)";
          ctx.lineWidth = occ ? 1.5 : 1;
          ctx.stroke();

          if (occ) {
            const compStyle = getCompletenessCanvasColors(
              occ.kategori,
              occ.hadirTim,
              occ.totalTim
            );
            ctx.fillStyle = compStyle.bar;
            drawRoundedRect(ctx, cx + 1.5, cy + 5, 4.5, cellH - 10, 2);
            ctx.fill();

            // Coord badge (top-left)
            ctx.fillStyle = "#64748b";
            ctx.font = '600 10.5px "JetBrains Mono", monospace';
            ctx.fillText(`${r + 1}-${s + 1}`, cx + 10, cy + 16);

            // Completeness pill (top-right)
            const badgeW = compStyle.badge.length > 2 ? 30 : 19;
            drawRoundedRect(ctx, cx + cellW - badgeW - 4, cy + 4, badgeW, 15, 4);
            ctx.fillStyle = compStyle.bg;
            ctx.fill();
            ctx.textAlign = "center";
            ctx.fillStyle = compStyle.ink;
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.fillText(compStyle.badge, cx + cellW - badgeW / 2 - 4, cy + 15);
            ctx.textAlign = "left";

            // Member Name (crisp bold)
            ctx.fillStyle = "#0f172a";
            ctx.font = '700 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.fillText(
              fitText(ctx, occ.nama, cellW - 14),
              cx + 10,
              cy + Math.min(41, cellH * 0.54)
            );

            // Team Name
            ctx.fillStyle = "#334155";
            ctx.font = '500 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
            ctx.fillText(
              fitText(ctx, occ.namaTim, cellW - 14),
              cx + 10,
              cy + Math.min(62, cellH * 0.81)
            );
          } else {
            ctx.fillStyle = "#94a3b8";
            ctx.font = '500 11px "JetBrains Mono", monospace';
            ctx.fillText(`${r + 1}-${s + 1}`, cx + 8, cy + 18);
          }

          ctx.restore();
        }
      }
    }
  });

  // Bottom Area: Operator (left) + Area Belakang (center) + Banner TTD Peserta (right)
  const bottomY = roomY + roomH - bottomBarH;
  ctx.beginPath();
  ctx.moveTo(interiorX, bottomY);
  ctx.lineTo(interiorX + interiorW, bottomY);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Operator box
  drawRoundedRect(ctx, interiorX, bottomY + 18, 230, 62, 12);
  ctx.fillStyle = "#f1f5f9";
  ctx.fill();
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("OPERATOR", interiorX + 20, bottomY + 46);
  ctx.fillStyle = "#64748b";
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("Pojok kiri belakang", interiorX + 20, bottomY + 66);

  // Area Belakang label
  ctx.textAlign = "center";
  ctx.fillStyle = "#64748b";
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("AREA BELAKANG / SPACE KOSONG", interiorX + interiorW / 2 - 40, bottomY + 54);

  // Banner TTD Peserta (bottom-right inside interior)
  const bannerW = 300;
  const bannerX = interiorX + interiorW - bannerW;
  ctx.save();
  drawRoundedRect(ctx, bannerX, bottomY + 18, bannerW, 62, 12);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("BANNER TTD PESERTA", bannerX + bannerW / 2, bottomY + 54);
  ctx.textAlign = "left";

  // Footer Legend
  const legendY = H - 38;
  let lx = 64;
  const drawLegendPill = (text: string, bg: string, ink: string, desc: string) => {
    drawRoundedRect(ctx, lx, legendY - 17, 42, 23, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = ink;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText(text, lx + 21, legendY - 1);
    ctx.textAlign = "left";
    ctx.fillStyle = "#0f172a";
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(desc, lx + 50, legendY);
    lx += 50 + ctx.measureText(desc).width + 28;
  };

  drawLegendPill("3/3", "#dcfce7", "#166534", "Tim lengkap (3/3 & 4/4)");
  drawLegendPill("2/3", "#fef3c7", "#92400e", "Hadir 2 orang");
  drawLegendPill("1/3", "#fee2e2", "#991b1b", "Hadir 1 orang");
  drawLegendPill("U", "#ffedd5", "#9a3412", "Umum");

  const dateTag = new Date().toISOString().slice(0, 10);
  const modeSlug = isTeamOnly ? "nama-tim" : "lengkap";
  await triggerCanvasDownload(canvas, `denah-kursi-${modeSlug}-gdgoc-tup-${dateTag}.png`);
}

/**
 * Exports a single block (e.g. Blok A 9x5 or Blok B 12x4) as an ultra-sharp 2x HiDPI poster PNG.
 */
export async function exportSingleBlockPng(
  config: EventConfig,
  seats: PublicSeat[],
  section: string,
  mode: ExportPngMode = "full"
): Promise<void> {
  await ensureFontsReady();

  const isTeamOnly = mode === "team_only";
  const { sections, layoutArrangement } = config;
  const dim = getSectionDimensions(config, section);
  const W = Math.max(1800, dim.seatsPerRow * 170 + 180);
  const H = Math.max(1080, dim.rows * 155 + 320);
  const scale = getSafeExportScale(W, H, 2);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak didukung di browser ini.");

  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const seatByCode = new Map<string, PublicSeat>();
  for (const s of seats) seatByCode.set(s.kode, s);

  const secIdx = Math.max(0, sections.indexOf(section));
  const isRightWing = layoutArrangement === "grid2x2" ? secIdx % 2 === 1 : secIdx >= 2;
  const blockCap = dim.rows * dim.seatsPerRow;
  const occupiedCount = seats.filter((s) => s.section === section).length;

  ctx.fillStyle = "#fafaf8";
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `Blok ${section} (${dim.seatsPerRow}×${dim.rows})${isTeamOnly ? " · Nama Tim" : ""} · ${config.eventName}`,
    56,
    68
  );

  ctx.fillStyle = "#475569";
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${config.venueName} · ${occupiedCount}/${blockCap} kursi terisi`,
    56,
    102
  );

  // Stage direction banner
  drawRoundedRect(ctx, 56, 126, W - 112, 52, 12);
  ctx.fillStyle = "#f1f5f9";
  ctx.fill();
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("↑ ARAH PANGGUNG (Baris 1 paling depan · Kursi 1 paling kiri)", W / 2, 158);
  ctx.textAlign = "left";

  // Main block container
  const boxX = 56;
  const boxY = 198;
  const boxW = W - 112;
  const boxH = H - 270;

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = isRightWing ? "rgba(252, 231, 243, 0.42)" : "rgba(219, 234, 254, 0.42)";
  ctx.fill();
  ctx.strokeStyle = isRightWing ? "rgba(219, 39, 119, 0.42)" : "rgba(37, 99, 235, 0.42)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const padX = 24;
  const rowLabelW = 44;
  const startX = boxX + padX + rowLabelW;
  const startY = boxY + 46;
  const availW = boxW - padX * 2 - rowLabelW;
  const availH = boxH - 68;
  const gapX = 10;
  const gapY = 12;
  const cellW = (availW - (dim.seatsPerRow - 1) * gapX) / dim.seatsPerRow;
  const cellH = (availH - (dim.rows - 1) * gapY) / dim.rows;

  // Column headers
  ctx.textAlign = "center";
  ctx.fillStyle = "#334155";
  ctx.font = '700 15px "JetBrains Mono", monospace';
  for (let s = 0; s < dim.seatsPerRow; s++) {
    ctx.fillText(`K${s + 1}`, startX + s * (cellW + gapX) + cellW / 2, boxY + 30);
  }
  ctx.textAlign = "left";

  for (let r = 0; r < dim.rows; r++) {
    const cy = startY + r * (cellH + gapY);
    ctx.fillStyle = "#1e293b";
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(`B${r + 1}`, boxX + padX, cy + cellH / 2 + 6);

    if (isTeamOnly) {
      const items = buildRowTeamRuns(section, r + 1, dim.seatsPerRow, seatByCode);

      for (const item of items) {
        if (item.type === "empty") {
          const cx = startX + item.col * (cellW + gapX);
          const code = formatSeatCode(section, r + 1, item.col + 1);
          drawRoundedRect(ctx, cx, cy, cellW, cellH, 12);
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.fill();
          ctx.strokeStyle = "rgba(15,23,42,0.16)";
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = "#94a3b8";
          ctx.font = '600 13px "JetBrains Mono", monospace';
          ctx.fillText(code, cx + 12, cy + 26);
          ctx.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText("Kosong", cx + 12, cy + 52);
          continue;
        }

        const { startCol, span, seat: occ } = item.run;
        const cx = startX + startCol * (cellW + gapX);
        const runW = span * cellW + (span - 1) * gapX;
        const compStyle = getCompletenessCanvasColors(
          occ.kategori,
          occ.hadirTim,
          occ.totalTim
        );

        ctx.save();
        drawRoundedRect(ctx, cx, cy, runW, cellH, 12);
        ctx.fillStyle = compStyle.cardTint;
        ctx.fill();
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        if (span > 1) {
          ctx.save();
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = "rgba(100, 116, 139, 0.3)";
          ctx.lineWidth = 1.2;
          for (let k = 1; k < span; k++) {
            const divX = cx + k * (cellW + gapX) - gapX / 2;
            ctx.beginPath();
            ctx.moveTo(divX, cy + 10);
            ctx.lineTo(divX, cy + cellH - 10);
            ctx.stroke();
          }
          ctx.restore();
        }

        ctx.fillStyle = compStyle.bar;
        drawRoundedRect(ctx, cx + 2, cy + 8, 6, cellH - 16, 3);
        ctx.fill();

        const firstCode = formatSeatCode(section, r + 1, startCol + 1);
        const lastCode = formatSeatCode(section, r + 1, startCol + span);
        ctx.fillStyle = "#64748b";
        ctx.font = '600 12.5px "JetBrains Mono", monospace';
        ctx.fillText(span > 1 ? `${firstCode} – ${lastCode}` : firstCode, cx + 15, cy + 25);

        const badgeW = compStyle.badge.length > 2 ? 40 : 26;
        drawRoundedRect(ctx, cx + runW - badgeW - 8, cy + 9, badgeW, 20, 6);
        ctx.fillStyle = compStyle.bg;
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = compStyle.ink;
        ctx.font = '700 11.5px "JetBrains Mono", monospace';
        ctx.fillText(compStyle.badge, cx + runW - badgeW / 2 - 8, cy + 23);

        const displayTeam = occ.kategori === "umum" ? "Umum" : occ.namaTim;
        const fontSize = span >= 3 ? 28 : span === 2 ? 23 : 17;
        const lineHeight = Math.round(fontSize * 1.2);
        ctx.fillStyle = "#0f172a";
        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

        const lines = wrapTextLines(ctx, displayTeam, runW - 30, 2);
        const bodyTop = cy + 32;
        const bodyH = cellH - 38;
        const blockTextH = lines.length * lineHeight;
        const firstBaselineY = bodyTop + (bodyH - blockTextH) / 2 + fontSize * 0.82;

        ctx.textAlign = span >= 2 ? "center" : "left";
        const anchorX = span >= 2 ? cx + runW / 2 + 2 : cx + 15;
        lines.forEach((line, lineIdx) => {
          ctx.fillText(line, anchorX, firstBaselineY + lineIdx * lineHeight);
        });
        ctx.textAlign = "left";
        ctx.restore();
      }
    } else {
      for (let s = 0; s < dim.seatsPerRow; s++) {
        const cx = startX + s * (cellW + gapX);
        const code = formatSeatCode(section, r + 1, s + 1);
        const occ = seatByCode.get(code);

        drawRoundedRect(ctx, cx, cy, cellW, cellH, 12);
        ctx.fillStyle = occ
          ? occ.kategori === "umum"
            ? "#fffbeb"
            : "#ffffff"
          : "rgba(255,255,255,0.7)";
        ctx.fill();
        ctx.strokeStyle = occ ? "#475569" : "rgba(15,23,42,0.16)";
        ctx.lineWidth = occ ? 1.8 : 1.2;
        ctx.stroke();

        if (occ) {
          const compStyle = getCompletenessCanvasColors(
            occ.kategori,
            occ.hadirTim,
            occ.totalTim
          );
          ctx.fillStyle = compStyle.bar;
          drawRoundedRect(ctx, cx + 2, cy + 8, 6, cellH - 16, 3);
          ctx.fill();

          ctx.fillStyle = "#64748b";
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.fillText(code, cx + 14, cy + 24);

          const badgeW = compStyle.badge.length > 2 ? 38 : 24;
          drawRoundedRect(ctx, cx + cellW - badgeW - 8, cy + 9, badgeW, 19, 6);
          ctx.fillStyle = compStyle.bg;
          ctx.fill();
          ctx.textAlign = "center";
          ctx.fillStyle = compStyle.ink;
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.fillText(compStyle.badge, cx + cellW - badgeW / 2 - 8, cy + 22);
          ctx.textAlign = "left";

          ctx.fillStyle = "#0f172a";
          ctx.font = '700 16.5px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(fitText(ctx, occ.nama, cellW - 20), cx + 14, cy + cellH * 0.56);

          ctx.fillStyle = "#334155";
          ctx.font = '500 13.5px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(fitText(ctx, occ.namaTim, cellW - 20), cx + 14, cy + cellH * 0.8);
        } else {
          ctx.fillStyle = "#94a3b8";
          ctx.font = '500 13px "JetBrains Mono", monospace';
          ctx.fillText(code, cx + 12, cy + 26);
          ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText("Kosong", cx + 12, cy + 52);
        }
      }
    }
  }

  // Footer
  ctx.fillStyle = "#475569";
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `GDGoC TUP · ${config.venueName} · Update ${formatShortTimestamp(
      config.publishedAt ?? config.updatedAt
    )}`,
    56,
    H - 26
  );

  const dateTag = new Date().toISOString().slice(0, 10);
  const modeSlug = isTeamOnly ? "nama-tim-" : "";
  await triggerCanvasDownload(
    canvas,
    `denah-blok-${section.toLowerCase()}-${modeSlug}gdgoc-tup-${dateTag}.png`
  );
}
