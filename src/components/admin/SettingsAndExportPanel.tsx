"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Download,
  History,
  ImageDown,
  Printer,
  RotateCcw,
  Save,
  Settings2,
} from "lucide-react";
import { AuditLog, EventConfig, Member, PublicSeat, SeatVersion, SectionLayoutConfig, Team } from "@/lib/types";
import { buildPublicSeatsMap, getSectionDimensions, getTotalCapacity } from "@/lib/seat-algorithm";
import { exportSeatingCsv } from "@/lib/csv";
import { exportFullVenuePng, ExportPngMode, exportSingleBlockPng } from "@/lib/export-png";

interface SettingsAndExportPanelProps {
  config: EventConfig;
  teams: Team[];
  members: Member[];
  versions: SeatVersion[];
  auditLogs: AuditLog[];
  isDemoMode: boolean;
  onSaveConfig: (nextConfig: EventConfig) => Promise<void>;
  onRollbackVersion: (version: SeatVersion) => Promise<void>;
  onOpenPrintView: () => void;
  onResetDemo?: () => Promise<void>;
}

function formatDateTime(iso: string): string {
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

export function SettingsAndExportPanel({
  config,
  teams,
  members,
  versions,
  auditLogs,
  isDemoMode,
  onSaveConfig,
  onRollbackVersion,
  onOpenPrintView,
  onResetDemo,
}: SettingsAndExportPanelProps) {
  const [eventName, setEventName] = useState(config.eventName);
  const [venueName, setVenueName] = useState(config.venueName);
  const [eventDate, setEventDate] = useState(config.eventDate);
  const [sectionsText, setSectionsText] = useState(config.sections.join(", "));
  const [rowsPerSection, setRowsPerSection] = useState(config.rowsPerSection);
  const [seatsPerRow, setSeatsPerRow] = useState(config.seatsPerRow);
  const [sectionConfigs, setSectionConfigs] = useState<Record<string, SectionLayoutConfig>>(() => {
    const initial: Record<string, SectionLayoutConfig> = {};
    for (const sec of config.sections) {
      initial[sec] = { ...getSectionDimensions(config, sec) };
    }
    return initial;
  });
  const [layoutArrangement, setLayoutArrangement] = useState(config.layoutArrangement);
  const [saving, setSaving] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [blockPngMode, setBlockPngMode] = useState<ExportPngMode>("team_only");
  const [copiedTeamNo, setCopiedTeamNo] = useState<number | null>(null);

  const buildCurrentPublicSeats = (): PublicSeat[] => {
    return Object.values(buildPublicSeatsMap(members, teams));
  };

  const handleExportCsv = () => {
    const seats = buildCurrentPublicSeats();
    const csv = exportSeatingCsv(seats, teams);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `denah-kursi-gdgoc-tup-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportFullPng = async (mode: ExportPngMode = "full") => {
    setExportingPng(true);
    try {
      await exportFullVenuePng({ config, seats: buildCurrentPublicSeats(), mode });
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportBlockPng = async (section: string) => {
    setExportingPng(true);
    try {
      await exportSingleBlockPng(config, buildCurrentPublicSeats(), section, blockPngMode);
    } finally {
      setExportingPng(false);
    }
  };

  const handleConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedSections = sectionsText
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (parsedSections.length === 0) return;

    setSaving(true);
    try {
      const nextSectionConfigs: Record<string, SectionLayoutConfig> = {};
      for (const sec of parsedSections) {
        const cur = sectionConfigs[sec];
        nextSectionConfigs[sec] = {
          rows: Math.max(1, Math.min(30, Number(cur?.rows) || Number(rowsPerSection) || 5)),
          seatsPerRow: Math.max(
            1,
            Math.min(20, Number(cur?.seatsPerRow) || Number(seatsPerRow) || 9)
          ),
        };
      }
      await onSaveConfig({
        ...config,
        eventName: eventName.trim() || config.eventName,
        venueName: venueName.trim() || config.venueName,
        eventDate: eventDate.trim() || config.eventDate,
        sections: parsedSections,
        rowsPerSection: Math.max(1, Math.min(30, Number(rowsPerSection) || 5)),
        seatsPerRow: Math.max(1, Math.min(20, Number(seatsPerRow) || 9)),
        sectionConfigs: nextSectionConfigs,
        layoutArrangement,
      });
    } finally {
      setSaving(false);
    }
  };

  const seatedTeams = teams.filter((t) =>
    members.some((m) => m.noTim === t.no && Boolean(m.kursi))
  );

  return (
    <div className="space-y-6">
      {/* Export & Print cards */}
      <section className="grid gap-4 md:grid-cols-2">
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            Ekspor PNG, CSV &amp; Cetak per Blok
          </h2>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Unduh denah resolusi tinggi dalam format <strong>PNG</strong> (lengkap 1 aula atau per
            blok agar jelas dibagikan di grup WA), ekspor <strong>CSV</strong>, atau cetak A4 per
            blok.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => handleExportFullPng("team_only")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium text-white disabled:opacity-50"
              style={{ backgroundColor: "var(--accent)" }}
            >
              <ImageDown className="h-4 w-4" strokeWidth={1.5} />
              {exportingPng ? "Membuat PNG..." : "PNG Nama Tim Saja (HD)"}
            </button>
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => handleExportFullPng("full")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium disabled:opacity-50"
              style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
            >
              <ImageDown className="h-4 w-4" strokeWidth={1.5} />
              {exportingPng ? "Membuat PNG..." : "PNG Lengkap (Nama + Tim)"}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              <Download className="h-4 w-4" strokeWidth={1.5} />
              Unduh CSV
            </button>
            <button
              type="button"
              onClick={onOpenPrintView}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              <Printer className="h-4 w-4" strokeWidth={1.5} />
              Cetak A4
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t pt-3" style={{ borderColor: "var(--border-hairline)" }}>
            <span className="text-[11px] font-medium mr-1" style={{ color: "var(--text-muted)" }}>
              PNG per Blok:
            </span>
            <select
              value={blockPngMode}
              onChange={(e) => setBlockPngMode(e.target.value as ExportPngMode)}
              className="h-7 rounded-md border px-2 text-[11px]"
              style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-hairline)" }}
              aria-label="Mode PNG per blok"
            >
              <option value="team_only">Nama Tim Saja</option>
              <option value="full">Nama + Tim</option>
            </select>
            {config.sections.map((sec) => (
              <button
                key={sec}
                type="button"
                disabled={exportingPng}
                onClick={() => handleExportBlockPng(sec)}
                className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-black/[0.03] disabled:opacity-50"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                <ImageDown className="h-3 w-3" strokeWidth={1.5} />
                Blok {sec}
              </button>
            ))}
          </div>
        </div>

        {/* Shareable /tim/[no] links for PICs */}
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            Link Langsung per Tim (P1)
          </h2>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Bagikan tautan <code className="font-mono-tabular">/tim/[no]</code> ke grup WA
            kelompok agar member langsung melihat posisi timnya.
          </p>
          <div className="max-h-36 overflow-y-auto divide-y rounded-lg border" style={{ borderColor: "var(--border-hairline)" }}>
            {seatedTeams.slice(0, 30).map((t) => (
              <div key={t.no} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                <div className="min-w-0 truncate">
                  <Link href={`/tim/${t.no}`} className="font-medium hover:underline">
                    #{t.no} {t.nama}
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(`${window.location.origin}/tim/${t.no}`);
                    setCopiedTeamNo(t.no);
                    setTimeout(() => setCopiedTeamNo(null), 1500);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  {copiedTeamNo === t.no ? (
                    <>
                      <Check className="h-3 w-3" strokeWidth={1.5} /> Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" strokeWidth={1.5} /> Salin
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Venue Layout Configuration */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-center gap-2">
          <Settings2 className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
          <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            Konfigurasi Venue & Tata Letak Aula
          </h2>
        </div>

        <form onSubmit={handleConfigSubmit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
              Nama acara
            </span>
            <input
              type="text"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
              className="h-9 w-full rounded-lg border px-3 text-xs"
              style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
              Nama venue
            </span>
            <input
              type="text"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
              className="h-9 w-full rounded-lg border px-3 text-xs"
              style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
              Tanggal acara
            </span>
            <input
              type="text"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="h-9 w-full rounded-lg border px-3 text-xs"
              style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
              Susunan section di aula
            </span>
            <select
              value={layoutArrangement}
              onChange={(e) => setLayoutArrangement(e.target.value as "row" | "grid2x2")}
              className="h-9 w-full rounded-lg border px-3 text-xs"
              style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
            >
              <option value="grid2x2">Grid 2x2 (Blok A | B di depan, C | D di belakang · denah aula)</option>
              <option value="row">Berjejer 4 blok (A | B | C | D)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
              Urutan section (pisah koma)
            </span>
            <input
              type="text"
              value={sectionsText}
              onChange={(e) => setSectionsText(e.target.value)}
              className="font-mono-tabular h-9 w-full rounded-lg border px-3 text-xs"
              style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs">
              <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
                Baris / section
              </span>
              <input
                type="number"
                min={1}
                max={30}
                value={rowsPerSection}
                onChange={(e) => setRowsPerSection(Number(e.target.value))}
                className="font-mono-tabular h-9 w-full rounded-lg border px-3 text-xs"
                style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium" style={{ color: "var(--text-secondary)" }}>
                Kursi / baris
              </span>
              <input
                type="number"
                min={1}
                max={20}
                value={seatsPerRow}
                onChange={(e) => setSeatsPerRow(Number(e.target.value))}
                className="font-mono-tabular h-9 w-full rounded-lg border px-3 text-xs"
                style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
              />
            </label>
          </div>

          <div className="sm:col-span-2 lg:col-span-3 space-y-2">
            <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              Ukuran kursi per blok (kursi ke samping × baris ke belakang)
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {sectionsText
                .split(",")
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean)
                .map((sec) => {
                  const cur = sectionConfigs[sec] ?? { rows: rowsPerSection, seatsPerRow };
                  return (
                    <div
                      key={sec}
                      className="rounded-lg border p-2.5 space-y-1.5 text-xs"
                      style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-hairline)" }}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>Blok {sec}</span>
                        <span className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
                          {cur.seatsPerRow * cur.rows} kursi
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          Kursi/baris
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={cur.seatsPerRow}
                            onChange={(e) =>
                              setSectionConfigs((prev) => ({
                                ...prev,
                                [sec]: { ...cur, seatsPerRow: Number(e.target.value) || 1 },
                              }))
                            }
                            className="font-mono-tabular mt-0.5 h-8 w-full rounded border px-2 text-xs text-black bg-white"
                            style={{ borderColor: "var(--border-strong)" }}
                          />
                        </label>
                        <label className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          Baris
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={cur.rows}
                            onChange={(e) =>
                              setSectionConfigs((prev) => ({
                                ...prev,
                                [sec]: { ...cur, rows: Number(e.target.value) || 1 },
                              }))
                            }
                            className="font-mono-tabular mt-0.5 h-8 w-full rounded border px-2 text-xs text-black bg-white"
                            style={{ borderColor: "var(--border-strong)" }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="font-mono-tabular text-xs" style={{ color: "var(--text-muted)" }}>
              Total kapasitas:{" "}
              {getTotalCapacity({
                sections: sectionsText
                  .split(",")
                  .map((s) => s.trim().toUpperCase())
                  .filter(Boolean),
                rowsPerSection,
                seatsPerRow,
                sectionConfigs,
              })}{" "}
              kursi
            </span>
            <div className="flex items-center gap-2">
              {isDemoMode && onResetDemo && (
                <button
                  type="button"
                  onClick={onResetDemo}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                  style={{ borderColor: "var(--border-strong)", color: "var(--text-secondary)" }}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Reset Data Demo PRD
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--accent)" }}
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
                {saving ? "Menyimpan..." : "Simpan konfigurasi"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Version History & Rollback */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-2">
            <History className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              Riwayat Versi Publikasi ({versions.length})
            </h2>
          </div>

          {versions.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Belum ada versi yang dipublikasikan.
            </p>
          ) : (
            <div className="divide-y rounded-xl border" style={{ borderColor: "var(--border-hairline)" }}>
              {versions.map((v, idx) => (
                <div key={v.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {v.note}{" "}
                      {idx === 0 && (
                        <span
                          className="ml-1 rounded px-1.5 py-0.5 text-[10px] font-medium"
                          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-soft-ink)" }}
                        >
                          Terbaru
                        </span>
                      )}
                    </p>
                    <p className="tabular-nums text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {formatDateTime(v.publishedAt)} · {v.publishedBy} · {v.seatCount} kursi
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRollbackVersion(v)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium hover:bg-black/[0.03]"
                    style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                    Pulihkan
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Simple Audit Log */}
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
            Log Perubahan ({auditLogs.length})
          </h2>
          <div className="max-h-72 overflow-y-auto divide-y rounded-xl border" style={{ borderColor: "var(--border-hairline)" }}>
            {auditLogs.map((log) => (
              <div key={log.id} className="p-3 text-xs">
                <p style={{ color: "var(--text-primary)" }}>{log.summary}</p>
                <p className="mt-0.5 tabular-nums text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {log.actor} · {formatDateTime(log.timestamp)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
