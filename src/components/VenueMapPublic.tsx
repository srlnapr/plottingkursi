"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ClipboardCheck,
  DoorOpen,
  ImageDown,
  LayoutGrid,
  List,
  Mic,
  Monitor,
  PenTool,
  ShoppingBag,
  Store,
} from "lucide-react";
import { EventConfig, PublicSeat } from "@/lib/types";
import {
  formatSeatCode,
  getSectionDimensions,
  getTeamCompleteness,
  getTotalCapacity,
  TeamCompletenessKind,
} from "@/lib/seat-algorithm";

export type CompletenessFilter = "ALL" | "COMPLETE" | "TWO" | "ONE" | "UMUM";

const VIP_FRONT_ROW = [
  { name: "Acha", role: "Lead" },
  { name: "Nadira", role: "Speaker" },
  { name: "Pak Hanu", role: "" },
  { name: "Sirvanda", role: "" },
  { name: "Pak Abed", role: "" },
  { name: "Pak Yudha", role: "" },
] as const;

function getCompletenessBadgeColors(kind: TeamCompletenessKind): {
  bg: string;
  ink: string;
  dot: string;
} {
  switch (kind) {
    case "complete":
      return { bg: "#dcfce7", ink: "#166534", dot: "#16a34a" };
    case "partial_2":
    case "partial_other":
      return { bg: "#fef3c7", ink: "#92400e", dot: "#d97706" };
    case "solo_1":
      return { bg: "#fee2e2", ink: "#991b1b", dot: "#dc2626" };
    case "umum":
      return { bg: "#ffedd5", ink: "#9a3412", dot: "#ea580c" };
  }
}

export function matchesCompletenessFilter(
  seat: PublicSeat | undefined,
  filter: CompletenessFilter
): boolean {
  if (filter === "ALL") return true;
  if (!seat) return false;
  const { kind } = getTeamCompleteness(seat.kategori, seat.hadirTim, seat.totalTim);
  if (filter === "COMPLETE") return kind === "complete";
  if (filter === "TWO") return kind === "partial_2" || kind === "partial_other";
  if (filter === "ONE") return kind === "solo_1";
  if (filter === "UMUM") return kind === "umum";
  return true;
}

function getBlockZoneStyle(sectionIndex: number, isGrid2x2: boolean) {
  const isRightWing = isGrid2x2 ? sectionIndex % 2 === 1 : sectionIndex >= 2;
  if (isRightWing) {
    return {
      frameBg: "rgba(252, 231, 243, 0.42)",
      frameBorder: "rgba(219, 39, 119, 0.28)",
      badgeBg: "#fce7f3",
      badgeInk: "#9d174d",
    };
  }
  return {
    frameBg: "rgba(219, 234, 254, 0.42)",
    frameBorder: "rgba(37, 99, 235, 0.28)",
    badgeBg: "#dbeafe",
    badgeInk: "#1e40af",
  };
}

function shortFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? fullName;
  return first.length > 9 ? `${first.slice(0, 8)}.` : first;
}

interface VenueMapPublicProps {
  config: EventConfig;
  seats: PublicSeat[];
  /** Primary highlighted seat code (selected member) */
  selectedSeatCode: string | null;
  /** Teammate seat codes (secondary highlight) */
  teammateSeatCodes: Set<string>;
  /** Active team completeness filter */
  completenessFilter: CompletenessFilter;
  /** Click callback when Core Team / LO taps any occupied seat */
  onSelectSeat: (seat: PublicSeat) => void;
  /** Optional per-block PNG export handler */
  onExportBlockPng?: (section: string, mode?: "full" | "team_only") => void;
}

export function VenueMapPublic({
  config,
  seats,
  selectedSeatCode,
  teammateSeatCodes,
  completenessFilter,
  onSelectSeat,
  onExportBlockPng,
}: VenueMapPublicProps) {
  const { sections, layoutArrangement } = config;
  const isGrid2x2 = layoutArrangement === "grid2x2";
  const totalCapacity = getTotalCapacity(config);

  const seatByCode = useMemo(() => {
    const map = new Map<string, PublicSeat>();
    for (const s of seats) {
      map.set(s.kode, s);
    }
    return map;
  }, [seats]);

  const matchesActiveFilters = (seat: PublicSeat | undefined): boolean => {
    return matchesCompletenessFilter(seat, completenessFilter);
  };
  const hasAnyFilter = completenessFilter !== "ALL";

  const highlightedSection = useMemo(() => {
    if (selectedSeatCode) {
      const sec = selectedSeatCode.split("-")[0];
      if (sections.includes(sec)) return sec;
    }
    for (const code of teammateSeatCodes) {
      const sec = code.split("-")[0];
      if (sections.includes(sec)) return sec;
    }
    return sections[0] ?? "A";
  }, [selectedSeatCode, teammateSeatCodes, sections]);

  const [mobileSection, setMobileSection] = useState<string>(highlightedSection);
  const [mobileDisplayMode, setMobileDisplayMode] = useState<"grid" | "list">("grid");

  useEffect(() => {
    setMobileSection(highlightedSection);
  }, [highlightedSection]);

  // Compute proportional column template for 2x2 grid (e.g. 9fr vs 12fr)
  const leftCols = getSectionDimensions(config, sections[0] ?? "A").seatsPerRow;
  const rightCols = getSectionDimensions(config, sections[1] ?? "B").seatsPerRow;

  const renderSectionCard = (section: string, sectionIndex: number, compact = false) => {
    const dim = getSectionDimensions(config, section);
    const seatsPerBlock = dim.rows * dim.seatsPerRow;
    const hasSelected = selectedSeatCode?.startsWith(`${section}-`) ?? false;
    const hasTeammate = Array.from(teammateSeatCodes).some((c) => c.startsWith(`${section}-`));
    const zone = getBlockZoneStyle(sectionIndex, isGrid2x2);

    const occupiedInBlock = seats.filter((s) => s.section === section);
    const filteredInBlock = occupiedInBlock
      .filter((s) => matchesActiveFilters(s))
      .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.seat - b.seat));

    const mobileMinWidth = Math.max(360, dim.seatsPerRow * 64 + 28);

    return (
      <div
        key={section}
        className="rounded-xl border p-3 transition-colors"
        style={{
          backgroundColor: zone.frameBg,
          borderColor: hasSelected || hasTeammate ? "var(--accent)" : zone.frameBorder,
          borderWidth: hasSelected ? "2px" : "1.5px",
        }}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="font-mono-tabular inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-semibold"
              style={{
                backgroundColor: hasSelected ? "var(--accent)" : zone.badgeBg,
                color: hasSelected ? "#ffffff" : zone.badgeInk,
              }}
            >
              {section}
            </span>
            <span className="truncate text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              Blok {section}
            </span>
            <span className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
              ({occupiedInBlock.length}/{seatsPerBlock} · {dim.seatsPerRow}×{dim.rows})
            </span>
          </div>

          {compact ? (
            <div className="flex items-center gap-1.5">
              {onExportBlockPng && (
                <button
                  type="button"
                  onClick={() => onExportBlockPng(section)}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                  title={`Unduh PNG Blok ${section}`}
                >
                  <ImageDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                  PNG
                </button>
              )}
              <div
                className="inline-flex rounded-lg border p-0.5 text-[11px]"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
              >
                <button
                  type="button"
                  onClick={() => setMobileDisplayMode("grid")}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium"
                  style={{
                    backgroundColor: mobileDisplayMode === "grid" ? "var(--accent)" : "transparent",
                    color: mobileDisplayMode === "grid" ? "#ffffff" : "var(--text-secondary)",
                  }}
                >
                  <LayoutGrid className="h-3 w-3" strokeWidth={1.5} />
                  Denah
                </button>
                <button
                  type="button"
                  onClick={() => setMobileDisplayMode("list")}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium"
                  style={{
                    backgroundColor: mobileDisplayMode === "list" ? "var(--accent)" : "transparent",
                    color: mobileDisplayMode === "list" ? "#ffffff" : "var(--text-secondary)",
                  }}
                >
                  <List className="h-3 w-3" strokeWidth={1.5} />
                  Daftar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {hasSelected && (
                <span
                  className="font-mono-tabular shrink-0 text-xs font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  Kursi dipilih
                </span>
              )}
              {onExportBlockPng && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onExportBlockPng(section, "team_only")}
                    className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors hover:bg-white/90"
                    style={{
                      backgroundColor: "rgba(255,255,255,0.85)",
                      borderColor: "var(--accent)",
                      color: "var(--accent)",
                    }}
                    title={`Unduh poster PNG Blok ${section} (Nama Tim Saja)`}
                  >
                    <ImageDown className="h-3 w-3" strokeWidth={1.5} />
                    Tim
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportBlockPng(section, "full")}
                    className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors hover:bg-white/90"
                    style={{
                      backgroundColor: "rgba(255,255,255,0.75)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--text-secondary)",
                    }}
                    title={`Unduh poster PNG Blok ${section} (Nama + Tim)`}
                  >
                    <ImageDown className="h-3 w-3" strokeWidth={1.5} />
                    PNG
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mobile List View option for quick scanning */}
        {compact && mobileDisplayMode === "list" ? (
          <div
            className="divide-y rounded-lg border overflow-hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            {filteredInBlock.length === 0 ? (
              <p className="p-3 text-xs text-center" style={{ color: "var(--text-muted)" }}>
                Tidak ada peserta yang cocok di Blok {section}.
              </p>
            ) : (
              filteredInBlock.map((occ) => {
                const isSelected = selectedSeatCode === occ.kode;
                const isTeammate = !isSelected && teammateSeatCodes.has(occ.kode);
                const comp = getTeamCompleteness(occ.kategori, occ.hadirTim, occ.totalTim);
                const compColors = getCompletenessBadgeColors(comp.kind);
                return (
                  <button
                    key={occ.kode}
                    type="button"
                    onClick={() => onSelectSeat(occ)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? "var(--accent)"
                        : isTeammate
                        ? "var(--accent-soft)"
                        : "transparent",
                      color: isSelected ? "#ffffff" : "var(--text-primary)",
                    }}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{occ.nama}</p>
                      <p
                        className="truncate text-[11px]"
                        style={{
                          color: isSelected ? "rgba(255,255,255,0.85)" : "var(--text-muted)",
                        }}
                      >
                        {occ.namaTim}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="font-mono-tabular rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: isSelected ? "rgba(255,255,255,0.22)" : compColors.bg,
                          color: isSelected ? "#ffffff" : compColors.ink,
                        }}
                      >
                        {comp.shortBadge}
                      </span>
                      <span
                        className="font-mono-tabular rounded px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: isSelected ? "rgba(255,255,255,0.2)" : "var(--bg-subtle)",
                          color: isSelected ? "#ffffff" : "var(--text-primary)",
                        }}
                      >
                        {occ.kode}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        ) : (
          <div className={compact ? "overflow-x-auto -mx-1 px-1 pb-1" : ""}>
            <div style={compact ? { minWidth: `${mobileMinWidth}px` } : undefined}>
              {/* Column index header (1..dim.seatsPerRow) */}
              <div
                className="mb-1 grid items-center gap-[3px]"
                style={{
                  gridTemplateColumns: `16px repeat(${dim.seatsPerRow}, minmax(0, 1fr))`,
                }}
              >
                <span />
                {Array.from({ length: dim.seatsPerRow }, (_, i) => (
                  <span
                    key={i}
                    className="font-mono-tabular text-center text-[9.5px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {i + 1}
                  </span>
                ))}
              </div>

              {/* Seat rows (Row 1 closest to stage) */}
              <div className="flex flex-col gap-[3px]">
                {Array.from({ length: dim.rows }, (_, rIdx) => {
                  const rowNum = rIdx + 1;
                  return (
                    <div
                      key={rowNum}
                      className="grid items-stretch gap-[3px]"
                      style={{
                        gridTemplateColumns: `16px repeat(${dim.seatsPerRow}, minmax(0, 1fr))`,
                      }}
                    >
                      <span
                        className="font-mono-tabular flex items-center justify-end pr-0.5 text-[9.5px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        B{rowNum}
                      </span>

                      {Array.from({ length: dim.seatsPerRow }, (_, sIdx) => {
                        const seatNum = sIdx + 1;
                        const code = formatSeatCode(section, rowNum, seatNum);
                        const occupant = seatByCode.get(code);
                        const isSelected = selectedSeatCode === code;
                        const isTeammate = !isSelected && teammateSeatCodes.has(code);
                        const isFilterMatch = matchesActiveFilters(occupant);
                        const isDimmed =
                          hasAnyFilter && !isSelected && !isTeammate && !isFilterMatch;

                        const comp = occupant
                          ? getTeamCompleteness(
                              occupant.kategori,
                              occupant.hadirTim,
                              occupant.totalTim
                            )
                          : null;
                        const compColors = comp ? getCompletenessBadgeColors(comp.kind) : null;

                        let bg = "rgba(255, 255, 255, 0.72)";
                        let border = "var(--seat-empty-border)";
                        let ink = "var(--text-muted)";

                        if (isSelected) {
                          bg = "var(--accent)";
                          border = "var(--accent)";
                          ink = "#ffffff";
                        } else if (isTeammate) {
                          bg = "var(--accent-soft)";
                          border = "var(--accent)";
                          ink = "var(--accent-soft-ink)";
                        } else if (occupant) {
                          bg = occupant.kategori === "umum" ? "#fef3c7" : "var(--bg-surface)";
                          border =
                            hasAnyFilter && isFilterMatch
                              ? "var(--accent)"
                              : "var(--border-strong)";
                          ink = "var(--text-primary)";
                        }

                        return (
                          <button
                            key={code}
                            type="button"
                            disabled={!occupant}
                            onClick={() => {
                              if (occupant) onSelectSeat(occupant);
                            }}
                            title={
                              occupant
                                ? `${code} · ${occupant.nama} (${occupant.namaTim} · ${comp?.label ?? ""})`
                                : `${code} · Kosong`
                            }
                            aria-label={
                              occupant
                                ? `Kursi ${code}, ${occupant.nama}, tim ${occupant.namaTim}, ${comp?.label ?? ""}`
                                : `Kursi ${code} kosong`
                            }
                            className={`flex flex-col justify-between overflow-hidden rounded-lg border text-left transition-colors ${
                              compact ? "min-h-[48px] p-1" : "min-h-[54px] p-1"
                            } ${occupant ? "cursor-pointer hover:border-blue-600" : "cursor-default"}`}
                            style={{
                              backgroundColor: bg,
                              borderColor: border,
                              color: ink,
                              borderWidth: isSelected || isTeammate ? "1.5px" : "1px",
                              borderLeftWidth: occupant ? "3px" : "1px",
                              borderLeftColor: isSelected
                                ? "var(--accent)"
                                : occupant
                                ? compColors?.dot ?? "#6b7280"
                                : border,
                              opacity: isDimmed ? 0.25 : 1,
                            }}
                          >
                            <div className="flex items-center justify-between gap-0.5">
                              <span
                                className="font-mono-tabular text-[8.5px] leading-none"
                                style={{
                                  color: isSelected
                                    ? "rgba(255,255,255,0.85)"
                                    : "var(--text-muted)",
                                }}
                              >
                                {rowNum}-{seatNum}
                              </span>
                              {comp && compColors && (
                                <span
                                  className="font-mono-tabular rounded px-1 py-[1px] text-[8px] font-semibold leading-none"
                                  style={{
                                    backgroundColor: isSelected
                                      ? "rgba(255,255,255,0.22)"
                                      : compColors.bg,
                                    color: isSelected ? "#ffffff" : compColors.ink,
                                  }}
                                >
                                  {comp.kind === "umum" ? "U" : comp.shortBadge}
                                </span>
                              )}
                            </div>

                            {occupant ? (
                              <div className="mt-0.5 leading-tight">
                                <p className="truncate text-[10px] font-medium">
                                  {compact ? shortFirstName(occupant.nama) : occupant.nama}
                                </p>
                                <p
                                  className="truncate text-[8.5px]"
                                  style={{
                                    color: isSelected
                                      ? "rgba(255,255,255,0.82)"
                                      : "var(--text-muted)",
                                  }}
                                >
                                  {occupant.namaTim}
                                </p>
                              </div>
                            ) : (
                              <span
                                className="text-[9px]"
                                style={{ color: "var(--text-muted)" }}
                              >
                                —
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="mt-2 flex items-center justify-between text-[10px]" style={{ color: "var(--text-muted)" }}>
          <span>Baris 1 dekat panggung</span>
          <span>
            {compact ? "Geser kiri/kanan atau ketuk kursi" : "Ketuk kursi untuk lihat detail & teman setim"}
          </span>
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Denah kursi aula untuk Core Team" className="space-y-4">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3.5 w-3.5 rounded-sm"
              style={{ backgroundColor: "var(--accent)" }}
            />
            <span>Kursi dipilih</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3.5 w-3.5 rounded-sm border"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--accent)",
              }}
            />
            <span>Teman setim</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono-tabular rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-semibold text-[#166534]">
              3/3
            </span>
            <span>Tim lengkap (3/3 &amp; 4/4)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono-tabular rounded bg-[#fef3c7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400e]">
              2/3
            </span>
            <span>Hadir 2 orang</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono-tabular rounded bg-[#fee2e2] px-1.5 py-0.5 text-[10px] font-semibold text-[#991b1b]">
              1/3
            </span>
            <span>Hadir 1 orang</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono-tabular rounded bg-[#ffedd5] px-1.5 py-0.5 text-[10px] font-semibold text-[#9a3412]">
              U
            </span>
            <span>Umum</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-3.5 w-3.5 rounded-sm border"
              style={{
                backgroundColor: "var(--seat-empty-bg)",
                borderColor: "var(--seat-empty-border)",
              }}
            />
            <span>Kosong</span>
          </div>
        </div>
        <span className="font-mono-tabular text-xs" style={{ color: "var(--text-muted)" }}>
          {seats.length} / {totalCapacity} kursi terisi
        </span>
      </div>

      {/* MOBILE VIEW: Architectural 2x2 Room Minimap + Focused Single Block */}
      <div className="lg:hidden space-y-3">
        {/* Outside registration table badge (top-right before Pintu Masuk) */}
        <div className="flex justify-end pr-2">
          <div
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-950"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-amber-700" strokeWidth={1.5} />
            <span>Registrasi Ulang Member (di luar Pintu Masuk)</span>
          </div>
        </div>

        <div
          className="rounded-2xl border-2 p-3 space-y-2.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
              Denah {config.venueName}
            </span>
            <span style={{ color: "var(--text-muted)" }}>Ketuk blok untuk fokus</span>
          </div>

          {/* Top wall: Panggung (2 Kursi Speaker) + Pintu Masuk (top-right!) */}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div
              className="rounded-lg border px-2 py-1.5 text-center"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-strong)",
              }}
            >
              <p className="text-[11px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Panggung (2 Kursi Speaker)
              </p>
              <p className="text-[9.5px]" style={{ color: "var(--text-muted)" }}>
                Acha · Nadira · Pak Hanu · Sirvanda · Pak Abed · Pak Yudha
              </p>
            </div>
            <div
              className="flex flex-col items-center justify-center rounded-lg border-2 px-2 py-1 text-[10px] font-semibold"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--accent)",
                color: "var(--accent-soft-ink)",
              }}
            >
              <DoorOpen className="h-3.5 w-3.5 mb-0.5" strokeWidth={1.5} />
              <span>Masuk</span>
            </div>
          </div>

          {/* Middle: 2x2 proportional blocks + right wall strip */}
          <div className="grid grid-cols-[1fr_64px] gap-2">
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: isGrid2x2
                  ? `${leftCols}fr ${rightCols}fr`
                  : `repeat(${Math.min(4, sections.length)}, minmax(0, 1fr))`,
              }}
            >
              {sections.map((sec, idx) => {
                const dim = getSectionDimensions(config, sec);
                const isActive = mobileSection === sec;
                const hasSelected = selectedSeatCode?.startsWith(`${sec}-`) ?? false;
                const hasTeammate = Array.from(teammateSeatCodes).some((c) => c.startsWith(`${sec}-`));
                const zone = getBlockZoneStyle(idx, isGrid2x2);
                const countInSec = seats.filter(
                  (s) => s.section === sec && matchesActiveFilters(s)
                ).length;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setMobileSection(sec)}
                    className="flex flex-col items-center justify-center rounded-lg border py-2.5 px-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: isActive
                        ? "var(--accent)"
                        : hasSelected || hasTeammate
                        ? "var(--accent-soft)"
                        : zone.frameBg,
                      borderColor:
                        isActive || hasSelected || hasTeammate ? "var(--accent)" : zone.frameBorder,
                      color: isActive
                        ? "#ffffff"
                        : hasSelected || hasTeammate
                        ? "var(--accent-soft-ink)"
                        : "var(--text-primary)",
                    }}
                  >
                    <span className="font-mono-tabular font-semibold">Blok {sec}</span>
                    <span className="mt-0.5 font-mono-tabular text-[10px] opacity-85">
                      {dim.seatsPerRow}×{dim.rows} · {countInSec} org
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right wall landmarks */}
            <div className="flex flex-col justify-between gap-1 text-[8.5px] leading-tight text-center" style={{ color: "var(--text-secondary)" }}>
              <div className="rounded border px-1 py-1" style={{ borderColor: "var(--border-hairline)" }}>
                <strong>Stand 1</strong>
                <div>Inxora</div>
              </div>
              <div className="rounded border px-1 py-1" style={{ borderColor: "var(--border-hairline)" }}>
                <strong>Stand 2</strong>
                <div>Pak Yudha</div>
              </div>
              <div className="rounded border px-1 py-1 font-semibold" style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border-strong)" }}>
                Pintu Keluar
              </div>
            </div>
          </div>

          {/* Bottom wall: Operator + Area Belakang + Banner TTD + Merchandise */}
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-1.5 text-[9.5px]">
            <div
              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium"
              style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
            >
              <Monitor className="h-3 w-3" strokeWidth={1.5} />
              Operator
            </div>
            <div className="text-center truncate" style={{ color: "var(--text-muted)" }}>
              Banner TTD Peserta
            </div>
            <div
              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              <ShoppingBag className="h-3 w-3" strokeWidth={1.5} />
              Merch
            </div>
          </div>
        </div>

        {/* Focused single block detail with names on mobile */}
        {renderSectionCard(
          mobileSection,
          Math.max(0, sections.indexOf(mobileSection)),
          true
        )}
      </div>

      {/* DESKTOP VIEW: Full Architectural Room Floorplan matching Updated Event Diagram */}
      <div className="hidden lg:block space-y-2.5">
        {/* Exterior Top-Right: Registrasi Ulang Member */}
        <div className="flex justify-end pr-24">
          <div className="flex flex-col items-center rounded-xl border border-amber-300 bg-amber-50 px-5 py-2 text-center">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
              <ClipboardCheck className="h-4 w-4 text-amber-700" strokeWidth={1.5} />
              <span>Registrasi Ulang Member</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="inline-block h-3.5 w-10 rounded border border-amber-400 bg-amber-100" />
              <span className="inline-block h-3.5 w-10 rounded border border-amber-400 bg-amber-100" />
            </div>
          </div>
        </div>

        {/* Room Perimeter Frame (fits 100% cleanly on desktop with proportional 9:12 blocks and zero scrollbars) */}
        <div
          className="rounded-2xl border-2 p-3.5 xl:p-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div className="grid grid-cols-[1fr_84px] gap-3">
            {/* Main hall area */}
            <div className="flex flex-col gap-5">
              {/* Top: Panggung (2 Kursi Speaker) + 6 VIP Front Chairs */}
              <div className="flex flex-col items-center gap-2.5">
                <div
                  className="w-full max-w-2xl rounded-xl border-2 px-4 py-3 text-center"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-strong)",
                  }}
                >
                  <p className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                    Panggung · {config.venueName}
                  </p>
                  <p className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                    2 Kursi Speaker
                  </p>
                  <div className="mt-2 flex items-center justify-center gap-3">
                    {["Speaker 1", "Speaker 2"].map((lbl) => (
                      <span
                        key={lbl}
                        className="font-mono-tabular inline-flex h-6 items-center justify-center rounded border px-3 text-[10px]"
                        style={{
                          backgroundColor: "var(--bg-surface)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 6 VIP chairs right below stage */}
                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {VIP_FRONT_ROW.map((vip) => (
                    <span
                      key={vip.name}
                      className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1"
                      style={{
                        backgroundColor: "var(--bg-page)",
                        borderColor: "var(--border-hairline)",
                      }}
                    >
                      <Mic className="h-3 w-3 shrink-0" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                      <strong className="font-medium" style={{ color: "var(--text-primary)" }}>
                        {vip.name}
                      </strong>
                      {vip.role && (
                        <span style={{ color: "var(--text-muted)" }}>({vip.role})</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              {/* 2x2 Proportional Blocks Grid: Blok A (9x5) | Blok B (12x4) over Blok C (9x5) | Blok D (12x4) */}
              <div
                className="grid gap-x-3.5 gap-y-4"
                style={{
                  gridTemplateColumns: isGrid2x2
                    ? `${leftCols}fr ${rightCols}fr`
                    : "repeat(2, minmax(0, 1fr))",
                }}
              >
                {sections.map((sec, idx) => renderSectionCard(sec, idx, false))}
              </div>

              {/* Bottom perimeter: Operator (left) + Area Belakang + Banner TTD Peserta (right) */}
              <div
                className="grid grid-cols-[170px_1fr_210px] items-center gap-4 border-t pt-4"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div
                  className="flex items-center gap-2 rounded-xl border px-3 py-2.5"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-strong)",
                  }}
                >
                  <Monitor className="h-4 w-4 shrink-0" strokeWidth={1.5} style={{ color: "var(--text-secondary)" }} />
                  <div>
                    <p className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
                      Operator
                    </p>
                    <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      Pojok kiri belakang
                    </p>
                  </div>
                </div>

                <div className="text-center text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                  Area Belakang / Space Kosong
                </div>

                <div
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2.5 text-xs font-semibold"
                  style={{
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                >
                  <PenTool className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>Banner TTD Peserta</span>
                </div>
              </div>
            </div>

            {/* Right perimeter wall: Pintu Masuk (top) -> Stand 1 Inxora -> Stand 2 Pak Yudha -> Pintu Keluar -> Meja Merchandise (bottom) */}
            <div
              className="flex flex-col justify-between gap-3 border-l pl-3.5 text-center"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              {/* Top-right: Pintu Masuk */}
              <div
                className="flex flex-col items-center justify-center rounded-xl border-2 px-2 py-3"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  borderColor: "var(--accent)",
                  color: "var(--accent-soft-ink)",
                }}
              >
                <DoorOpen className="h-4 w-4" strokeWidth={1.5} />
                <span className="mt-1 text-[11px] font-semibold leading-tight">
                  Pintu Masuk
                </span>
              </div>

              {/* Stand 1: Inxora */}
              <div
                className="flex flex-1 max-h-28 flex-col items-center justify-center rounded-xl border px-2 py-3"
                style={{
                  backgroundColor: "var(--bg-page)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                <Store className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                <span className="mt-1 text-[11px] font-semibold">Stand 1</span>
                <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                  Inxora
                </span>
              </div>

              {/* Stand 2: Penelitian Pak Yudha */}
              <div
                className="flex flex-1 max-h-28 flex-col items-center justify-center rounded-xl border px-2 py-3"
                style={{
                  backgroundColor: "var(--bg-page)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                <Store className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                <span className="mt-1 text-[11px] font-semibold">Stand 2</span>
                <span className="text-[9.5px] leading-tight" style={{ color: "var(--text-muted)" }}>
                  Penelitian Pak Yudha
                </span>
              </div>

              {/* Pintu Keluar */}
              <div
                className="flex flex-col items-center justify-center rounded-xl border px-2 py-3"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-strong)",
                }}
              >
                <DoorOpen className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-primary)" }} />
                <span className="mt-1 text-[11px] font-semibold leading-tight" style={{ color: "var(--text-primary)" }}>
                  Pintu Keluar
                </span>
              </div>

              {/* Bottom-right: Meja Merchandise */}
              <div
                className="flex flex-col items-center justify-center rounded-xl border px-2 py-3"
                style={{
                  backgroundColor: "var(--bg-page)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                <ShoppingBag className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                <span className="mt-1 text-[11px] font-semibold">Meja</span>
                <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                  Merchandise
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
