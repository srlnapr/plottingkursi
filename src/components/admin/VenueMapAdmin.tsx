"use client";

import React, { useMemo, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  AlertTriangle,
  GripVertical,
  Lock,
  LockOpen,
  MoveHorizontal,
  Search,
  Unlock,
  UserMinus,
  Users,
} from "lucide-react";
import { EventConfig, Member, Team, UnseatedGroup } from "@/lib/types";
import {
  formatSeatCode,
  getSectionDimensions,
  getTeamCompleteness,
  getTotalCapacity,
} from "@/lib/seat-algorithm";

function getCompletenessDotColor(
  kategori: "member" | "umum",
  hadir: number,
  total: number
): string {
  const { kind } = getTeamCompleteness(kategori, hadir, total);
  switch (kind) {
    case "complete":
      return "#16a34a";
    case "solo_1":
      return "#dc2626";
    case "umum":
      return "#ea580c";
    default:
      return "#d97706";
  }
}

interface VenueMapAdminProps {
  config: EventConfig;
  members: Member[];
  teams: Team[];
  unseated: UnseatedGroup[];
  onSwapOrMoveSeat: (sourceMemberId: string, targetSeatCode: string) => void;
  onToggleLock: (memberId: string) => void;
  onUnseatMember: (memberId: string) => void;
  onMoveTeamToRow: (noTim: number, section: string, row: number) => void;
  onUnlockAll: () => void;
}

function DraggableTeamChip({
  noTim,
  namaTim,
  memberCount,
  dotColor,
}: {
  noTim: number;
  namaTim: string;
  memberCount: number;
  dotColor: string;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `team-drag-${noTim}`,
    data: { noTim, namaTim, memberCount },
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`inline-flex cursor-grab items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium select-none active:cursor-grabbing ${
        isDragging ? "opacity-40" : ""
      }`}
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-strong)",
        color: "var(--text-primary)",
      }}
      title="Seret tim ini ke salah satu baris di denah untuk memindahkan seluruh anggota tim sekaligus"
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: dotColor }}
      />
      <span className="truncate max-w-[130px]">{namaTim}</span>
      <span className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
        ({memberCount})
      </span>
    </div>
  );
}

function DroppableRowWrapper({
  section,
  row,
  children,
  isDragActive,
}: {
  section: string;
  row: number;
  children: React.ReactNode;
  isDragActive: boolean;
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: `row-drop-${section}-${row}`,
    data: { section, row },
  });

  return (
    <div
      ref={setNodeRef}
      className="rounded-lg p-1 transition-colors"
      style={{
        backgroundColor: isOver
          ? "var(--accent-soft)"
          : isDragActive
          ? "rgba(26, 115, 232, 0.03)"
          : "transparent",
        outline: isOver ? "1.5px dashed var(--accent)" : "none",
      }}
    >
      {children}
    </div>
  );
}

export function VenueMapAdmin({
  config,
  members,
  teams,
  unseated,
  onSwapOrMoveSeat,
  onToggleLock,
  onUnseatMember,
  onMoveTeamToRow,
  onUnlockAll,
}: VenueMapAdminProps) {
  const { sections, layoutArrangement } = config;
  const totalCapacity = getTotalCapacity(config);
  const leftCols = getSectionDimensions(config, sections[0] ?? "A").seatsPerRow;
  const rightCols = getSectionDimensions(config, sections[1] ?? "B").seatsPerRow;
  const [selectedSourceMemberId, setSelectedSourceMemberId] = useState<string | null>(null);
  const [mobileAdminBlock, setMobileAdminBlock] = useState<string>(sections[0] ?? "A");
  const [searchFilter, setSearchFilter] = useState("");
  const [completenessFilter, setCompletenessFilter] = useState<
    "ALL" | "COMPLETE" | "TWO" | "ONE" | "UMUM"
  >("ALL");
  const [activeDragTeam, setActiveDragTeam] = useState<{
    noTim: number;
    namaTim: string;
    memberCount: number;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const teamByNo = useMemo(() => {
    const map = new Map<number, Team>();
    for (const t of teams) map.set(t.no, t);
    return map;
  }, [teams]);

  const teamCompletenessByNo = useMemo(() => {
    const seatedMap = new Map<number, number>();
    const regMap = new Map<number, number>();
    for (const m of members) {
      if (m.kategori === "member" && m.noTim !== null) {
        regMap.set(m.noTim, (regMap.get(m.noTim) ?? 0) + 1);
        if (m.kursi) seatedMap.set(m.noTim, (seatedMap.get(m.noTim) ?? 0) + 1);
      }
    }
    const out = new Map<number, { hadir: number; total: number }>();
    for (const [noTim, reg] of regMap.entries()) {
      const team = teamByNo.get(noTim);
      out.set(noTim, {
        hadir: seatedMap.get(noTim) ?? 0,
        total: Math.max(team?.jumlahTerdaftar ?? 0, reg),
      });
    }
    return out;
  }, [members, teamByNo]);

  const memberBySeat = useMemo(() => {
    const map = new Map<string, Member>();
    for (const m of members) {
      if (m.kursi) map.set(m.kursi, m);
    }
    return map;
  }, [members]);

  const memberById = useMemo(() => {
    const map = new Map<string, Member>();
    for (const m of members) map.set(m.id, m);
    return map;
  }, [members]);

  const selectedSourceMember = selectedSourceMemberId
    ? memberById.get(selectedSourceMemberId) ?? null
    : null;

  const lockedCount = useMemo(
    () => members.filter((m) => m.terkunci && m.kursi).length,
    [members]
  );

  // Seated teams available for drag-and-drop relocation
  const seatedTeams = useMemo(() => {
    const map = new Map<number, { noTim: number; namaTim: string; pic: string; count: number; sampleSeat: string }>();
    for (const m of members) {
      if (!m.kursi || m.kategori !== "member" || m.noTim === null) continue;
      const existing = map.get(m.noTim);
      if (existing) {
        existing.count++;
      } else {
        const team = teamByNo.get(m.noTim);
        map.set(m.noTim, {
          noTim: m.noTim,
          namaTim: team?.nama ?? m.namaTim,
          pic: team?.pic ?? "-",
          count: 1,
          sampleSeat: m.kursi,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.sampleSeat.localeCompare(b.sampleSeat));
  }, [members, teamByNo]);

  const needle = searchFilter.trim().toLowerCase();

  const handleSeatClick = (seatCode: string) => {
    const occupant = memberBySeat.get(seatCode);

    if (!selectedSourceMemberId) {
      if (occupant) {
        setSelectedSourceMemberId(occupant.id);
      }
      return;
    }

    // Clicking the same member cancels selection
    if (occupant && occupant.id === selectedSourceMemberId) {
      setSelectedSourceMemberId(null);
      return;
    }

    onSwapOrMoveSeat(selectedSourceMemberId, seatCode);
    setSelectedSourceMemberId(null);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { noTim: number; namaTim: string; memberCount: number }
      | undefined;
    if (data) setActiveDragTeam(data);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragTeam(null);
    const activeData = event.active.data.current as { noTim?: number } | undefined;
    const overData = event.over?.data.current as { section?: string; row?: number } | undefined;
    if (activeData?.noTim && overData?.section && overData?.row) {
      onMoveTeamToRow(activeData.noTim, overData.section, overData.row);
    }
  };

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="space-y-4">
        {/* Toolbar: filter + swap state + lock management */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              strokeWidth={1.5}
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="search"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Sorot nama atau tim di denah"
              className="h-9 w-full rounded-lg border pl-9 pr-3 text-xs outline-none"
              style={{
                backgroundColor: "var(--bg-page)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {selectedSourceMember ? (
              <div
                className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  borderColor: "var(--accent)",
                  color: "var(--accent-soft-ink)",
                }}
              >
                <MoveHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>
                  Memindahkan <strong>{selectedSourceMember.nama}</strong>{" "}
                  ({selectedSourceMember.kursi ?? "Belum duduk"}) — klik kursi tujuan
                </span>
                {selectedSourceMember.kursi && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleLock(selectedSourceMember.id);
                        setSelectedSourceMemberId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-white/80 px-2 py-0.5 font-medium text-black hover:bg-white"
                    >
                      {selectedSourceMember.terkunci ? (
                        <>
                          <LockOpen className="h-3 w-3" strokeWidth={1.5} />
                          Buka kunci
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" strokeWidth={1.5} />
                          Kunci
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUnseatMember(selectedSourceMember.id);
                        setSelectedSourceMemberId(null);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-white/80 px-2 py-0.5 font-medium text-red-700 hover:bg-white"
                    >
                      <UserMinus className="h-3 w-3" strokeWidth={1.5} />
                      Kosongkan
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedSourceMemberId(null)}
                  className="underline font-medium"
                >
                  Batal
                </button>
              </div>
            ) : (
              <span style={{ color: "var(--text-muted)" }}>
                Klik satu kursi lalu klik kursi lain untuk menukar atau memindahkan
              </span>
            )}

            {lockedCount > 0 && (
              <button
                type="button"
                onClick={onUnlockAll}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium hover:bg-black/[0.03]"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                <Unlock className="h-3.5 w-3.5" strokeWidth={1.5} />
                Buka {lockedCount} kunci
              </button>
            )}
          </div>

          {/* Admin completeness filter strip */}
          <div className="no-scrollbar flex w-full flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto border-t pt-2.5 text-xs" style={{ borderColor: "var(--border-hairline)" }}>
            <span className="mr-1 shrink-0 font-medium" style={{ color: "var(--text-muted)" }}>
              Penanda tim:
            </span>
            {(
              [
                ["ALL", "Semua", null],
                ["COMPLETE", "Tim lengkap (3/3 & 4/4)", "#16a34a"],
                ["TWO", "Hadir 2 orang", "#d97706"],
                ["ONE", "Hadir 1 orang", "#dc2626"],
                ["UMUM", "Umum", "#ea580c"],
              ] as const
            ).map(([key, label, dot]) => {
              const active = completenessFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCompletenessFilter(active && key !== "ALL" ? "ALL" : key)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? "var(--text-primary)" : "var(--bg-page)",
                    borderColor: active ? "var(--text-primary)" : "var(--border-hairline)",
                    color: active ? "#ffffff" : "var(--text-primary)",
                  }}
                >
                  {dot && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} />}
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* P1 Drag & Drop Team Tray */}
        {seatedTeams.length > 0 && (
          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-medium" style={{ color: "var(--text-primary)" }}>
                <Users className="h-4 w-4" strokeWidth={1.5} style={{ color: "var(--text-muted)" }} />
                <span>Pindah 1 tim sekaligus (Drag &amp; Drop ke baris denah)</span>
              </div>
            </div>
            <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pr-1">
              {seatedTeams
                .filter(
                  (t) =>
                    !needle || t.namaTim.toLowerCase().includes(needle)
                )
                .map((team) => {
                  const counts = teamCompletenessByNo.get(team.noTim);
                  return (
                    <DraggableTeamChip
                      key={team.noTim}
                      noTim={team.noTim}
                      namaTim={team.namaTim}
                      memberCount={team.count}
                      dotColor={getCompletenessDotColor(
                        "member",
                        counts?.hadir ?? team.count,
                        counts?.total ?? team.count
                      )}
                    />
                  );
                })}
            </div>
          </div>
        )}

        {/* Unseated overflow alert & manual placement queue */}
        {unseated.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700" strokeWidth={1.5} />
              <span>
                Belum dapat kursi ({unseated.reduce((s, g) => s + g.members.length, 0)} orang dari{" "}
                {unseated.length} kelompok)
              </span>
            </div>
            <p className="mt-1 text-xs text-amber-900">
              Klik nama di bawah lalu klik kursi kosong pada denah untuk menempatkan secara manual.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {unseated.map((group) => (
                <div
                  key={group.key}
                  className="rounded-lg border border-amber-200 bg-white p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 font-medium text-amber-950">
                    <span className="truncate">{group.namaTim}</span>
                    <span className="font-mono-tabular shrink-0 text-[11px] text-amber-800">
                      {group.members.length} orang
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-amber-700">{group.reason}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {group.members.map((m) => {
                      const active = selectedSourceMemberId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setSelectedSourceMemberId(active ? null : m.id)
                          }
                          className="rounded border px-2 py-0.5 text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: active ? "var(--accent)" : "var(--bg-subtle)",
                            borderColor: active ? "var(--accent)" : "var(--border-hairline)",
                            color: active ? "#ffffff" : "var(--text-primary)",
                          }}
                        >
                          {m.nama}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Architectural Aula Frame matching updated Divisi Event floorplan */}
        <div
          className="rounded-2xl border-2 p-4 space-y-4"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-strong)",
          }}
        >
          {/* Top row: Panggung (2 Speaker + 6 VIP) & Pintu Masuk (top-right!) */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_165px] gap-3 items-stretch">
            <div
              className="rounded-xl border py-2.5 px-4 text-center"
              style={{
                backgroundColor: "var(--bg-subtle)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            >
              <p className="text-xs font-semibold">
                Panggung · {config.venueName} (2 Kursi Speaker · Acha, Nadira, Pak Hanu, Sirvanda, Pak Abed, Pak Yudha)
              </p>
              <p className="mt-0.5 font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
                Blok A &amp; C (9×5 = 45) · Blok B &amp; D (12×4 = 48) · Total {totalCapacity} kursi
              </p>
            </div>
            <div
              className="flex flex-col items-center justify-center rounded-xl border-2 px-3 py-2 text-center"
              style={{
                backgroundColor: "var(--accent-soft)",
                borderColor: "var(--accent)",
                color: "var(--accent-soft-ink)",
              }}
            >
              <span className="text-xs font-semibold">Pintu Masuk ↙</span>
              <span className="text-[10px] opacity-85">Registrasi Ulang di luar</span>
            </div>
          </div>

          {/* Mobile Block Picker (focus 1 block cleanly on phones; all 4 shown on lg+) */}
          <div className="grid grid-cols-4 gap-1.5 lg:hidden">
            {sections.map((sec) => {
              const dim = getSectionDimensions(config, sec);
              const active = mobileAdminBlock === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setMobileAdminBlock(sec)}
                  className="rounded-lg border py-2 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: active ? "var(--accent)" : "var(--bg-page)",
                    borderColor: active ? "var(--accent)" : "var(--border-strong)",
                    color: active ? "#ffffff" : "var(--text-primary)",
                  }}
                >
                  <div>Blok {sec}</div>
                  <div className="font-mono-tabular text-[10px] opacity-80">
                    {dim.seatsPerRow}×{dim.rows}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Middle: 2x2 Proportional Blocks Grid + Right wall landmarks (zero inner scrollbars on desktop!) */}
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_78px] gap-3">
            <div
              className="grid grid-cols-1 gap-3 lg:grid-cols-[var(--admin-grid-cols)]"
              style={
                {
                  "--admin-grid-cols":
                    layoutArrangement === "grid2x2"
                      ? `${leftCols}fr ${rightCols}fr`
                      : "repeat(2, minmax(0, 1fr))",
                } as React.CSSProperties
              }
            >
                {sections.map((section, sectionIdx) => {
                  const dim = getSectionDimensions(config, section);
                  const blockCap = dim.rows * dim.seatsPerRow;
                  const isRightWing =
                    layoutArrangement === "grid2x2" ? sectionIdx % 2 === 1 : sectionIdx >= 2;
                  const occupiedInSec = Array.from({ length: blockCap }).reduce<number>(
                    (acc, _, idx) => {
                      const r = Math.floor(idx / dim.seatsPerRow) + 1;
                      const s = (idx % dim.seatsPerRow) + 1;
                      return acc + (memberBySeat.has(formatSeatCode(section, r, s)) ? 1 : 0);
                    },
                    0
                  );

                  return (
                    <div
                      key={section}
                      className={`rounded-2xl border p-2.5 sm:p-3 ${
                        mobileAdminBlock !== section ? "hidden lg:block" : "block"
                      }`}
                      style={{
                        backgroundColor: isRightWing
                          ? "rgba(252, 231, 243, 0.35)"
                          : "rgba(219, 234, 254, 0.35)",
                        borderColor: isRightWing
                          ? "rgba(219, 39, 119, 0.3)"
                          : "rgba(37, 99, 235, 0.3)",
                      }}
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="font-mono-tabular inline-flex h-5 min-w-5 items-center justify-center rounded px-1.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: isRightWing ? "#fce7f3" : "#dbeafe",
                              color: isRightWing ? "#9d174d" : "#1e40af",
                            }}
                          >
                            {section}
                          </span>
                          <span className="text-xs sm:text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                            Blok {section}
                          </span>
                          <span className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
                            ({dim.seatsPerRow}×{dim.rows})
                          </span>
                        </div>
                        <span className="font-mono-tabular text-[11px] shrink-0" style={{ color: "var(--text-muted)" }}>
                          {occupiedInSec}/{blockCap} terisi
                        </span>
                      </div>

                      <div className="overflow-x-auto lg:overflow-x-visible -mx-1 px-1 pb-1 lg:mx-0 lg:px-0 lg:pb-0">
                        <div className="min-w-[540px] lg:min-w-0">
                          {/* Column numbers */}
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

                          <div className="space-y-[3px]">
                            {Array.from({ length: dim.rows }, (_, rIdx) => {
                              const rowNum = rIdx + 1;
                              return (
                                <DroppableRowWrapper
                                  key={rowNum}
                                  section={section}
                                  row={rowNum}
                                  isDragActive={Boolean(activeDragTeam)}
                                >
                                  <div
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
                                      const occupant = memberBySeat.get(code);
                                      const counts =
                                        occupant && occupant.noTim !== null
                                          ? teamCompletenessByNo.get(occupant.noTim)
                                          : undefined;
                                      const comp = occupant
                                        ? getTeamCompleteness(
                                            occupant.kategori,
                                            counts?.hadir ?? 0,
                                            counts?.total ?? 0
                                          )
                                        : null;
                                      const matchesComp =
                                        completenessFilter === "ALL" ||
                                        (comp !== null &&
                                          ((completenessFilter === "COMPLETE" &&
                                            comp.kind === "complete") ||
                                            (completenessFilter === "TWO" &&
                                              (comp.kind === "partial_2" ||
                                                comp.kind === "partial_other")) ||
                                            (completenessFilter === "ONE" &&
                                              comp.kind === "solo_1") ||
                                            (completenessFilter === "UMUM" &&
                                              comp.kind === "umum")));
                                      const isSelected =
                                        Boolean(occupant) &&
                                        occupant?.id === selectedSourceMemberId;
                                      const isMatch =
                                        Boolean(needle && occupant) &&
                                        (occupant!.nama.toLowerCase().includes(needle) ||
                                          occupant!.namaTim.toLowerCase().includes(needle));
                                      const isDimmed =
                                        (Boolean(needle) && !isMatch) ||
                                        (completenessFilter !== "ALL" && !matchesComp);

                                      return (
                                        <button
                                          key={code}
                                          type="button"
                                          onClick={() => handleSeatClick(code)}
                                          title={
                                            occupant
                                              ? `${code} · ${occupant.nama} (${occupant.namaTim} · ${comp?.label ?? ""})${
                                                  occupant.terkunci ? " [Terkunci]" : ""
                                                }`
                                              : `${code} · Kosong`
                                          }
                                          className="relative flex min-h-[46px] flex-col justify-between overflow-hidden rounded-md border px-1 py-0.5 text-left transition-colors hover:border-blue-500"
                                          style={{
                                            backgroundColor: isSelected
                                              ? "var(--accent)"
                                              : isMatch
                                              ? "var(--accent-soft)"
                                              : occupant
                                              ? occupant.kategori === "umum"
                                                ? "#fef3c7"
                                                : "var(--bg-surface)"
                                              : "rgba(255,255,255,0.75)",
                                            borderColor: isSelected
                                              ? "var(--accent)"
                                              : isMatch
                                              ? "var(--accent)"
                                              : occupant
                                              ? "var(--border-strong)"
                                              : "var(--border-hairline)",
                                            borderLeftWidth: occupant ? "3px" : "1px",
                                            borderLeftColor: isSelected
                                              ? "var(--accent)"
                                              : occupant
                                              ? getCompletenessDotColor(
                                                  occupant.kategori,
                                                  counts?.hadir ?? 0,
                                                  counts?.total ?? 0
                                                )
                                              : "var(--border-hairline)",
                                            color: isSelected ? "#ffffff" : "var(--text-primary)",
                                            opacity: isDimmed ? 0.35 : 1,
                                          }}
                                        >
                                          <div className="flex items-center justify-between gap-0.5">
                                            <span
                                              className="font-mono-tabular text-[7.5px] leading-none"
                                              style={{
                                                color: isSelected
                                                  ? "rgba(255,255,255,0.85)"
                                                  : "var(--text-muted)",
                                              }}
                                            >
                                              {rowNum}-{seatNum}
                                            </span>
                                            <div className="flex items-center gap-0.5">
                                              {comp && (
                                                <span
                                                  className="font-mono-tabular rounded px-0.5 py-[1px] text-[7.5px] font-semibold leading-none"
                                                  style={{
                                                    backgroundColor: isSelected
                                                      ? "rgba(255,255,255,0.22)"
                                                      : comp.kind === "complete"
                                                      ? "#dcfce7"
                                                      : comp.kind === "solo_1"
                                                      ? "#fee2e2"
                                                      : comp.kind === "umum"
                                                      ? "#ffedd5"
                                                      : "#fef3c7",
                                                    color: isSelected
                                                      ? "#ffffff"
                                                      : comp.kind === "complete"
                                                      ? "#166534"
                                                      : comp.kind === "solo_1"
                                                      ? "#991b1b"
                                                      : comp.kind === "umum"
                                                      ? "#9a3412"
                                                      : "#92400e",
                                                  }}
                                                >
                                                  {comp.kind === "umum" ? "U" : comp.shortBadge}
                                                </span>
                                              )}
                                              {occupant?.terkunci && (
                                                <Lock
                                                  className="h-2 w-2 shrink-0"
                                                  strokeWidth={2}
                                                  style={{
                                                    color: isSelected ? "#ffffff" : "var(--accent)",
                                                  }}
                                                />
                                              )}
                                            </div>
                                          </div>

                                          {occupant ? (
                                            <div className="mt-0.5 leading-tight">
                                              <p className="truncate text-[9.5px] font-medium">
                                                {occupant.nama}
                                              </p>
                                              <p
                                                className="truncate text-[8px]"
                                                style={{
                                                  color: isSelected
                                                    ? "rgba(255,255,255,0.8)"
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
                                </DroppableRowWrapper>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Right wall landmarks strip */}
            <div
              className="hidden xl:flex flex-col justify-between gap-2.5 border-l pl-2.5 text-center text-[9.5px]"
              style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
            >
              <div className="rounded-lg border p-1.5 font-medium" style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}>
                <div className="font-semibold">Stand 1</div>
                <div className="text-[8.5px] opacity-80">Inxora</div>
              </div>
              <div className="rounded-lg border p-1.5 font-medium" style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}>
                <div className="font-semibold">Stand 2</div>
                <div className="text-[8.5px] leading-tight opacity-80">Penelitian Pak Yudha</div>
              </div>
              <div
                className="rounded-lg border p-2 font-semibold"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }}
              >
                Pintu Keluar
              </div>
              <div className="rounded-lg border p-1.5 font-medium" style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-strong)" }}>
                <div className="font-semibold">Meja</div>
                <div className="text-[8.5px] opacity-80">Merchandise</div>
              </div>
            </div>
          </div>

          {/* Bottom row: Operator, Area Belakang, Banner TTD Peserta */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span
              className="rounded-lg border px-3 py-1.5 font-medium"
              style={{ backgroundColor: "var(--bg-subtle)", borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              Operator (Kiri Belakang)
            </span>
            <span style={{ color: "var(--text-muted)" }}>Area Belakang / Space Kosong</span>
            <span
              className="rounded-lg border border-dashed px-3 py-1.5 font-medium"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
            >
              Banner TTD Peserta · Meja Merchandise
            </span>
          </div>
        </div>
      </div>

      <DragOverlay>
        {activeDragTeam && (
          <div
            className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold text-white shadow-lg"
            style={{ backgroundColor: "var(--accent)", borderColor: "var(--accent)" }}
          >
            <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>
              {activeDragTeam.namaTim} ({activeDragTeam.memberCount} kursi)
            </span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
