"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Check,
  Compass,
  Contrast,
  Copy,
  Hash,
  ImageDown,
  MapPin,
  Search,
  Share2,
  Shield,
  Users,
  X,
} from "lucide-react";
import { EventConfig, PublicSeat } from "@/lib/types";
import {
  describeDirectionFromEntrance,
  describeSeatLocation,
  getTeamCompleteness,
} from "@/lib/seat-algorithm";
import { exportFullVenuePng, ExportPngMode, exportSingleBlockPng } from "@/lib/export-png";
import { AdminDatasetState, LOCAL_BROWSER_DB_KEY } from "@/lib/repository";
import { CompletenessFilter, VenueMapPublic } from "./VenueMapPublic";

interface PublicSeatingClientProps {
  config: EventConfig;
  seats: PublicSeat[];
  mode: "firebase" | "demo";
  initialSeatCode?: string | null;
  initialTeamNo?: number | null;
}

const LAST_SEAT_STORAGE_KEY = "gdgoc_tup_last_seat_v1";
const HIGH_CONTRAST_STORAGE_KEY = "gdgoc_tup_high_contrast_v1";

function formatIndonesianDateTime(iso: string | null): string {
  if (!iso) return "-";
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

export function PublicSeatingClient({
  config: serverConfig,
  seats: serverSeats,
  mode,
  initialSeatCode = null,
  initialTeamNo = null,
}: PublicSeatingClientProps) {
  const [liveConfig, setLiveConfig] = useState<EventConfig>(serverConfig);
  const [liveSeats, setLiveSeats] = useState<PublicSeat[]>(serverSeats);

  // In demo/local mode (without Firebase env vars), reflect Admin publishes stored in browser localStorage immediately
  useEffect(() => {
    if (mode !== "demo") return;
    const syncFromLocalStorage = () => {
      try {
        const raw = localStorage.getItem(LOCAL_BROWSER_DB_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as AdminDatasetState;
        if (parsed?.config && parsed?.publicSeats) {
          setLiveConfig(parsed.config);
          setLiveSeats(
            parsed.config.status === "published" ? Object.values(parsed.publicSeats) : []
          );
        }
      } catch {
        // Ignore
      }
    };
    syncFromLocalStorage();
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_BROWSER_DB_KEY) syncFromLocalStorage();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [mode]);

  const config = liveConfig;
  const seats = liveSeats;
  const isPublished = config.status === "published";

  const [searchMode, setSearchMode] = useState<"name" | "nim">("name");
  const [queryText, setQueryText] = useState("");
  const [nimInput, setNimInput] = useState("");
  const [nimLoading, setNimLoading] = useState(false);
  const [nimError, setNimError] = useState<string | null>(null);
  const [nimNotFound, setNimNotFound] = useState(false);

  const [selectedSeatCode, setSelectedSeatCode] = useState<string | null>(initialSeatCode);
  const [completenessFilter, setCompletenessFilter] = useState<CompletenessFilter>("ALL");
  const [highContrast, setHighContrast] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState(false);

  const handleExportFullPng = async (exportMode: ExportPngMode = "full") => {
    setExportingPng(true);
    try {
      await exportFullVenuePng({ config, seats, mode: exportMode });
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportBlockPng = async (section: string, exportMode: ExportPngMode = "full") => {
    setExportingPng(true);
    try {
      await exportSingleBlockPng(config, seats, section, exportMode);
    } finally {
      setExportingPng(false);
    }
  };

  // Restore saved high contrast preference and last looked-up seat
  useEffect(() => {
    try {
      const savedContrast = localStorage.getItem(HIGH_CONTRAST_STORAGE_KEY);
      if (savedContrast === "1") {
        setHighContrast(true);
        document.documentElement.classList.add("high-contrast");
      }

      if (!initialSeatCode && !initialTeamNo && isPublished) {
        const savedCode = localStorage.getItem(LAST_SEAT_STORAGE_KEY);
        if (savedCode && seats.some((s) => s.kode === savedCode)) {
          setSelectedSeatCode(savedCode);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [initialSeatCode, initialTeamNo, isPublished, seats]);

  const toggleHighContrast = () => {
    const next = !highContrast;
    setHighContrast(next);
    if (next) {
      document.documentElement.classList.add("high-contrast");
    } else {
      document.documentElement.classList.remove("high-contrast");
    }
    try {
      localStorage.setItem(HIGH_CONTRAST_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore
    }
  };

  const seatByCode = useMemo(() => {
    const map = new Map<string, PublicSeat>();
    for (const s of seats) map.set(s.kode, s);
    return map;
  }, [seats]);

  // Count seats & distinct teams by completeness bucket (Complete 3/3 or 4/4, 2 attending, 1 attending, Umum)
  const completenessStats = useMemo(() => {
    const completeTeams = new Set<number>();
    const twoTeams = new Set<number>();
    const oneTeams = new Set<number>();
    let completeSeats = 0;
    let twoSeats = 0;
    let oneSeats = 0;
    let umumSeats = 0;

    for (const s of seats) {
      const { kind } = getTeamCompleteness(s.kategori, s.hadirTim, s.totalTim);
      if (kind === "complete") {
        completeSeats++;
        if (s.noTim !== null) completeTeams.add(s.noTim);
      } else if (kind === "partial_2" || kind === "partial_other") {
        twoSeats++;
        if (s.noTim !== null) twoTeams.add(s.noTim);
      } else if (kind === "solo_1") {
        oneSeats++;
        if (s.noTim !== null) oneTeams.add(s.noTim);
      } else {
        umumSeats++;
      }
    }

    return {
      completeSeats,
      completeTeams: completeTeams.size,
      twoSeats,
      twoTeams: twoTeams.size,
      oneSeats,
      oneTeams: oneTeams.size,
      umumSeats,
    };
  }, [seats]);

  const teamSeatsForRoute = useMemo(() => {
    if (initialTeamNo === null) return [];
    return seats
      .filter((s) => s.noTim === initialTeamNo)
      .sort((a, b) => a.kode.localeCompare(b.kode));
  }, [seats, initialTeamNo]);

  const selectedSeat = useMemo(() => {
    if (!selectedSeatCode) return null;
    return seatByCode.get(selectedSeatCode) ?? null;
  }, [selectedSeatCode, seatByCode]);

  const teammates = useMemo(() => {
    if (selectedSeat) {
      if (selectedSeat.kategori === "umum" || selectedSeat.noTim === null) {
        return [];
      }
      return seats
        .filter((s) => s.noTim === selectedSeat.noTim && s.kode !== selectedSeat.kode)
        .sort((a, b) => a.kode.localeCompare(b.kode));
    }
    if (initialTeamNo !== null) {
      return teamSeatsForRoute;
    }
    return [];
  }, [selectedSeat, seats, initialTeamNo, teamSeatsForRoute]);

  const teammateSeatCodes = useMemo(() => {
    return new Set(teammates.map((t) => t.kode));
  }, [teammates]);

  // Fast LO search: matches member name, team name, or seat code (>= 2 chars)
  const trimmedQuery = queryText.trim();
  const searchResults = useMemo(() => {
    if (!isPublished || searchMode !== "name" || trimmedQuery.length < 2) return [];
    const needle = trimmedQuery.toLowerCase();
    return seats
      .filter(
        (s) =>
          s.nama.toLowerCase().includes(needle) ||
          s.namaTim.toLowerCase().includes(needle) ||
          s.kode.toLowerCase().includes(needle)
      )
      .sort((a, b) => {
        const aStarts = a.nama.toLowerCase().startsWith(needle) ? 0 : 1;
        const bStarts = b.nama.toLowerCase().startsWith(needle) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.nama.localeCompare(b.nama, "id");
      })
      .slice(0, 12);
  }, [isPublished, searchMode, trimmedQuery, seats]);

  const selectMemberSeat = (seat: PublicSeat) => {
    setSelectedSeatCode(seat.kode);
    setQueryText("");
    setNimError(null);
    setNimNotFound(false);
    try {
      localStorage.setItem(LAST_SEAT_STORAGE_KEY, seat.kode);
    } catch {
      // Ignore
    }
  };

  const handleNimSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPublished) return;
    const cleaned = nimInput.trim();
    if (cleaned.length < 4) {
      setNimError("Masukkan minimal 4 karakter NIM.");
      return;
    }
    setNimLoading(true);
    setNimError(null);
    setNimNotFound(false);

    try {
      const res = await fetch("/api/public/lookup-nim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nim: cleaned }),
      });
      const data = (await res.json()) as {
        found?: boolean;
        kode?: string;
        error?: string;
      };

      if (!res.ok) {
        setNimError(data.error ?? "Gagal mencari NIM.");
      } else if (data.found && data.kode) {
        const foundSeat = seatByCode.get(data.kode);
        if (foundSeat) {
          selectMemberSeat(foundSeat);
          setNimInput("");
        } else {
          setNimNotFound(true);
        }
      } else {
        setNimNotFound(true);
      }
    } catch {
      setNimError("Koneksi terganggu. Coba cari dengan nama atau nama tim.");
    } finally {
      setNimLoading(false);
    }
  };

  const copyShareLink = async (urlPath: string, key: string) => {
    try {
      const fullUrl = `${window.location.origin}${urlPath}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore
    }
  };

  const showNotRegistered =
    isPublished &&
    ((searchMode === "name" && trimmedQuery.length >= 2 && searchResults.length === 0) ||
      (searchMode === "nim" && nimNotFound));

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar: Core Team / LO Guide + Admin Link */}
      <header
        className="sticky top-0 z-20 border-b backdrop-blur-sm"
        style={{
          backgroundColor: "color-mix(in srgb, var(--bg-surface) 92%, transparent)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <span
              className="font-mono-tabular inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: "var(--accent)" }}
            >
              GD
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  {config.eventName}
                </p>
                <span
                  className="hidden sm:inline-block rounded-md px-2 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-soft-ink)",
                  }}
                >
                  Core Team / LO
                </span>
              </div>
              <p className="truncate text-xs" style={{ color: "var(--text-muted)" }}>
                {config.venueName} · {config.eventDate}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isPublished && (
              <>
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={() => handleExportFullPng("team_only")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-black/[0.03] disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--accent)",
                    color: "var(--accent)",
                  }}
                  title="Unduh denah resolusi tinggi hanya nama tim (tanpa nama orang)"
                >
                  <ImageDown className="h-4 w-4" strokeWidth={1.5} />
                  <span className="hidden sm:inline">
                    {exportingPng ? "Membuat..." : "PNG Tim"}
                  </span>
                  <span className="sm:hidden">Tim</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPng}
                  onClick={() => handleExportFullPng("full")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-black/[0.03] disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                  title="Unduh denah lengkap dengan nama member + nama tim (PNG UHD)"
                >
                  <ImageDown className="h-4 w-4" strokeWidth={1.5} />
                  <span className="hidden sm:inline">
                    {exportingPng ? "Membuat..." : "PNG Lengkap"}
                  </span>
                  <span className="sm:hidden">PNG</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={toggleHighContrast}
              aria-pressed={highContrast}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors"
              style={{
                backgroundColor: highContrast ? "var(--text-primary)" : "var(--bg-surface)",
                borderColor: "var(--border-strong)",
                color: highContrast ? "#ffffff" : "var(--text-primary)",
              }}
              title="Mode kontras tinggi untuk layar di aula yang terang"
            >
              <Contrast className="h-4 w-4" strokeWidth={1.5} />
              <span className="hidden md:inline">Kontras tinggi</span>
            </button>
            <Link
              href="/admin"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 text-xs font-medium transition-colors hover:bg-black/[0.03]"
              style={{
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            >
              <Shield className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Admin</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content (wide 1680px shell so all 9+12 columns fit cleanly without scrollbars on desktop) */}
      <main className="mx-auto w-full max-w-[1680px] flex-1 space-y-5 px-3 py-5 sm:px-5">
        {mode === "demo" && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: "var(--border-hairline)",
              color: "var(--text-secondary)",
            }}
          >
            <span>
              Mode Lokal aktif (295 member / 97 tim dari sheet asli). Isi variabel Firebase di{" "}
              <code className="font-mono-tabular font-medium">.env.local</code> untuk produksi.
            </span>
            <Link
              href="/admin"
              className="font-medium underline"
              style={{ color: "var(--accent)" }}
            >
              Kelola di Panel Admin
            </Link>
          </div>
        )}

        {/* Unpublished state */}
        {!isPublished ? (
          <div
            className="mx-auto max-w-lg rounded-2xl border p-8 text-center"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div
              className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl"
              style={{ backgroundColor: "var(--bg-subtle)", color: "var(--text-secondary)" }}
            >
              <MapPin className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <h1 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
              Denah kursi belum dipublikasikan
            </h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Admin sedang menyusun plotting kursi untuk {config.eventName}. Setelah dipublikasikan
              dari Panel Admin, seluruh Core Team / LO dapat melihat nama member di setiap kursi.
            </p>
            <div className="mt-5">
              <Link
                href="/admin"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-medium text-white"
                style={{ backgroundColor: "var(--accent)" }}
              >
                <Shield className="h-4 w-4" strokeWidth={1.5} />
                Buka Panel Admin
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Search & PIC Filter Console for Core Team / LO */}
            <section
              className="rounded-2xl border p-4 sm:p-5 space-y-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="text-lg font-semibold sm:text-xl" style={{ color: "var(--text-primary)" }}>
                    Panduan Denah Kursi · Core Team / LO
                  </h1>
                  <p className="text-xs sm:text-sm" style={{ color: "var(--text-secondary)" }}>
                    Cari nama member, tim, atau kode kursi, atau klik langsung nama pada denah untuk mengarahkan peserta
                  </p>
                </div>

                {/* Mode switcher: Nama / Tim / Kode vs NIM */}
                <div
                  className="inline-flex rounded-lg border p-0.5 text-xs"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode("name");
                      setNimError(null);
                      setNimNotFound(false);
                    }}
                    className="rounded-md px-3 py-1.5 font-medium transition-colors"
                    style={{
                      backgroundColor: searchMode === "name" ? "var(--bg-surface)" : "transparent",
                      color: searchMode === "name" ? "var(--text-primary)" : "var(--text-muted)",
                    }}
                  >
                    Nama / Tim / Kursi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchMode("nim");
                      setQueryText("");
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium transition-colors"
                    style={{
                      backgroundColor: searchMode === "nim" ? "var(--bg-surface)" : "transparent",
                      color: searchMode === "nim" ? "var(--text-primary)" : "var(--text-muted)",
                    }}
                  >
                    <Hash className="h-3.5 w-3.5" strokeWidth={1.5} />
                    NIM
                  </button>
                </div>
              </div>

              {searchMode === "name" ? (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                    strokeWidth={1.5}
                    style={{ color: "var(--text-muted)" }}
                  />
                  <input
                    type="search"
                    value={queryText}
                    onChange={(e) => setQueryText(e.target.value)}
                    placeholder="Cari nama member, nama tim, atau kode kursi (mis. B-3-5)"
                    aria-label="Cari nama member, nama tim, atau kode kursi"
                    autoComplete="off"
                    className="h-11 w-full rounded-xl border pl-10 pr-10 text-base outline-none transition-colors focus:ring-2"
                    style={{
                      backgroundColor: "var(--bg-page)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                    }}
                  />
                  {queryText && (
                    <button
                      type="button"
                      onClick={() => setQueryText("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <X className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleNimSearch} className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Hash
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
                      strokeWidth={1.5}
                      style={{ color: "var(--text-muted)" }}
                    />
                    <input
                      type="text"
                      value={nimInput}
                      onChange={(e) => {
                        setNimInput(e.target.value);
                        setNimError(null);
                        setNimNotFound(false);
                      }}
                      placeholder="Masukkan NIM peserta (dicek aman via server)"
                      aria-label="Masukkan NIM"
                      autoComplete="off"
                      className="font-mono-tabular h-11 w-full rounded-xl border pl-10 pr-3 text-base outline-none transition-colors focus:ring-2"
                      style={{
                        backgroundColor: "var(--bg-page)",
                        borderColor: "var(--border-strong)",
                        color: "var(--text-primary)",
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={nimLoading}
                    className="h-11 shrink-0 rounded-xl px-5 text-sm font-medium text-white transition-colors disabled:opacity-60"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    {nimLoading ? "Mencari..." : "Cek kursi"}
                  </button>
                </form>
              )}

              {/* Team Completeness Filter Chips (Complete 3/3 & 4/4 vs 2 vs 1 vs Umum) */}
              <div className="no-scrollbar flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs">
                <span className="mr-1 shrink-0 font-medium" style={{ color: "var(--text-muted)" }}>
                  Kelengkapan tim:
                </span>
                {(
                  [
                    ["ALL", `Semua (${seats.length})`, null],
                    [
                      "COMPLETE",
                      `Tim lengkap 3/3 & 4/4 (${completenessStats.completeTeams} tim · ${completenessStats.completeSeats})`,
                      "#16a34a",
                    ],
                    [
                      "TWO",
                      `Hadir 2 orang (${completenessStats.twoTeams} tim · ${completenessStats.twoSeats})`,
                      "#d97706",
                    ],
                    [
                      "ONE",
                      `Hadir 1 orang (${completenessStats.oneTeams} tim · ${completenessStats.oneSeats})`,
                      "#dc2626",
                    ],
                    ["UMUM", `Umum (${completenessStats.umumSeats})`, "#ea580c"],
                  ] as Array<[CompletenessFilter, string, string | null]>
                ).map(([key, label, dotColor]) => {
                  const active = completenessFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        setCompletenessFilter(active && key !== "ALL" ? "ALL" : key)
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 sm:py-1 font-medium transition-colors"
                      style={{
                        backgroundColor: active ? "var(--text-primary)" : "var(--bg-page)",
                        borderColor: active ? "var(--text-primary)" : "var(--border-hairline)",
                        color: active ? "#ffffff" : "var(--text-primary)",
                      }}
                    >
                      {dotColor && (
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                      )}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {nimError && <p className="text-sm text-red-700">{nimError}</p>}

              {/* Search results dropdown list */}
              {searchMode === "name" && searchResults.length > 0 && (
                <ul
                  className="divide-y overflow-hidden rounded-xl border"
                  style={{
                    borderColor: "var(--border-hairline)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  {searchResults.map((item) => {
                    const comp = getTeamCompleteness(item.kategori, item.hadirTim, item.totalTim);
                    return (
                      <li key={item.kode}>
                        <button
                          type="button"
                          onClick={() => selectMemberSeat(item)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-black/[0.03]"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                              {item.nama}
                            </p>
                            <p className="truncate text-xs" style={{ color: "var(--text-muted)" }}>
                              {item.namaTim}
                              {item.noTim !== null ? ` · Tim #${item.noTim}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className="font-mono-tabular rounded px-1.5 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor:
                                  comp.kind === "complete"
                                    ? "#dcfce7"
                                    : comp.kind === "solo_1"
                                    ? "#fee2e2"
                                    : "#fef3c7",
                                color:
                                  comp.kind === "complete"
                                    ? "#166534"
                                    : comp.kind === "solo_1"
                                    ? "#991b1b"
                                    : "#92400e",
                              }}
                            >
                              {comp.shortBadge}
                            </span>
                            <span
                              className="font-mono-tabular rounded-lg border px-2.5 py-1 text-xs font-semibold"
                              style={{
                                backgroundColor: "var(--accent-soft)",
                                borderColor: "var(--accent)",
                                color: "var(--accent-soft-ink)",
                              }}
                            >
                              {item.kode}
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {showNotRegistered && (
                <div
                  className="rounded-xl border px-4 py-3 text-sm"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border-strong)",
                    color: "var(--text-primary)",
                  }}
                >
                  Peserta tidak ditemukan di denah. Arahkan ke meja registrasi atau konfirmasi ke
                  Admin untuk penempatan mode Isi celah.
                </div>
              )}
            </section>

            {/* Team Direct Link Banner (/tim/[no]) when no specific member selected yet */}
            {initialTeamNo !== null && !selectedSeat && (
              <section
                className="rounded-2xl border p-5"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--accent)",
                  borderWidth: "1.5px",
                }}
              >
                {teamSeatsForRoute.length === 0 ? (
                  <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                    Tim #{initialTeamNo} belum memiliki kursi di denah yang dipublikasikan.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium" style={{ color: "var(--accent)" }}>
                          Tim #{initialTeamNo}
                        </p>
                        <h2 className="mt-0.5 text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
                          {teamSeatsForRoute[0].namaTim}
                        </h2>
                        <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                          Pilih salah satu anggota di bawah untuk menyorot posisi kursinya
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyShareLink(`/tim/${initialTeamNo}`, "team-route")}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
                        style={{
                          borderColor: "var(--border-strong)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {copiedKey === "team-route" ? (
                          <>
                            <Check className="h-4 w-4" strokeWidth={1.5} />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Share2 className="h-4 w-4" strokeWidth={1.5} />
                            Salin link tim
                          </>
                        )}
                      </button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
                      {teamSeatsForRoute.map((memberSeat) => (
                        <button
                          key={memberSeat.kode}
                          type="button"
                          onClick={() => selectMemberSeat(memberSeat)}
                          className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors hover:bg-black/[0.03]"
                          style={{ borderColor: "var(--border-hairline)" }}
                        >
                          <span className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                            {memberSeat.nama}
                          </span>
                          <span
                            className="font-mono-tabular shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent-soft-ink)",
                            }}
                          >
                            {memberSeat.kode}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* LO Seat Direction Card */}
            {selectedSeat && (
              <section
                aria-label="Kartu arahan kursi terpilih"
                className="overflow-hidden rounded-2xl border"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--accent)",
                  borderWidth: "1.5px",
                }}
              >
                <div className="grid gap-0 md:grid-cols-[210px_1fr]">
                  {/* Left ticket stub */}
                  <div
                    className="flex flex-col justify-between p-5 text-white"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <span className="text-xs font-medium text-white/85">Kode kursi</span>
                    <div className="my-2">
                      <p className="font-mono-tabular text-4xl font-semibold tracking-tight">
                        {selectedSeat.kode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSeatCode(null);
                        try {
                          localStorage.removeItem(LAST_SEAT_STORAGE_KEY);
                        } catch {
                          // Ignore
                        }
                      }}
                      className="inline-flex w-fit items-center gap-1 rounded-md bg-white/15 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-white/25"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Tutup sorotan
                    </button>
                  </div>

                  {/* Right body: LO guidance info */}
                  <div className="flex flex-col justify-between gap-3 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
                          {selectedSeat.nama}
                        </h2>
                        <p className="mt-0.5 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                          {describeSeatLocation(selectedSeat.kode)}
                        </p>
                        <p
                          className="mt-1.5 inline-flex items-center gap-1.5 text-xs"
                          style={{ color: "var(--accent)" }}
                        >
                          <Compass className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          <span>{describeDirectionFromEntrance(selectedSeat.kode)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyShareLink(`/?kursi=${encodeURIComponent(selectedSeat.kode)}`, "seat")
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
                          style={{
                            borderColor: "var(--border-strong)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {copiedKey === "seat" ? (
                            <>
                              <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Link kursi
                            </>
                          )}
                        </button>

                        {selectedSeat.noTim !== null && (
                          <Link
                            href={`/tim/${selectedSeat.noTim}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium"
                            style={{
                              borderColor: "var(--border-strong)",
                              color: "var(--text-primary)",
                            }}
                          >
                            <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Halaman tim
                          </Link>
                        )}
                      </div>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-3 text-xs sm:text-sm"
                      style={{ borderColor: "var(--border-hairline)" }}
                    >
                      <span>
                        <span style={{ color: "var(--text-muted)" }}>Tim: </span>
                        <strong style={{ color: "var(--text-primary)" }}>
                          {selectedSeat.namaTim}
                        </strong>
                        {selectedSeat.noTim !== null && (
                          <span
                            className="font-mono-tabular ml-1 text-xs"
                            style={{ color: "var(--text-muted)" }}
                          >
                            (#{selectedSeat.noTim})
                          </span>
                        )}
                      </span>
                      {(() => {
                        const comp = getTeamCompleteness(
                          selectedSeat.kategori,
                          selectedSeat.hadirTim,
                          selectedSeat.totalTim
                        );
                        return (
                          <span
                            className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold"
                            style={{
                              backgroundColor:
                                comp.kind === "complete"
                                  ? "#dcfce7"
                                  : comp.kind === "solo_1"
                                  ? "#fee2e2"
                                  : "#fef3c7",
                              color:
                                comp.kind === "complete"
                                  ? "#166534"
                                  : comp.kind === "solo_1"
                                  ? "#991b1b"
                                  : "#92400e",
                            }}
                          >
                            {comp.label}
                          </span>
                        );
                      })()}
                    </div>

                    {teammates.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                          Teman setim di aula ({teammates.length})
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {teammates.map((mate) => (
                            <button
                              key={mate.kode}
                              type="button"
                              onClick={() => selectMemberSeat(mate)}
                              className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors hover:bg-black/[0.03]"
                              style={{
                                borderColor: "var(--border-hairline)",
                                backgroundColor: "var(--bg-page)",
                              }}
                            >
                              <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                                {mate.nama}
                              </span>
                              <span
                                className="font-mono-tabular font-semibold"
                                style={{ color: "var(--accent)" }}
                              >
                                {mate.kode}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Venue Map with Member Names Inside Every Seat */}
            <VenueMapPublic
              config={config}
              seats={seats}
              selectedSeatCode={selectedSeatCode}
              teammateSeatCodes={teammateSeatCodes}
              completenessFilter={completenessFilter}
              onSelectSeat={selectMemberSeat}
              onExportBlockPng={handleExportBlockPng}
            />
          </>
        )}
      </main>

      {/* Footer */}
      <footer
        className="mt-8 border-t py-4"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        <div
          className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 text-xs sm:px-6"
          style={{ color: "var(--text-muted)" }}
        >
          <span>GDGoC Telkom University Purwokerto · Panduan Core Team / LO · {config.venueName}</span>
          <span className="tabular-nums">
            Terakhir diperbarui:{" "}
            {formatIndonesianDateTime(config.publishedAt ?? config.updatedAt)}
          </span>
        </div>
      </footer>
    </div>
  );
}
