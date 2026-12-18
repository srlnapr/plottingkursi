import { EventConfig, PublicSeat } from "./types";
import {
  formatSeatCode,
  getSectionDimensions,
  getTeamCompleteness,
  getTotalCapacity,
} from "./seat-algorithm";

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
): { badge: string; bg: string; ink: string; bar: string } {
  const comp = getTeamCompleteness(kategori, hadirTim, totalTim);
  switch (comp.kind) {
    case "complete":
      return { badge: comp.shortBadge, bg: "#dcfce7", ink: "#166534", bar: "#16a34a" };
    case "solo_1":
      return { badge: comp.shortBadge, bg: "#fee2e2", ink: "#991b1b", bar: "#dc2626" };
    case "umum":
      return { badge: "U", bg: "#ffedd5", ink: "#9a3412", bar: "#ea580c" };
    default:
      return { badge: comp.shortBadge, bg: "#fef3c7", ink: "#92400e", bar: "#d97706" };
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
}

/**
 * Exports the complete Aula Rachmat Effendi floorplan matching the updated Event layout:
 * - Exterior top-right: Registrasi Ulang Member
 * - Panggung (2 Kursi Speaker) + 6 VIP (Acha, Nadira, Pak Hanu, Sirvanda, Pak Abed, Pak Yudha)
 * - Blok A & C: 9x5 (45 kursi), Blok B & D: 12x4 (48 kursi) -> 186 total kursi
 * - Landmarks: Pintu Masuk (top-right), Stand 1 Inxora, Stand 2 Penelitian Pak Yudha,
 *   Pintu Keluar (lower-right), Meja Merchandise (bottom-right), Banner TTD Peserta (bottom),
 *   Operator (bottom-left), Area Belakang / Space Kosong.
 */
export async function exportFullVenuePng({
  config,
  seats,
}: ExportPngOptions): Promise<void> {
  const { sections } = config;
  const totalCapacity = getTotalCapacity(config);
  const W = 2800;
  const H = 1860;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak didukung di browser ini.");

  const seatByCode = new Map<string, PublicSeat>();
  for (const s of seats) seatByCode.set(s.kode, s);

  // Background
  ctx.fillStyle = "#fafaf8";
  ctx.fillRect(0, 0, W, H);

  // Header (top-left)
  ctx.fillStyle = "#141619";
  ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Denah Kursi · ${config.eventName}`, 64, 68);

  ctx.fillStyle = "#4b5563";
  ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${config.venueName} · ${config.eventDate} · ${seats.length} / ${totalCapacity} kursi terisi (A/C 9×5 · B/D 12×4)`,
    64,
    102
  );

  // Exterior Top-Right: Registrasi Ulang Member
  const regW = 340;
  const regH = 92;
  const regX = W - 64 - regW - 180;
  const regY = 30;
  drawRoundedRect(ctx, regX, regY, regW, regH, 14);
  ctx.fillStyle = "#fffbeb";
  ctx.fill();
  ctx.strokeStyle = "#f59e0b";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#78350f";
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("Registrasi Ulang Member", regX + regW / 2, regY + 32);
  // Two desks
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
  ctx.fillStyle = "#6b7280";
  ctx.font = '500 16px "JetBrains Mono", monospace';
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
  const roomH = H - 230;

  drawRoundedRect(ctx, roomX, roomY, roomW, roomH, 20);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#1f2937";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Right Wall Column geometry
  const rightColW = 190;
  const rightColX = roomX + roomW - rightColW - 24;
  const interiorX = roomX + 28;
  const interiorW = rightColX - interiorX - 28;

  // Vertical divider before right wall landmarks
  ctx.beginPath();
  ctx.moveTo(rightColX - 14, roomY + 24);
  ctx.lineTo(rightColX - 14, roomY + roomH - 24);
  ctx.strokeStyle = "rgba(20, 22, 25, 0.14)";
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
    ctx.font = '600 19px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(title, rightColX + rightColW / 2, y + h / 2 + (subtitle ? -6 : 6));
    if (subtitle) {
      ctx.font = '400 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = style.text;
      ctx.globalAlpha = 0.85;
      ctx.fillText(subtitle, rightColX + rightColW / 2, y + h / 2 + 18);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = "left";
  };

  // Right wall landmarks top to bottom:
  // 1. PINTU MASUK (top-right)
  drawWallBox(roomY + 24, 120, "PINTU MASUK", "Akses utama", {
    bg: "#dbeafe",
    border: "#1a73e8",
    text: "#1e40af",
    lw: 3,
  });
  // 2. STAND 1 — Inxora
  drawWallBox(roomY + 340, 220, "STAND 1", "Inxora", {
    bg: "#fafaf8",
    border: "#4b5563",
    text: "#141619",
  });
  // 3. STAND 2 — Penelitian Pak Yudha
  drawWallBox(roomY + 590, 220, "STAND 2", "Penelitian Pak Yudha", {
    bg: "#fafaf8",
    border: "#4b5563",
    text: "#141619",
  });
  // 4. PINTU KELUAR (lower-right)
  drawWallBox(roomY + 900, 125, "PINTU KELUAR", "Sisi kanan bawah", {
    bg: "#f3f4f6",
    border: "#4b5563",
    text: "#141619",
  });
  // 5. MEJA — Merchandise (bottom-right)
  drawWallBox(roomY + roomH - 220, 196, "MEJA", "Merchandise", {
    bg: "#fafaf8",
    border: "#4b5563",
    text: "#141619",
  });

  // Top Stage (PANGGUNG · 2 Kursi Speaker) + 6 VIP Front Chairs
  const stageW = 940;
  const stageX = interiorX + (interiorW - stageW) / 2;
  const stageY = roomY + 24;
  const stageH = 100;

  drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 14);
  ctx.fillStyle = "#f3f4f6";
  ctx.fill();
  ctx.strokeStyle = "#374151";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#141619";
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("PANGGUNG · 2 Kursi Speaker", stageX + stageW / 2, stageY + 34);

  const spkW = 128;
  const spkGap = 28;
  const spkStartX = stageX + (stageW - (2 * spkW + spkGap)) / 2;
  ["Speaker 1", "Speaker 2"].forEach((lbl, k) => {
    const ex = spkStartX + k * (spkW + spkGap);
    drawRoundedRect(ctx, ex, stageY + 48, spkW, 36, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#9ca3af";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#374151";
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText(lbl, ex + spkW / 2, stageY + 71);
  });

  // 6 VIP chairs below stage
  const vipW = 148;
  const vipGap = 14;
  const vipTotalW = VIP_FRONT_ROW.length * vipW + (VIP_FRONT_ROW.length - 1) * vipGap;
  const vipStartX = interiorX + (interiorW - vipTotalW) / 2;
  const vipY = stageY + stageH + 14;
  VIP_FRONT_ROW.forEach((vip, i) => {
    const vx = vipStartX + i * (vipW + vipGap);
    drawRoundedRect(ctx, vx, vipY, vipW, 42, 8);
    ctx.fillStyle = "#fafaf8";
    ctx.fill();
    ctx.strokeStyle = "#d1d5db";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#141619";
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(vip.name, vx + vipW / 2, vipY + (vip.role ? 18 : 26));
    if (vip.role) {
      ctx.fillStyle = "#6b7280";
      ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(vip.role, vx + vipW / 2, vipY + 35);
    }
  });
  ctx.textAlign = "left";

  // 2x2 Proportional Blocks Grid: Left (A, C = 9 cols) vs Right (B, D = 12 cols)
  const gridTopY = vipY + 62;
  const bottomBarH = 104;
  const gridBottomY = roomY + roomH - bottomBarH - 18;
  const gridAvailH = gridBottomY - gridTopY;

  const blockGapX = 44;
  const blockGapY = 26;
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
    ctx.strokeStyle = isRight ? "rgba(219, 39, 119, 0.38)" : "rgba(37, 99, 235, 0.38)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Block header
    const blockCap = dim.rows * dim.seatsPerRow;
    const occupiedInSec = seats.filter((s) => s.section === section).length;
    ctx.fillStyle = isRight ? "#9d174d" : "#1e40af";
    ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `Blok ${section} (${blockCap} Kursi · ${dim.seatsPerRow}×${dim.rows})`,
      bx + 18,
      by + 30
    );
    ctx.textAlign = "right";
    ctx.fillStyle = "#4b5563";
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(`${occupiedInSec}/${blockCap} terisi`, bx + bw - 18, by + 29);
    ctx.textAlign = "left";

    // Seat grid inside block
    const padX = 14;
    const labelW = 26;
    const colHeaderH = 18;
    const seatsStartX = bx + padX + labelW;
    const seatsStartY = by + 44 + colHeaderH;
    const seatsAreaW = bw - padX * 2 - labelW;
    const seatsAreaH = blockH - (seatsStartY - by) - 14;

    const cellGapX = 5;
    const cellGapY = 6;
    const cellW = (seatsAreaW - (dim.seatsPerRow - 1) * cellGapX) / dim.seatsPerRow;
    const cellH = (seatsAreaH - (dim.rows - 1) * cellGapY) / dim.rows;

    // Column headers K1..Kn
    ctx.textAlign = "center";
    ctx.fillStyle = "#6b7280";
    ctx.font = '500 12px "JetBrains Mono", monospace';
    for (let s = 0; s < dim.seatsPerRow; s++) {
      ctx.fillText(`K${s + 1}`, seatsStartX + s * (cellW + cellGapX) + cellW / 2, by + 54);
    }
    ctx.textAlign = "left";

    // Rows B1..Bm
    for (let r = 0; r < dim.rows; r++) {
      const cy = seatsStartY + r * (cellH + cellGapY);
      ctx.fillStyle = "#6b7280";
      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillText(`B${r + 1}`, bx + padX, cy + cellH / 2 + 4);

      for (let s = 0; s < dim.seatsPerRow; s++) {
        const cx = seatsStartX + s * (cellW + cellGapX);
        const code = formatSeatCode(section, r + 1, s + 1);
        const occ = seatByCode.get(code);

        ctx.save();
        drawRoundedRect(ctx, cx, cy, cellW, cellH, 8);
        ctx.fillStyle = occ
          ? occ.kategori === "umum"
            ? "#fef3c7"
            : "#ffffff"
          : "rgba(255,255,255,0.68)";
        ctx.fill();
        ctx.strokeStyle = occ ? "#9ca3af" : "rgba(20,22,25,0.14)";
        ctx.lineWidth = occ ? 1.4 : 1;
        ctx.stroke();

        if (occ) {
          const compStyle = getCompletenessCanvasColors(
            occ.kategori,
            occ.hadirTim,
            occ.totalTim
          );
          ctx.fillStyle = compStyle.bar;
          ctx.fillRect(cx + 1, cy + 4, 4, cellH - 8);

          // Coord badge (top-left)
          ctx.fillStyle = "#6b7280";
          ctx.font = '500 10px "JetBrains Mono", monospace';
          ctx.fillText(`${r + 1}-${s + 1}`, cx + 9, cy + 15);

          // Completeness pill (top-right)
          const badgeW = compStyle.badge.length > 2 ? 28 : 18;
          drawRoundedRect(ctx, cx + cellW - badgeW - 4, cy + 4, badgeW, 14, 4);
          ctx.fillStyle = compStyle.bg;
          ctx.fill();
          ctx.textAlign = "center";
          ctx.fillStyle = compStyle.ink;
          ctx.font = '600 9.5px "JetBrains Mono", monospace';
          ctx.fillText(compStyle.badge, cx + cellW - badgeW / 2 - 4, cy + 14.5);
          ctx.textAlign = "left";

          // Member Name
          ctx.fillStyle = "#141619";
          ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(fitText(ctx, occ.nama, cellW - 14), cx + 9, cy + Math.min(38, cellH * 0.52));

          // Team Name
          ctx.fillStyle = "#4b5563";
          ctx.font = '400 11px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(
            fitText(ctx, occ.namaTim, cellW - 14),
            cx + 9,
            cy + Math.min(58, cellH * 0.78)
          );
        } else {
          ctx.fillStyle = "#9ca3af";
          ctx.font = '400 11px "JetBrains Mono", monospace';
          ctx.fillText(`${r + 1}-${s + 1}`, cx + 8, cy + 17);
        }

        ctx.restore();
      }
    }
  });

  // Bottom Area: Operator (left) + Area Belakang (center) + Banner TTD Peserta (right)
  const bottomY = roomY + roomH - bottomBarH;
  ctx.beginPath();
  ctx.moveTo(interiorX, bottomY);
  ctx.lineTo(interiorX + interiorW, bottomY);
  ctx.strokeStyle = "rgba(20, 22, 25, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Operator box
  drawRoundedRect(ctx, interiorX, bottomY + 20, 230, 62, 12);
  ctx.fillStyle = "#f3f4f6";
  ctx.fill();
  ctx.strokeStyle = "#4b5563";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#141619";
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("OPERATOR", interiorX + 20, bottomY + 48);
  ctx.fillStyle = "#6b7280";
  ctx.font = '400 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("Pojok kiri belakang", interiorX + 20, bottomY + 68);

  // Area Belakang label
  ctx.textAlign = "center";
  ctx.fillStyle = "#6b7280";
  ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("AREA BELAKANG / SPACE KOSONG", interiorX + interiorW / 2 - 40, bottomY + 56);

  // Banner TTD Peserta (bottom-right inside interior)
  const bannerW = 300;
  const bannerX = interiorX + interiorW - bannerW;
  ctx.save();
  drawRoundedRect(ctx, bannerX, bottomY + 20, bannerW, 62, 12);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = "#4b5563";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#141619";
  ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("BANNER TTD PESERTA", bannerX + bannerW / 2, bottomY + 56);
  ctx.textAlign = "left";

  // Footer Legend
  const legendY = H - 42;
  let lx = 64;
  const drawLegendPill = (text: string, bg: string, ink: string, desc: string) => {
    drawRoundedRect(ctx, lx, legendY - 16, 40, 22, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = ink;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(text, lx + 20, legendY - 1);
    ctx.textAlign = "left";
    ctx.fillStyle = "#141619";
    ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(desc, lx + 48, legendY);
    lx += 48 + ctx.measureText(desc).width + 26;
  };

  drawLegendPill("3/3", "#dcfce7", "#166534", "Tim lengkap (3/3 & 4/4)");
  drawLegendPill("2/3", "#fef3c7", "#92400e", "Hadir 2 orang");
  drawLegendPill("1/3", "#fee2e2", "#991b1b", "Hadir 1 orang");
  drawLegendPill("U", "#ffedd5", "#9a3412", "Umum");

  const dateTag = new Date().toISOString().slice(0, 10);
  await triggerCanvasDownload(canvas, `denah-kursi-gdgoc-tup-${dateTag}.png`);
}

/**
 * Exports a single block (e.g. Blok A 9x5 or Blok B 12x4) as a high-resolution poster PNG.
 */
export async function exportSingleBlockPng(
  config: EventConfig,
  seats: PublicSeat[],
  section: string
): Promise<void> {
  const { sections, layoutArrangement } = config;
  const dim = getSectionDimensions(config, section);
  const W = Math.max(1800, dim.seatsPerRow * 170 + 180);
  const H = Math.max(1080, dim.rows * 155 + 320);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak didukung di browser ini.");

  const seatByCode = new Map<string, PublicSeat>();
  for (const s of seats) seatByCode.set(s.kode, s);

  const secIdx = Math.max(0, sections.indexOf(section));
  const isRightWing = layoutArrangement === "grid2x2" ? secIdx % 2 === 1 : secIdx >= 2;
  const blockCap = dim.rows * dim.seatsPerRow;
  const occupiedCount = seats.filter((s) => s.section === section).length;

  ctx.fillStyle = "#fafaf8";
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = "#141619";
  ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Blok ${section} (${dim.seatsPerRow}×${dim.rows}) · ${config.eventName}`, 56, 68);

  ctx.fillStyle = "#4b5563";
  ctx.font = '400 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${config.venueName} · ${occupiedCount}/${blockCap} kursi terisi`,
    56,
    102
  );

  // Stage direction banner
  drawRoundedRect(ctx, 56, 126, W - 112, 52, 12);
  ctx.fillStyle = "#f3f4f6";
  ctx.fill();
  ctx.strokeStyle = "#374151";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#141619";
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText("↑ ARAH PANGGUNG (Baris 1 paling depan · Kursi 1 paling kiri)", W / 2, 158);
  ctx.textAlign = "left";

  // Main block container
  const boxX = 56;
  const boxY = 198;
  const boxW = W - 112;
  const boxH = H - 270;

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18);
  ctx.fillStyle = isRightWing ? "rgba(252, 231, 243, 0.4)" : "rgba(219, 234, 254, 0.4)";
  ctx.fill();
  ctx.strokeStyle = isRightWing ? "rgba(219, 39, 119, 0.4)" : "rgba(37, 99, 235, 0.4)";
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
  ctx.fillStyle = "#4b5563";
  ctx.font = '600 15px "JetBrains Mono", monospace';
  for (let s = 0; s < dim.seatsPerRow; s++) {
    ctx.fillText(`K${s + 1}`, startX + s * (cellW + gapX) + cellW / 2, boxY + 30);
  }
  ctx.textAlign = "left";

  for (let r = 0; r < dim.rows; r++) {
    const cy = startY + r * (cellH + gapY);
    ctx.fillStyle = "#374151";
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText(`B${r + 1}`, boxX + padX, cy + cellH / 2 + 6);

    for (let s = 0; s < dim.seatsPerRow; s++) {
      const cx = startX + s * (cellW + gapX);
      const code = formatSeatCode(section, r + 1, s + 1);
      const occ = seatByCode.get(code);

      drawRoundedRect(ctx, cx, cy, cellW, cellH, 12);
      ctx.fillStyle = occ
        ? occ.kategori === "umum"
          ? "#fef3c7"
          : "#ffffff"
        : "rgba(255,255,255,0.7)";
      ctx.fill();
      ctx.strokeStyle = occ ? "#6b7280" : "rgba(20,22,25,0.16)";
      ctx.lineWidth = occ ? 1.8 : 1.2;
      ctx.stroke();

      if (occ) {
        const compStyle = getCompletenessCanvasColors(
          occ.kategori,
          occ.hadirTim,
          occ.totalTim
        );
        ctx.fillStyle = compStyle.bar;
        ctx.fillRect(cx + 2, cy + 8, 6, cellH - 16);

        ctx.fillStyle = "#6b7280";
        ctx.font = '600 12px "JetBrains Mono", monospace';
        ctx.fillText(code, cx + 14, cy + 24);

        const badgeW = compStyle.badge.length > 2 ? 38 : 24;
        drawRoundedRect(ctx, cx + cellW - badgeW - 8, cy + 9, badgeW, 19, 6);
        ctx.fillStyle = compStyle.bg;
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = compStyle.ink;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(compStyle.badge, cx + cellW - badgeW / 2 - 8, cy + 22);
        ctx.textAlign = "left";

        ctx.fillStyle = "#141619";
        ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(fitText(ctx, occ.nama, cellW - 20), cx + 14, cy + cellH * 0.56);

        ctx.fillStyle = "#4b5563";
        ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(fitText(ctx, occ.namaTim, cellW - 20), cx + 14, cy + cellH * 0.78);
      } else {
        ctx.fillStyle = "#9ca3af";
        ctx.font = '500 13px "JetBrains Mono", monospace';
        ctx.fillText(code, cx + 12, cy + 26);
        ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText("Kosong", cx + 12, cy + 52);
      }
    }
  }

  // Footer
  ctx.fillStyle = "#6b7280";
  ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `GDGoC TUP · ${config.venueName} · Update ${formatShortTimestamp(
      config.publishedAt ?? config.updatedAt
    )}`,
    56,
    H - 26
  );

  const dateTag = new Date().toISOString().slice(0, 10);
  await triggerCanvasDownload(canvas, `denah-blok-${section.toLowerCase()}-gdgoc-tup-${dateTag}.png`);
}
