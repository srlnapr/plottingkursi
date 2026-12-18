"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImageDown,
  LayoutGrid,
  LogIn,
  LogOut,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import {
  createGoogleProvider,
  getFirebaseAuth,
  isFirebaseConfigured,
} from "@/lib/firebase-client";
import {
  AdminDatasetState,
  loadAdminState,
  publishSeatingPlan,
  resetDemoData,
  rollbackToVersion,
  saveConfigUpdate,
  saveMembersOnly,
  saveTeamsAndMembers,
  verifyAdminEmail,
} from "@/lib/repository";
import {
  AssignmentMode,
  AttendanceFilter,
  EventConfig,
  Member,
  SeatVersion,
  Team,
  UnseatedGroup,
} from "@/lib/types";
import {
  assignSeats,
  buildPublicSeatsMap,
  formatSeatCode,
  getSectionDimensions,
  getTotalCapacity,
  isMemberAttending,
  sortMembersWithinTeam,
} from "@/lib/seat-algorithm";
import { exportFullVenuePng, ExportPngMode } from "@/lib/export-png";
import { VenueMapAdmin } from "./VenueMapAdmin";
import { ImportPanel } from "./ImportPanel";
import { MembersPanel } from "./MembersPanel";
import { SettingsAndExportPanel } from "./SettingsAndExportPanel";
import { PrintSectionView } from "./PrintSectionView";

type AdminTab = "seating" | "import" | "members" | "settings";

export function AdminDashboardClient() {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [demoAdminEmail, setDemoAdminEmail] = useState<string | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [state, setState] = useState<AdminDatasetState | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "warn"; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>("seating");
  const [attendanceFilter, setAttendanceFilter] = useState<AttendanceFilter>("rsvp_ya");
  const [assignmentMode, setAssignmentMode] = useState<AssignmentMode>("fill_gaps");
  const [unseated, setUnseated] = useState<UnseatedGroup[]>([]);
  const [publishNote, setPublishNote] = useState("");
  const [showPrintView, setShowPrintView] = useState(false);

  // Confirmation modal for destructive full_reassign after publish
  const [pendingReassignConfirm, setPendingReassignConfirm] = useState<{
    changedCount: number;
    resultMembers: Member[];
    nextUnseated: UnseatedGroup[];
    summary: string;
  } | null>(null);

  const actorEmail = isFirebaseConfigured
    ? firebaseUser?.email ?? "admin"
    : demoAdminEmail ?? "serlin@gdgoctup.org";

  const showToast = useCallback((type: "ok" | "warn", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const refreshAdminData = useCallback(async () => {
    setLoadingData(true);
    try {
      const loaded = await loadAdminState();
      setState(loaded);
      // Default to fill_gaps once published, full_reassign while draft
      setAssignmentMode(loaded.config.status === "published" ? "fill_gaps" : "full_reassign");
    } catch (err) {
      showToast("warn", err instanceof Error ? err.message : "Gagal memuat data admin.");
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  // Listen to Firebase Auth when configured
  useEffect(() => {
    if (!isFirebaseConfigured) {
      // Restore demo session automatically if previously signed in during this browser session
      const savedDemo = sessionStorage.getItem("gdgoc_demo_admin_email");
      if (savedDemo) {
        setDemoAdminEmail(savedDemo);
        setIsAuthorized(true);
        void refreshAdminData();
      }
      return;
    }

    const auth = getFirebaseAuth();
    if (!auth) return;

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (user?.email) {
        const ok = await verifyAdminEmail(user.email);
        setIsAuthorized(ok);
        if (ok) {
          await refreshAdminData();
        } else {
          setAuthError(
            `Email ${user.email} tidak terdaftar di koleksi admins Firestore. Hubungi Core Team untuk akses.`
          );
        }
      } else {
        setIsAuthorized(false);
        setState(null);
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, [refreshAdminData]);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    if (!isFirebaseConfigured) {
      const email = "serlin@gdgoctup.org";
      sessionStorage.setItem("gdgoc_demo_admin_email", email);
      setDemoAdminEmail(email);
      setIsAuthorized(true);
      await refreshAdminData();
      return;
    }

    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      await signInWithPopup(auth, createGoogleProvider());
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Gagal masuk dengan Google.");
    }
  };

  const handleLogout = async () => {
    if (!isFirebaseConfigured) {
      sessionStorage.removeItem("gdgoc_demo_admin_email");
      setDemoAdminEmail(null);
      setIsAuthorized(false);
      setState(null);
      return;
    }
    const auth = getFirebaseAuth();
    if (auth) await signOut(auth);
  };

  // Derived stats
  const summaryStats = useMemo(() => {
    if (!state) return null;
    const totalCapacity = getTotalCapacity(state.config);
    const regularMembers = state.members.filter((m) => m.kategori === "member");
    const umumCount = state.members.filter((m) => m.kategori === "umum").length;
    const attendingCount = state.members.filter((m) =>
      isMemberAttending(m, attendanceFilter)
    ).length;
    const seatedCount = state.members.filter((m) => Boolean(m.kursi)).length;
    const publishedCount = Object.keys(state.publicSeats).length;
    const hasUnpublishedChanges = (() => {
      const draftSeatMap = new Map<string, string>();
      for (const m of state.members) {
        if (m.kursi) draftSeatMap.set(m.kursi, m.nama);
      }
      if (draftSeatMap.size !== publishedCount) return true;
      for (const [kode, nama] of draftSeatMap.entries()) {
        if (state.publicSeats[kode]?.nama !== nama) return true;
      }
      return false;
    })();

    return {
      totalCapacity,
      regularCount: regularMembers.length,
      umumCount,
      teamCount: state.teams.length,
      attendingCount,
      seatedCount,
      publishedCount,
      hasUnpublishedChanges,
    };
  }, [state, attendanceFilter]);

  // Run auto assignment
  const runAutoAssign = async (overrideMode?: AssignmentMode, overrideFilter?: AttendanceFilter) => {
    if (!state) return;
    const modeToUse = overrideMode ?? assignmentMode;
    const filterToUse = overrideFilter ?? attendanceFilter;

    // In fill_gaps mode, keep any already-published seat reserved even if that RSVP'd member hasn't checked in
    const reservedSeatCodes =
      modeToUse === "fill_gaps" ? new Set(Object.keys(state.publicSeats)) : undefined;

    const result = assignSeats({
      members: state.members,
      teams: state.teams,
      layout: state.config,
      attendanceFilter: filterToUse,
      mode: modeToUse,
      reservedSeatCodes,
    });

    const updatedMembers = state.members.map((m) => ({
      ...m,
      kursi: result.memberSeats[m.id] ?? null,
    }));

    const modeLabel = modeToUse === "fill_gaps" ? "Isi celah" : "Susun ulang total";
    const summary = `${modeLabel}: ${result.stats.seatedCount} terpasang di ${result.stats.usedRows} baris, ${result.stats.unseatedCount} belum dapat kursi`;

    // PRD Edge Case: confirmation mentioning how many published seats will change on full_reassign after publish
    if (
      modeToUse === "full_reassign" &&
      state.config.status === "published" &&
      result.stats.changedSeatCount > 0
    ) {
      setPendingReassignConfirm({
        changedCount: result.stats.changedSeatCount,
        resultMembers: updatedMembers,
        nextUnseated: result.unseated,
        summary,
      });
      return;
    }

    setBusyMessage("Menyimpan hasil susun otomatis...");
    try {
      const next = await saveMembersOnly(
        state,
        updatedMembers,
        actorEmail,
        modeToUse === "fill_gaps" ? "fill_gaps" : "auto_assign",
        summary
      );
      setState(next);
      setUnseated(result.unseated);
      showToast(result.stats.unseatedCount > 0 ? "warn" : "ok", summary);
    } finally {
      setBusyMessage(null);
    }
  };

  const confirmDestructiveReassign = async () => {
    if (!state || !pendingReassignConfirm) return;
    const { resultMembers, nextUnseated, summary } = pendingReassignConfirm;
    setPendingReassignConfirm(null);
    setBusyMessage("Menyimpan susun ulang total...");
    try {
      const next = await saveMembersOnly(
        state,
        resultMembers,
        actorEmail,
        "auto_assign",
        summary
      );
      setState(next);
      setUnseated(nextUnseated);
      showToast("ok", summary);
    } finally {
      setBusyMessage(null);
    }
  };

  // Manual click-to-swap or move to empty seat (auto-locks affected seats per PRD)
  const handleSwapOrMoveSeat = async (sourceMemberId: string, targetSeatCode: string) => {
    if (!state) return;
    const source = state.members.find((m) => m.id === sourceMemberId);
    if (!source) return;
    const targetOccupant = state.members.find((m) => m.kursi === targetSeatCode);
    const oldSourceSeat = source.kursi;

    const updatedMembers = state.members.map((m) => {
      if (m.id === source.id) {
        return { ...m, kursi: targetSeatCode, terkunci: true };
      }
      if (targetOccupant && m.id === targetOccupant.id) {
        return { ...m, kursi: oldSourceSeat, terkunci: Boolean(oldSourceSeat) };
      }
      return m;
    });

    const summary = targetOccupant
      ? `Tukar kursi: ${source.nama} (${oldSourceSeat ?? "kosong"} -> ${targetSeatCode}) dengan ${targetOccupant.nama}`
      : `Pindah manual: ${source.nama} ke ${targetSeatCode} (terkunci)`;

    const next = await saveMembersOnly(state, updatedMembers, actorEmail, "manual_swap", summary);
    setState(next);
    // Remove newly placed member from unseated list if present
    setUnseated((prev) =>
      prev
        .map((g) => ({ ...g, members: g.members.filter((m) => m.id !== source.id) }))
        .filter((g) => g.members.length > 0)
    );
    showToast("ok", summary);
  };

  // P1: Drag & drop entire team onto a target row
  const handleMoveTeamToRow = async (noTim: number, section: string, row: number) => {
    if (!state) return;
    const teamMembers = sortMembersWithinTeam(
      state.members.filter((m) => m.kategori === "member" && m.noTim === noTim && Boolean(m.kursi))
    );
    if (teamMembers.length === 0) return;

    const teamMemberIds = new Set(teamMembers.map((m) => m.id));
    const seatsPerRow = getSectionDimensions(state.config, section).seatsPerRow;

    // Check which seats in target row are occupied by OTHER people
    const occupiedByOthers = new Set<number>();
    for (let s = 1; s <= seatsPerRow; s++) {
      const code = formatSeatCode(section, row, s);
      const occ = state.members.find((m) => m.kursi === code);
      if (occ && !teamMemberIds.has(occ.id)) {
        occupiedByOthers.add(s);
      }
    }

    // Find first contiguous run of length teamMembers.length in target row
    let startSeat = -1;
    let run = 0;
    for (let s = 1; s <= seatsPerRow; s++) {
      if (!occupiedByOthers.has(s)) {
        if (run === 0) startSeat = s;
        run++;
        if (run === teamMembers.length) break;
      } else {
        run = 0;
        startSeat = -1;
      }
    }

    if (run < teamMembers.length || startSeat === -1) {
      showToast(
        "warn",
        `Baris ${section}-${row} tidak punya ${teamMembers.length} kursi kosong bersebelahan untuk tim ${teamMembers[0].namaTim}.`
      );
      return;
    }

    const newSeatByMemberId = new Map<string, string>();
    teamMembers.forEach((m, idx) => {
      newSeatByMemberId.set(m.id, formatSeatCode(section, row, startSeat + idx));
    });

    const updatedMembers = state.members.map((m) => {
      const assigned = newSeatByMemberId.get(m.id);
      if (assigned) {
        return { ...m, kursi: assigned, terkunci: true };
      }
      return m;
    });

    const summary = `Pindah 1 tim (${teamMembers[0].namaTim}, ${teamMembers.length} orang) ke ${section} baris ${row} (terkunci)`;
    const next = await saveMembersOnly(state, updatedMembers, actorEmail, "move_team", summary);
    setState(next);
    showToast("ok", summary);
  };

  const handleToggleLock = async (memberId: string) => {
    if (!state) return;
    const target = state.members.find((m) => m.id === memberId);
    if (!target) return;
    const updated = state.members.map((m) =>
      m.id === memberId ? { ...m, terkunci: !m.terkunci } : m
    );
    const next = await saveMembersOnly(
      state,
      updated,
      actorEmail,
      "toggle_lock",
      `${target.terkunci ? "Buka kunci" : "Kunci"} kursi ${target.kursi} (${target.nama})`
    );
    setState(next);
  };

  const handleUnlockAll = async () => {
    if (!state) return;
    const updated = state.members.map((m) => ({ ...m, terkunci: false }));
    const next = await saveMembersOnly(
      state,
      updated,
      actorEmail,
      "unlock_all",
      "Membuka semua kunci kursi manual"
    );
    setState(next);
    showToast("ok", "Semua kunci kursi manual telah dibuka.");
  };

  const handleUnseatMember = async (memberId: string) => {
    if (!state) return;
    const target = state.members.find((m) => m.id === memberId);
    if (!target) return;
    const updated = state.members.map((m) =>
      m.id === memberId ? { ...m, kursi: null, terkunci: false } : m
    );
    const next = await saveMembersOnly(
      state,
      updated,
      actorEmail,
      "unseat_member",
      `Mengosongkan kursi ${target.kursi} (${target.nama})`
    );
    setState(next);
    showToast("ok", `Kursi ${target.nama} dikosongkan.`);
  };

  const handlePublish = async () => {
    if (!state) return;
    setBusyMessage("Mempublikasikan denah ke halaman member...");
    try {
      const next = await publishSeatingPlan(state, actorEmail, publishNote);
      setState(next);
      setPublishNote("");
      setAssignmentMode("fill_gaps");
      showToast(
        "ok",
        `Berhasil dipublikasikan (${Object.keys(next.publicSeats).length} kursi aktif di halaman publik).`
      );
    } finally {
      setBusyMessage(null);
    }
  };

  const handleSetDraft = async () => {
    if (!state) return;
    setBusyMessage("Mengubah status ke Draft...");
    try {
      const next = await saveConfigUpdate(
        state,
        { ...state.config, status: "draft" },
        actorEmail,
        "Menutup halaman publik sementara (status Draft)"
      );
      setState(next);
      showToast("ok", "Halaman publik kini menampilkan 'Denah kursi belum dibuka'.");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleApplyMemberImport = async (teams: Team[], members: Member[], summary: string) => {
    if (!state) return;
    // Preserve existing RSVP & check-in flags for matching members so re-uploading Data Member doesn't wipe RSVPs
    const existingByNim = new Map<string, Member>();
    const existingByName = new Map<string, Member>();
    for (const old of state.members) {
      if (old.kategori !== "member") continue;
      if (old.nim) existingByNim.set(old.nim.trim().toLowerCase(), old);
      existingByName.set(old.nama.trim().toLowerCase(), old);
    }

    const mergedRegular = members.map((m) => {
      const prev =
        (m.nim ? existingByNim.get(m.nim.trim().toLowerCase()) : undefined) ??
        existingByName.get(m.nama.trim().toLowerCase());
      if (!prev) return m;
      return {
        ...m,
        statusRsvp: prev.statusRsvp,
        hadir: prev.hadir,
      };
    });

    const existingUmum = state.members.filter((m) => m.kategori === "umum");
    const combinedMembers = [...mergedRegular, ...existingUmum];

    const auto = assignSeats({
      members: combinedMembers,
      teams,
      layout: state.config,
      attendanceFilter,
      mode: "full_reassign",
    });
    const seatedMembers = combinedMembers.map((m) => ({
      ...m,
      kursi: auto.memberSeats[m.id] ?? null,
    }));

    const next = await saveTeamsAndMembers(
      state,
      teams,
      seatedMembers,
      actorEmail,
      "import_members",
      `${summary} · Otomatis tersusun ${auto.stats.seatedCount} kursi`
    );
    setState(next);
    setUnseated(auto.unseated);
    setActiveTab("seating");
    showToast(
      "ok",
      `${summary}. Denah langsung diperbarui (${auto.stats.seatedCount} kursi). Klik 'Publikasikan' untuk tampilkan ke halaman Core Team.`
    );
  };

  const handleApplyRsvpImport = async (
    updatedMembers: Member[],
    mode: "rsvp" | "checkin",
    summary: string
  ) => {
    if (!state) return;
    const nextFilter: AttendanceFilter =
      mode === "checkin" ? "rsvp_ya_atau_hadir" : "rsvp_ya";
    // For new RSVP import before event, re-plot cleanly so newly added & complete teams sit in priority order;
    // for H-day check-in, use fill_gaps so published seats don't shift.
    const nextAssignMode: AssignmentMode = mode === "checkin" ? "fill_gaps" : "full_reassign";
    const reservedSeatCodes =
      nextAssignMode === "fill_gaps" ? new Set(Object.keys(state.publicSeats)) : undefined;

    const auto = assignSeats({
      members: updatedMembers,
      teams: state.teams,
      layout: state.config,
      attendanceFilter: nextFilter,
      mode: nextAssignMode,
      reservedSeatCodes,
    });

    const seatedMembers = updatedMembers.map((m) => ({
      ...m,
      kursi: auto.memberSeats[m.id] ?? null,
    }));

    const next = await saveMembersOnly(
      state,
      seatedMembers,
      actorEmail,
      mode === "rsvp" ? "import_rsvp" : "import_checkin",
      `${summary} · Otomatis tersusun ${auto.stats.seatedCount} kursi`
    );
    setState(next);
    setUnseated(auto.unseated);
    setAttendanceFilter(nextFilter);
    setAssignmentMode(nextAssignMode);
    setActiveTab("seating");
    showToast(
      auto.stats.unseatedCount > 0 ? "warn" : "ok",
      `${summary}. Denah langsung diperbarui (${auto.stats.seatedCount}/${auto.stats.totalCapacity} kursi). Klik 'Publikasikan' untuk tampilkan ke halaman Core Team.`
    );
  };

  const handleToggleCheckin = async (memberId: string) => {
    if (!state) return;
    const target = state.members.find((m) => m.id === memberId);
    if (!target) return;
    const nextHadir = !target.hadir;
    const updated = state.members.map((m) =>
      m.id === memberId ? { ...m, hadir: nextHadir } : m
    );
    const next = await saveMembersOnly(
      state,
      updated,
      actorEmail,
      "toggle_checkin",
      `${nextHadir ? "Tandai hadir" : "Batalkan hadir"} hari H: ${target.nama}`
    );
    setState(next);
  };

  const handleChangeMemberTeam = async (memberId: string, newTeamNo: number | null) => {
    if (!state) return;
    const target = state.members.find((m) => m.id === memberId);
    if (!target) return;
    const team = newTeamNo !== null ? state.teams.find((t) => t.no === newTeamNo) : undefined;
    const updated = state.members.map((m) =>
      m.id === memberId
        ? {
            ...m,
            noTim: newTeamNo,
            namaTim: team?.nama ?? "Tanpa tim",
            kursi: null,
            terkunci: false,
          }
        : m
    );
    const next = await saveMembersOnly(
      state,
      updated,
      actorEmail,
      "change_team",
      `Pindah tim ${target.nama} ke ${team?.nama ?? "Tanpa tim"} (kursi direset untuk Isi celah)`
    );
    setState(next);
    showToast("ok", `Tim ${target.nama} diperbarui. Klik 'Isi celah' untuk menempatkan kursinya.`);
  };

  const handlePromoteUmumToMember = async (umumId: string, targetMemberId: string) => {
    if (!state) return;
    const umum = state.members.find((m) => m.id === umumId);
    const target = state.members.find((m) => m.id === targetMemberId);
    if (!umum || !target) return;

    const updated = state.members
      .filter((m) => m.id !== umumId)
      .map((m) =>
        m.id === targetMemberId
          ? {
              ...m,
              statusRsvp: umum.statusRsvp === "rsvp_ya" ? "rsvp_ya" : m.statusRsvp,
              hadir: m.hadir || umum.hadir,
            }
          : m
      );

    const next = await saveMembersOnly(
      state,
      updated,
      actorEmail,
      "promote_umum",
      `Memindahkan Umum "${umum.nama}" ke member "${target.nama}" (${target.namaTim})`
    );
    setState(next);
    showToast("ok", `Umum "${umum.nama}" dipindahkan ke member ${target.nama}.`);
  };

  const handleSaveConfig = async (nextConfig: EventConfig) => {
    if (!state) return;
    const next = await saveConfigUpdate(
      state,
      nextConfig,
      actorEmail,
      `Perbarui konfigurasi venue (${nextConfig.layoutArrangement}, sections: ${nextConfig.sections.join(",")})`
    );
    setState(next);
    showToast("ok", "Konfigurasi aula berhasil disimpan.");
  };

  const handleRollback = async (version: SeatVersion) => {
    if (!state) return;
    setBusyMessage("Memulihkan versi sebelumnya...");
    try {
      const next = await rollbackToVersion(state, version, actorEmail);
      setState(next);
      showToast("ok", `Denah dipulihkan ke versi ${version.note}.`);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleResetDemo = async () => {
    setBusyMessage("Mereset dataset demo PRD...");
    try {
      const fresh = await resetDemoData();
      setState(fresh);
      setUnseated([]);
      showToast("ok", "Dataset demo PRD (294 member, 97 tim) berhasil direset.");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleQuickExportPng = async (exportMode: ExportPngMode = "full") => {
    if (!state) return;
    setBusyMessage(
      exportMode === "team_only"
        ? "Membuat PNG denah nama tim (resolusi tinggi)..."
        : "Membuat PNG denah lengkap (resolusi tinggi)..."
    );
    try {
      const seats = Object.values(buildPublicSeatsMap(state.members, state.teams));
      await exportFullVenuePng({ config: state.config, seats, mode: exportMode });
      showToast(
        "ok",
        exportMode === "team_only"
          ? "Denah versi nama tim saja (tanpa nama orang) berhasil diunduh."
          : "Denah kursi lengkap berhasil diunduh sebagai PNG."
      );
    } catch {
      showToast("warn", "Gagal membuat file PNG.");
    } finally {
      setBusyMessage(null);
    }
  };

  // Print view overlay
  if (showPrintView && state) {
    return (
      <PrintSectionView
        config={state.config}
        members={state.members}
        teams={state.teams}
        onClose={() => setShowPrintView(false)}
      />
    );
  }

  // Auth loading / login gate
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm" style={{ color: "var(--text-muted)" }}>
        Memeriksa sesi admin...
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-6">
        <div
          className="w-full max-w-md rounded-2xl border p-6 space-y-5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex items-center gap-3">
            <span
              className="font-mono-tabular inline-flex h-10 w-10 items-center justify-center rounded-xl text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--accent)" }}
            >
              GD
            </span>
            <div>
              <h1 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                Admin Denah Kursi
              </h1>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Core Team Education & Event · GDGoC TUP
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {isFirebaseConfigured
              ? "Masuk dengan akun Google yang terdaftar di daftar admin untuk mengelola data member, menyusun kursi, dan mempublikasikan denah."
              : "Firebase belum dikonfigurasi di .env.local. Anda dapat masuk ke Mode Demo Lokal untuk menguji seluruh alur admin dengan dataset 294 member / 97 tim."}
          </p>

          {authError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>{authError}</span>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-white transition-colors"
              style={{ backgroundColor: "var(--accent)" }}
            >
              <LogIn className="h-4 w-4" strokeWidth={1.5} />
              {isFirebaseConfigured ? "Masuk dengan Google" : "Masuk sebagai Admin Demo"}
            </button>

            {firebaseUser && (
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border text-xs font-medium"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                Ganti akun Google
              </button>
            )}

            <Link
              href="/"
              className="block pt-1 text-center text-xs font-medium hover:underline"
              style={{ color: "var(--text-muted)" }}
            >
              Kembali ke tampilan Core Team / LO
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Admin Header */}
      <header
        className="sticky top-0 z-20 border-b"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              className="font-mono-tabular inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent)" }}
            >
              GD
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Konsol Admin Denah Kursi
                </h1>
                {!isFirebaseConfigured && (
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                    style={{ backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" }}
                  >
                    Mode Demo Lokal
                  </span>
                )}
              </div>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {actorEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              target="_blank"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-black/[0.03]"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
              Lihat Tampilan Core Team
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium hover:bg-black/[0.03]"
              style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              Keluar
            </button>
          </div>
        </div>

        {/* Navigation tabs */}
        <div className="no-scrollbar mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 sm:px-6">
          {(
            [
              ["seating", "Denah & Susun Kursi", LayoutGrid],
              ["import", "Impor CSV & RSVP", FileSpreadsheet],
              ["members", "Member, Hari H & Umum", Users],
              ["settings", "Ekspor, Versi & Aula", Settings],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className="inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors"
                style={{
                  borderColor: active ? "var(--accent)" : "transparent",
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                <Icon className="h-4 w-4" strokeWidth={1.5} />
                {label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1680px] flex-1 space-y-5 px-3 py-5 sm:px-5">
        {/* Toast feedback */}
        {toast && (
          <div
            className="flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium"
            style={{
              backgroundColor: toast.type === "ok" ? "#ecfdf5" : "#fffbeb",
              borderColor: toast.type === "ok" ? "#a7f3d0" : "#fde68a",
              color: toast.type === "ok" ? "#065f46" : "#92400e",
            }}
          >
            {toast.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            )}
            <span>{toast.text}</span>
          </div>
        )}

        {loadingData || !state || !summaryStats ? (
          <div className="py-16 text-center text-sm" style={{ color: "var(--text-muted)" }}>
            Memuat data denah dan member...
          </div>
        ) : (
          <>
            {/* Compact KPI Strip (2x2 on phones, 4 cols on desktop) */}
            <section className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
              <div
                className="rounded-xl border p-3 sm:p-4"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
              >
                <p className="text-[11px] sm:text-xs" style={{ color: "var(--text-muted)" }}>
                  Data terdaftar
                </p>
                <p className="font-mono-tabular mt-1 text-xl sm:text-2xl font-semibold">
                  {summaryStats.regularCount}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs" style={{ color: "var(--text-secondary)" }}>
                  {summaryStats.teamCount} tim · {summaryStats.umumCount} umum
                </p>
              </div>

              <div
                className="rounded-xl border p-3 sm:p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor:
                    summaryStats.attendingCount > summaryStats.totalCapacity
                      ? "#f59e0b"
                      : "var(--border-hairline)",
                }}
              >
                <p className="text-[11px] sm:text-xs" style={{ color: "var(--text-muted)" }}>
                  Hadir vs kapasitas
                </p>
                <p className="font-mono-tabular mt-1 text-xl sm:text-2xl font-semibold">
                  {summaryStats.attendingCount}{" "}
                  <span className="text-sm sm:text-base font-normal" style={{ color: "var(--text-muted)" }}>
                    / {summaryStats.totalCapacity}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs" style={{ color: "var(--text-secondary)" }}>
                  {summaryStats.attendingCount > summaryStats.totalCapacity
                    ? `+${summaryStats.attendingCount - summaryStats.totalCapacity} antrean`
                    : `Sisa ${summaryStats.totalCapacity - summaryStats.attendingCount} kursi`}
                </p>
              </div>

              <div
                className="rounded-xl border p-3 sm:p-4"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
              >
                <p className="text-[11px] sm:text-xs" style={{ color: "var(--text-muted)" }}>
                  Terpasang (draft)
                </p>
                <p className="font-mono-tabular mt-1 text-xl sm:text-2xl font-semibold">
                  {summaryStats.seatedCount}
                </p>
                <p className="mt-0.5 text-[11px] sm:text-xs" style={{ color: "var(--text-secondary)" }}>
                  {summaryStats.hasUnpublishedChanges
                    ? "Belum dipublikasi"
                    : "Sinkron publik"}
                </p>
              </div>

              <div
                className="rounded-xl border p-3 sm:p-4"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
              >
                <p className="text-[11px] sm:text-xs" style={{ color: "var(--text-muted)" }}>
                  Status denah
                </p>
                <p className="mt-1 text-base sm:text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                  {state.config.status === "published" ? "Dipublikasikan" : "Draft"}
                </p>
                <p className="mt-0.5 font-mono-tabular text-[11px] sm:text-xs" style={{ color: "var(--text-secondary)" }}>
                  {summaryStats.publishedCount} kursi tampil
                </p>
              </div>
            </section>

            {/* Tab 1: Seating Map & Auto-Assign */}
            {activeTab === "seating" && (
              <div className="space-y-4">
                {/* Action Control Bar */}
                <section
                  className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border p-4"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  <div className="flex flex-wrap items-end gap-3 w-full xl:w-auto">
                    <label className="space-y-1 text-xs flex-1 min-w-[200px] sm:flex-none">
                      <span className="block font-medium" style={{ color: "var(--text-secondary)" }}>
                        Siapa yang dihitung hadir
                      </span>
                      <select
                        value={attendanceFilter}
                        onChange={(e) => setAttendanceFilter(e.target.value as AttendanceFilter)}
                        className="h-9 w-full sm:w-auto rounded-lg border px-3 text-xs"
                        style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
                      >
                        <option value="rsvp_ya">Hanya RSVP Ya (default H-1)</option>
                        <option value="rsvp_ya_atau_hadir">RSVP Ya atau Check-in Hari H</option>
                        <option value="hadir_saja">Hanya yang sudah Check-in Hari H</option>
                      </select>
                    </label>

                    <label className="space-y-1 text-xs flex-1 min-w-[200px] sm:flex-none">
                      <span className="block font-medium" style={{ color: "var(--text-secondary)" }}>
                        Mode susun kursi
                      </span>
                      <select
                        value={assignmentMode}
                        onChange={(e) => setAssignmentMode(e.target.value as AssignmentMode)}
                        className="h-9 w-full sm:w-auto rounded-lg border px-3 text-xs"
                        style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}
                      >
                        <option value="fill_gaps">Isi celah (kursi terpublikasi tidak bergeser)</option>
                        <option value="full_reassign">Susun ulang total (sebelum masuk aula)</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => runAutoAssign()}
                      className="inline-flex h-9 w-full sm:w-auto justify-center items-center gap-1.5 rounded-lg border px-4 text-xs font-semibold transition-colors hover:bg-black/[0.03] disabled:opacity-50"
                      style={{
                        borderColor: "var(--accent)",
                        color: "var(--accent)",
                        backgroundColor: "var(--bg-surface)",
                      }}
                    >
                      <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Susun Otomatis
                    </button>
                  </div>

                  {/* Publish & Export PNG Controls */}
                  <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
                    <input
                      type="text"
                      value={publishNote}
                      onChange={(e) => setPublishNote(e.target.value)}
                      placeholder="Catatan versi (opsional)"
                      className="h-9 flex-1 min-w-[140px] sm:flex-none sm:w-44 rounded-lg border px-3 text-xs"
                      style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-hairline)" }}
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={handlePublish}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium text-white disabled:opacity-50"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Publikasikan
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => handleQuickExportPng("team_only")}
                      title="Unduh denah resolusi tinggi hanya nama tim (tanpa nama orang)"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-black/[0.03] disabled:opacity-50"
                      style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                    >
                      <ImageDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                      PNG Tim Saja
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={() => handleQuickExportPng("full")}
                      title="Unduh denah lengkap (nama orang + nama tim) sebagai PNG"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:bg-black/[0.03] disabled:opacity-50"
                      style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
                    >
                      <ImageDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                      PNG Lengkap
                    </button>
                    {state.config.status === "published" && (
                      <button
                        type="button"
                        disabled={Boolean(busyMessage)}
                        onClick={handleSetDraft}
                        title="Tutup halaman member sementara"
                        className="inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium hover:bg-black/[0.03]"
                        style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
                      >
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Draft
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={refreshAdminData}
                      title="Muat ulang data terbaru"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border hover:bg-black/[0.03]"
                      style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </section>

                <VenueMapAdmin
                  config={state.config}
                  members={state.members}
                  teams={state.teams}
                  unseated={unseated}
                  onSwapOrMoveSeat={handleSwapOrMoveSeat}
                  onToggleLock={handleToggleLock}
                  onUnseatMember={handleUnseatMember}
                  onMoveTeamToRow={handleMoveTeamToRow}
                  onUnlockAll={handleUnlockAll}
                />
              </div>
            )}

            {/* Tab 2: CSV & RSVP Imports */}
            {activeTab === "import" && (
              <ImportPanel
                currentTeams={state.teams}
                currentMembers={state.members}
                onApplyMemberImport={handleApplyMemberImport}
                onApplyRsvpImport={handleApplyRsvpImport}
              />
            )}

            {/* Tab 3: Members, H-day Check-in & Umum */}
            {activeTab === "members" && (
              <MembersPanel
                members={state.members}
                teams={state.teams}
                onToggleCheckin={handleToggleCheckin}
                onChangeMemberTeam={handleChangeMemberTeam}
                onPromoteUmumToMember={handlePromoteUmumToMember}
                onQuickFillGaps={() => {
                  setAttendanceFilter("rsvp_ya_atau_hadir");
                  setAssignmentMode("fill_gaps");
                  setActiveTab("seating");
                  void runAutoAssign("fill_gaps", "rsvp_ya_atau_hadir");
                }}
              />
            )}

            {/* Tab 4: Export, Version Rollback, Venue Config & Audit Logs */}
            {activeTab === "settings" && (
              <SettingsAndExportPanel
                config={state.config}
                teams={state.teams}
                members={state.members}
                versions={state.versions}
                auditLogs={state.auditLogs}
                isDemoMode={!isFirebaseConfigured}
                onSaveConfig={handleSaveConfig}
                onRollbackVersion={handleRollback}
                onOpenPrintView={() => setShowPrintView(true)}
                onResetDemo={handleResetDemo}
              />
            )}
          </>
        )}
      </main>

      {/* Busy indicator */}
      {busyMessage && (
        <div className="fixed bottom-4 right-4 z-40 rounded-xl border bg-black px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {busyMessage}
        </div>
      )}

      {/* Confirmation Modal for Full Reassign after Publish (PRD Edge Case) */}
      {pendingReassignConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            className="w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-xl"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" strokeWidth={1.5} />
              <div>
                <h2 className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
                  Konfirmasi susun ulang total
                </h2>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Denah saat ini sudah dipublikasikan. Menjalankan <strong>Susun ulang total</strong>{" "}
                  akan mengubah posisi kursi sebanyak{" "}
                  <strong className="font-mono-tabular text-black">
                    {pendingReassignConfirm.changedCount} member
                  </strong>
                  . Gunakan mode ini hanya sebelum member masuk aula, atau pilih{" "}
                  <strong>Isi celah</strong> agar kursi yang sudah diumumkan tidak bergeser.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingReassignConfirm(null)}
                className="h-9 rounded-lg border px-3.5 text-xs font-medium"
                style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDestructiveReassign}
                className="h-9 rounded-lg bg-amber-600 px-4 text-xs font-medium text-white hover:bg-amber-700"
              >
                Ya, susun ulang ({pendingReassignConfirm.changedCount} berubah)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
