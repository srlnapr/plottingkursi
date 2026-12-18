"use client";

import React, { useState } from "react";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, ShieldCheck, Upload } from "lucide-react";
import {
  CsvImportIssue,
  Member,
  MemberImportResult,
  RsvpImportResult,
  Team,
} from "@/lib/types";
import {
  extractEphemeralMaskedEmails,
  parseMembersCsv,
  parseRsvpOrCheckinCsv,
  parseTeamsCsv,
} from "@/lib/csv";

interface ImportPanelProps {
  currentTeams: Team[];
  currentMembers: Member[];
  onApplyMemberImport: (teams: Team[], members: Member[], summary: string) => Promise<void>;
  onApplyRsvpImport: (
    updatedMembers: Member[],
    mode: "rsvp" | "checkin",
    summary: string
  ) => Promise<void>;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ImportPanel({
  currentTeams,
  currentMembers,
  onApplyMemberImport,
  onApplyRsvpImport,
}: ImportPanelProps) {
  const [teamsCsvText, setTeamsCsvText] = useState<string>("");
  const [membersCsvText, setMembersCsvText] = useState<string>("");
  const [ephemeralMaskedEmails, setEphemeralMaskedEmails] = useState<Map<string, string>>(
    () => new Map()
  );
  const [teamsPreview, setTeamsPreview] = useState<{ teams: Team[]; issues: CsvImportIssue[] } | null>(null);
  const [memberPreview, setMemberPreview] = useState<MemberImportResult | null>(null);

  const [rsvpPreview, setRsvpPreview] = useState<{
    mode: "rsvp" | "checkin";
    result: RsvpImportResult;
    fileName: string;
    replaceExistingRsvp: boolean;
  } | null>(null);
  const [lastRsvpRawText, setLastRsvpRawText] = useState<string>("");
  const [importError, setImportError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);

  const handleReadFile = (file: File, onLoaded: (text: string) => void) => {
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      onLoaded(String(reader.result ?? ""));
    };
    reader.readAsText(file, "UTF-8");
  };

  const recomputeMemberPreview = (nextTeamsText: string, nextMembersText: string) => {
    let parsedTeams: Team[] = currentTeams;
    let tIssues: CsvImportIssue[] = [];
    if (nextTeamsText.trim()) {
      const tRes = parseTeamsCsv(nextTeamsText);
      parsedTeams = tRes.teams;
      tIssues = tRes.issues;
      setTeamsPreview(tRes);
    } else {
      setTeamsPreview(null);
    }

    if (nextMembersText.trim()) {
      const mRes = parseMembersCsv(nextMembersText, parsedTeams);
      setEphemeralMaskedEmails(extractEphemeralMaskedEmails(nextMembersText));
      setMemberPreview({
        ...mRes,
        issues: [...tIssues, ...mRes.issues],
      });
    } else {
      setMemberPreview(null);
    }
  };

  const runRsvpPreview = (
    text: string,
    mode: "rsvp" | "checkin",
    fileName: string,
    replaceExistingRsvp: boolean
  ) => {
    // When replacing previous RSVP list (e.g. fresh full Bevy export), reset prior rsvp_ya and old Umum before matching
    const baseMembers =
      mode === "rsvp" && replaceExistingRsvp
        ? currentMembers
            .filter((m) => m.kategori === "member")
            .map((m) => ({ ...m, statusRsvp: "belum_rsvp" as const }))
        : currentMembers;

    const result = parseRsvpOrCheckinCsv(text, baseMembers, mode, ephemeralMaskedEmails);
    if (result.totalRows === 0 && result.issues.length > 0) {
      setImportError(result.issues[0].message);
      setRsvpPreview(null);
      return;
    }
    setImportError(null);
    setRsvpPreview({ mode, result, fileName, replaceExistingRsvp });
  };

  const handleRsvpFile = (file: File, mode: "rsvp" | "checkin") => {
    handleReadFile(file, (text) => {
      setLastRsvpRawText(text);
      runRsvpPreview(text, mode, file.name, mode === "rsvp");
    });
  };

  const confirmMemberImport = async () => {
    if (!memberPreview || memberPreview.members.length === 0) return;
    setSaving(true);
    try {
      await onApplyMemberImport(
        memberPreview.teams,
        memberPreview.members,
        `Impor Data Member (${memberPreview.members.length} member, ${memberPreview.teams.length} tim)`
      );
      setTeamsCsvText("");
      setMembersCsvText("");
      setTeamsPreview(null);
      setMemberPreview(null);
    } finally {
      setSaving(false);
    }
  };

  const confirmRsvpImport = async () => {
    if (!rsvpPreview) return;
    setSaving(true);
    try {
      const { mode, result } = rsvpPreview;
      const label = mode === "rsvp" ? "Impor RSVP" : "Impor Presensi Hari H";
      await onApplyRsvpImport(
        result.updatedMembers,
        mode,
        `${label}: ${result.matchedByNim} cocok NIM, ${result.matchedByNameTeam} cocok Nama+Tim, ${result.newUmum.length} Umum baru`
      );
      setRsvpPreview(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Privacy assurance banner */}
      <div
        className="flex items-start gap-3 rounded-xl border p-4 text-xs"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-hairline)",
          color: "var(--text-secondary)",
        }}
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} style={{ color: "var(--accent)" }} />
        <div>
          <p className="font-semibold" style={{ color: "var(--text-primary)" }}>
            Filter privasi otomatis aktif
          </p>
          <p className="mt-0.5">
            Kolom <strong>No WhatsApp, Email, Universitas, Kode Undangan, dan Link Grup WA</strong>{" "}
            dibuang otomatis di browser sebelum disimpan ke Firestore.
          </p>
        </div>
      </div>

      {/* Section 1: Data Member & Daftar Tim */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              1. Impor Daftar Tim dan Data Member
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
              Ekspor tab Daftar Tim dan Data Member dari spreadsheet ke CSV, lalu unggah di bawah.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  "template-daftar-tim.csv",
                  "No,Nama Tim,Jumlah Anggota\n1,Claude Enjoyer Cihuy,3\n2,Individual 21,4\n"
                )
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              Template Daftar Tim
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  "template-data-member.csv",
                  "Nama Anggota,Nama Tim,Role di Tim,Role Teknis,NIM,Tipe\nRasya Dika Pratama,Claude Enjoyer Cihuy,Leader,HACKER,109082500006,Tim\nRaka Yulia Vegora,Claude Enjoyer Cihuy,Anggota,HIPSTER,109082500201,Tim\n"
                )
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
              Template Data Member
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors hover:bg-black/[0.02]"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <FileSpreadsheet className="h-5 w-5" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
            <span className="mt-2 text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
              Unggah CSV Daftar Tim
            </span>
            <span className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              Kolom: No, Nama Tim, PIC, Jumlah Anggota
            </span>
            {teamsPreview && (
              <span className="mt-2 text-xs font-medium text-emerald-700">
                {teamsPreview.teams.length} tim terbaca
              </span>
            )}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                handleReadFile(file, (text) => {
                  setTeamsCsvText(text);
                  recomputeMemberPreview(text, membersCsvText);
                });
              }}
            />
          </label>

          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors hover:bg-black/[0.02]"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <Upload className="h-5 w-5" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
            <span className="mt-2 text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
              Unggah CSV Data Member
            </span>
            <span className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              Kolom: Nama Anggota, Nama Tim, Role di Tim, Role Teknis, NIM, Tipe
            </span>
            {memberPreview && (
              <span className="mt-2 text-xs font-medium text-emerald-700">
                {memberPreview.members.length} member terbaca
              </span>
            )}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                handleReadFile(file, (text) => {
                  setMembersCsvText(text);
                  recomputeMemberPreview(teamsCsvText, text);
                });
              }}
            />
          </label>
        </div>

        {/* Member Import Preview */}
        {memberPreview && (
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{
              backgroundColor: "var(--bg-page)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span>
                  <strong className="tabular-nums">{memberPreview.members.length}</strong> member
                </span>
                <span>
                  <strong className="tabular-nums">{memberPreview.teams.length}</strong> tim
                </span>
                <span>
                  <strong className="tabular-nums">{memberPreview.issues.length}</strong> catatan/peringatan
                </span>
              </div>
              <button
                type="button"
                disabled={saving || memberPreview.members.length === 0}
                onClick={confirmMemberImport}
                className="h-9 rounded-lg px-4 text-xs font-medium text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {saving ? "Menyimpan..." : "Simpan Data Member & Tim"}
              </button>
            </div>

            {memberPreview.ignoredSensitiveColumns.length > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                Kolom sensitif otomatis diabaikan: {memberPreview.ignoredSensitiveColumns.join(", ")}
              </p>
            )}

            {memberPreview.issues.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="mb-1.5 font-semibold flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Baris perlu dicek ({memberPreview.issues.length}):
                </p>
                <ul className="space-y-1">
                  {memberPreview.issues.slice(0, 25).map((issue, i) => (
                    <li key={i} className="font-mono-tabular text-[11px]">
                      Baris {issue.row} [{issue.field}]: {issue.message}
                    </li>
                  ))}
                  {memberPreview.issues.length > 25 && (
                    <li className="text-[11px] font-medium">
                      +{memberPreview.issues.length - 25} catatan lainnya
                    </li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Section 2: Impor RSVP & Presensi Hari H */}
      <section
        className="rounded-2xl border p-5 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
              2. Impor RSVP atau Presensi Hari H
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
              Mendukung CSV standar (Nama/NIM/Tim) maupun ekspor langsung <strong>Bevy GDGoC</strong> (First Name, Last Name, Paid by, Checkin Date). Pendaftar di luar Data Member otomatis masuk kategori Umum.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                "template-rsvp.csv",
                "Nama,NIM,Nama Tim,Status\nAlya Putri,2311101001,Karsa Digital,Ya\nTamu Eksternal,99001122,Umum,Ya\n"
              )
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
            style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            Template RSVP / Presensi
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors hover:bg-black/[0.02]"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <Upload className="h-5 w-5" strokeWidth={1.5} style={{ color: "var(--accent)" }} />
            <span className="mt-2 text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
              Unggah CSV RSVP (H-1)
            </span>
            <span className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              Memperbarui status rsvp_ya / rsvp_tidak
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) handleRsvpFile(file, "rsvp");
              }}
            />
          </label>

          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors hover:bg-black/[0.02]"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <Upload className="h-5 w-5" strokeWidth={1.5} style={{ color: "var(--text-secondary)" }} />
            <span className="mt-2 text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
              Unggah CSV Presensi Hari H (Divisi Executive)
            </span>
            <span className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
              Menandai check-in hadir; gunakan mode Isi celah sesudahnya
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) handleRsvpFile(file, "checkin");
              }}
            />
          </label>
        </div>

        {importError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{importError}</span>
          </div>
        )}

        {rsvpPreview && (
          <div
            className="rounded-xl border p-4 space-y-3"
            style={{
              backgroundColor: "var(--bg-page)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold">
                    {rsvpPreview.mode === "rsvp" ? "Pratinjau RSVP" : "Pratinjau Presensi Hari H"} (
                    {rsvpPreview.fileName})
                  </span>
                  <span>
                    Total baris: <strong className="tabular-nums">{rsvpPreview.result.totalRows}</strong>
                  </span>
                  <span>
                    Cocok member:{" "}
                    <strong className="tabular-nums">
                      {rsvpPreview.result.matchedByNim + rsvpPreview.result.matchedByNameTeam}
                    </strong>
                  </span>
                  <span>
                    Umum: <strong className="tabular-nums">{rsvpPreview.result.newUmum.length}</strong>
                  </span>
                </div>
                {rsvpPreview.mode === "rsvp" && (
                  <label className="inline-flex items-center gap-2 text-[11px] cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                    <input
                      type="checkbox"
                      checked={rsvpPreview.replaceExistingRsvp}
                      onChange={(e) => {
                        runRsvpPreview(
                          lastRsvpRawText,
                          "rsvp",
                          rsvpPreview.fileName,
                          e.target.checked
                        );
                      }}
                    />
                    <span>Ganti daftar RSVP lama dengan CSV terbaru ini (disarankan untuk ekspor penuh Bevy)</span>
                  </label>
                )}
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={confirmRsvpImport}
                className="h-9 rounded-lg px-4 text-xs font-medium text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--accent)" }}
              >
                {saving ? "Memproses..." : "Terapkan & Susun Kursi Otomatis"}
              </button>
            </div>

            {rsvpPreview.result.issues.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <ul className="space-y-1">
                  {rsvpPreview.result.issues.slice(0, 20).map((issue, idx) => (
                    <li key={idx} className="font-mono-tabular text-[11px]">
                      Baris {issue.row}: {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
