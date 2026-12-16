import {
  AssignmentMode,
  AttendanceFilter,
  EventConfig,
  Member,
  PublicSeat,
  SeatAssignmentResult,
  SeatCoordinate,
  Team,
  UnseatedGroup,
} from "./types";

export function formatSeatCode(section: string, row: number, seat: number): string {
  return `${section}-${row}-${seat}`;
}

export function parseSeatCode(kode: string): SeatCoordinate | null {
  const parts = kode.trim().split("-");
  if (parts.length !== 3) return null;
  const [section, rowStr, seatStr] = parts;
  const row = Number(rowStr);
  const seat = Number(seatStr);
  if (!section || !Number.isInteger(row) || !Number.isInteger(seat) || row < 1 || seat < 1) {
    return null;
  }
  return { kode: formatSeatCode(section, row, seat), section, row, seat };
}

export function describeSeatLocation(kode: string): string {
  const parsed = parseSeatCode(kode);
  if (!parsed) return kode;
  return `Blok ${parsed.section}, baris ${parsed.row} dari depan, kursi ${parsed.seat} dari kiri`;
}

export function describeDirectionFromEntrance(kode: string): string {
  const parsed = parseSeatCode(kode);
  if (!parsed) return "";
  switch (parsed.section) {
    case "A":
      return "Dari Pintu Masuk (kanan belakang): maju ke bagian depan, lalu ke blok kiri depan (Blok A).";
    case "B":
      return "Dari Pintu Masuk (kanan belakang): jalan lurus ke depan di sisi kanan (Blok B).";
    case "C":
      return "Dari Pintu Masuk (kanan belakang): menyeberang lorong tengah ke blok kiri belakang (Blok C).";
    case "D":
      return "Dari Pintu Masuk (kanan belakang): langsung di blok kanan belakang dekat meja registrasi (Blok D).";
    default:
      return `Arahkan peserta ke Blok ${parsed.section}, baris ${parsed.row}, kursi ${parsed.seat}.`;
  }
}

export function isMemberAttending(member: Member, filter: AttendanceFilter): boolean {
  switch (filter) {
    case "rsvp_ya":
      return member.statusRsvp === "rsvp_ya";
    case "rsvp_ya_atau_hadir":
      return member.statusRsvp === "rsvp_ya" || member.hadir;
    case "hadir_saja":
      return member.hadir;
  }
}

export function sortMembersWithinTeam(members: Member[]): Member[] {
  return [...members].sort((a, b) => {
    const aIsLeader = a.roleDiTim.trim().toLowerCase() === "leader" ? 0 : 1;
    const bIsLeader = b.roleDiTim.trim().toLowerCase() === "leader" ? 0 : 1;
    if (aIsLeader !== bIsLeader) return aIsLeader - bIsLeader;
    if (a.urutanImport !== b.urutanImport) return a.urutanImport - b.urutanImport;
    return a.nama.localeCompare(b.nama, "id");
  });
}

export type TeamCompletenessKind = "complete" | "partial_2" | "solo_1" | "partial_other" | "umum";

export function getTeamCompleteness(
  kategori: "member" | "umum",
  hadirTim: number,
  totalTim: number
): {
  kind: TeamCompletenessKind;
  shortBadge: string;
  label: string;
} {
  if (kategori === "umum" || totalTim <= 0) {
    return { kind: "umum", shortBadge: "Umum", label: "Peserta Umum" };
  }
  const ratio = `${hadirTim}/${totalTim}`;
  if (hadirTim >= totalTim) {
    return {
      kind: "complete",
      shortBadge: ratio,
      label: `Tim lengkap (${ratio} hadir)`,
    };
  }
  if (hadirTim === 1) {
    return {
      kind: "solo_1",
      shortBadge: ratio,
      label: `Hadir 1 orang (${ratio} · kurang ${totalTim - hadirTim})`,
    };
  }
  if (hadirTim === 2) {
    return {
      kind: "partial_2",
      shortBadge: ratio,
      label: `Hadir 2 orang (${ratio} · kurang ${totalTim - hadirTim})`,
    };
  }
  return {
    kind: "partial_other",
    shortBadge: ratio,
    label: `Kurang ${totalTim - hadirTim} (${ratio} hadir)`,
  };
}

export function buildPublicSeat(
  member: Member,
  kode: string,
  pic = "-",
  hadirTim = 0,
  totalTim = 0
): PublicSeat | null {
  const parsed = parseSeatCode(kode);
  if (!parsed) return null;
  const isUmum = member.kategori === "umum" || member.noTim === null;
  return {
    kode: parsed.kode,
    section: parsed.section,
    row: parsed.row,
    seat: parsed.seat,
    nama: member.nama,
    namaTim: isUmum ? "Umum" : member.namaTim || "Umum",
    noTim: isUmum ? null : member.noTim,
    pic: isUmum ? "-" : pic || "-",
    hadirTim: isUmum ? 0 : hadirTim,
    totalTim: isUmum ? 0 : totalTim,
    kategori: member.kategori,
  };
}

/**
 * Helper to construct a full Record<kode, PublicSeat> with accurate hadirTim & totalTim counts
 * for every seated member.
 */
export function buildPublicSeatsMap(
  members: Member[],
  teams: Team[]
): Record<string, PublicSeat> {
  const teamByNo = new Map(teams.map((t) => [t.no, t]));
  const seatedCountByTeam = new Map<number, number>();
  const registeredCountByTeam = new Map<number, number>();

  for (const m of members) {
    if (m.kategori === "member" && m.noTim !== null) {
      registeredCountByTeam.set(m.noTim, (registeredCountByTeam.get(m.noTim) ?? 0) + 1);
      if (m.kursi) {
        seatedCountByTeam.set(m.noTim, (seatedCountByTeam.get(m.noTim) ?? 0) + 1);
      }
    }
  }

  const out: Record<string, PublicSeat> = {};
  for (const m of members) {
    if (!m.kursi) continue;
    const team = m.noTim !== null ? teamByNo.get(m.noTim) : undefined;
    const pic = team?.pic ?? "-";
    const hadirTim = m.noTim !== null ? seatedCountByTeam.get(m.noTim) ?? 0 : 0;
    const totalTim =
      m.noTim !== null
        ? Math.max(team?.jumlahTerdaftar ?? 0, registeredCountByTeam.get(m.noTim) ?? 0)
        : 0;
    const ps = buildPublicSeat(m, m.kursi, pic, hadirTim, totalTim);
    if (ps) out[ps.kode] = ps;
  }
  return out;
}

interface RowSlot {
  section: string;
  sectionIndex: number;
  row: number;
  globalRowIndex: number;
  /** length = seatsPerRow, value = memberId or null (or "__RESERVED__" for absent published seat) */
  seats: (string | null)[];
}

export interface AssignSeatsOptions {
  members: Member[];
  teams: Team[];
  layout: Pick<EventConfig, "sections" | "rowsPerSection" | "seatsPerRow">;
  attendanceFilter: AttendanceFilter;
  mode: AssignmentMode;
  /**
   * Optional seat codes that were already published and must remain untouched
   * in fill_gaps mode (e.g. an RSVP'd member who didn't check in on H-day).
   */
  reservedSeatCodes?: Set<string>;
}

/**
 * Pure deterministic seating assignment engine.
 * Implements all rules from PRD "Aturan penempatan kursi":
 * 1. Team size = attending members only (0 attending skipped).
 * 2. Team is never split across rows or sections.
 * 3. Filling order: sections[0..n] -> row 1..R -> seat 1..S.
 * 4. Team order: largest attending size first (4,3,2,1), then PIC asc, then team no asc.
 * 5. Row selection: first-fit row with enough contiguous free seats (fills trailing gaps first).
 * 6. Intra-team order: Leader first, then Data Member import order.
 * 7. Locked seats (and all existing seats in fill_gaps mode) are never moved.
 * 8. Walk-in teammate of an already-seated team tries adjacent seat in same row, else nearest free seat.
 * 9. Umum placed after all teams, grouped contiguously in next available seats.
 * 10. Overflow goes to `unseated` without silently splitting any team.
 */
export function assignSeats(options: AssignSeatsOptions): SeatAssignmentResult {
  const { members, teams, layout, attendanceFilter, mode, reservedSeatCodes } = options;
  const { sections, rowsPerSection, seatsPerRow } = layout;
  const totalCapacity = sections.length * rowsPerSection * seatsPerRow;

  const teamByNo = new Map<number, Team>();
  for (const t of teams) {
    teamByNo.set(t.no, t);
  }

  // Build row grid in filling order
  const rows: RowSlot[] = [];
  const rowLookup = new Map<string, RowSlot>();
  sections.forEach((section, sectionIndex) => {
    for (let r = 1; r <= rowsPerSection; r++) {
      const slot: RowSlot = {
        section,
        sectionIndex,
        row: r,
        globalRowIndex: rows.length,
        seats: Array(seatsPerRow).fill(null),
      };
      rows.push(slot);
      rowLookup.set(`${section}-${r}`, slot);
    }
  });

  const memberSeats: Record<string, string | null> = {};
  const seatToMemberId: Record<string, string> = {};
  const originalSeatByMember = new Map<string, string | null>();
  for (const m of members) {
    originalSeatByMember.set(m.id, m.kursi);
    memberSeats[m.id] = null;
  }

  const placeAt = (slot: RowSlot, seatIdx: number, memberId: string) => {
    const code = formatSeatCode(slot.section, slot.row, seatIdx + 1);
    slot.seats[seatIdx] = memberId;
    memberSeats[memberId] = code;
    seatToMemberId[code] = memberId;
  };

  // Step 1: Lock immovable seats
  // - In fill_gaps: EVERY currently seated member keeps their seat; also any reservedSeatCodes stay blocked.
  // - In full_reassign: ONLY explicitly locked (`terkunci === true`) AND attending members (or explicitly locked seats) keep their seats.
  const lockedMemberIds = new Set<string>();
  const lockedTeamRows = new Map<number, { slot: RowSlot; seatIndices: number[] }[]>();

  for (const m of members) {
    const shouldKeepSeat =
      m.kursi !== null &&
      (mode === "fill_gaps" ? true : m.terkunci && isMemberAttending(m, attendanceFilter));

    if (shouldKeepSeat && m.kursi) {
      const coord = parseSeatCode(m.kursi);
      if (coord && coord.seat >= 1 && coord.seat <= seatsPerRow) {
        const slot = rowLookup.get(`${coord.section}-${coord.row}`);
        if (slot && slot.seats[coord.seat - 1] === null) {
          placeAt(slot, coord.seat - 1, m.id);
          lockedMemberIds.add(m.id);
          if (m.kategori === "member" && m.noTim !== null) {
            const list = lockedTeamRows.get(m.noTim) ?? [];
            const existing = list.find((entry) => entry.slot === slot);
            if (existing) {
              existing.seatIndices.push(coord.seat - 1);
            } else {
              list.push({ slot, seatIndices: [coord.seat - 1] });
            }
            lockedTeamRows.set(m.noTim, list);
          }
        }
      }
    }
  }

  // Reserve published seats of absent members in fill_gaps mode so no one else takes them
  if (mode === "fill_gaps" && reservedSeatCodes) {
    for (const code of reservedSeatCodes) {
      const coord = parseSeatCode(code);
      if (!coord || coord.seat < 1 || coord.seat > seatsPerRow) continue;
      const slot = rowLookup.get(`${coord.section}-${coord.row}`);
      if (slot && slot.seats[coord.seat - 1] === null) {
        slot.seats[coord.seat - 1] = "__RESERVED__";
      }
    }
  }

  // Step 2: Gather attending members who still need a seat
  const attendingMembers = members.filter((m) => isMemberAttending(m, attendanceFilter));
  const membersNeedingSeat = attendingMembers.filter((m) => !lockedMemberIds.has(m.id));

  // Separate regular teams vs Umum
  const teamBuckets = new Map<number, Member[]>();
  const umumPending: Member[] = [];

  for (const m of membersNeedingSeat) {
    if (m.kategori === "umum" || m.noTim === null) {
      umumPending.push(m);
    } else {
      const list = teamBuckets.get(m.noTim) ?? [];
      list.push(m);
      teamBuckets.set(m.noTim, list);
    }
  }

  const unseated: UnseatedGroup[] = [];

  // Helper: find first contiguous free run of length `size` in a row
  const findContiguousRunInRow = (slot: RowSlot, size: number): number | null => {
    let runStart = -1;
    let runLen = 0;
    for (let i = 0; i < seatsPerRow; i++) {
      if (slot.seats[i] === null) {
        if (runStart === -1) runStart = i;
        runLen++;
        if (runLen === size) return runStart;
      } else {
        runStart = -1;
        runLen = 0;
      }
    }
    return null;
  };

  // Helper: find nearest single free seat to a target row & seat index
  const findNearestFreeSeat = (
    targetRowIdx: number,
    targetSeatIdx: number
  ): { slot: RowSlot; seatIdx: number } | null => {
    let best: { slot: RowSlot; seatIdx: number; dist: number } | null = null;
    for (const slot of rows) {
      for (let i = 0; i < seatsPerRow; i++) {
        if (slot.seats[i] !== null) continue;
        const rowDiff = Math.abs(slot.globalRowIndex - targetRowIdx);
        const seatDiff = Math.abs(i - targetSeatIdx);
        // Strongly prefer same row first, then adjacent rows
        const dist = rowDiff * 100 + seatDiff;
        if (!best || dist < best.dist) {
          best = { slot, seatIdx: i, dist };
        }
      }
    }
    return best ? { slot: best.slot, seatIdx: best.seatIdx } : null;
  };

  // Step 3A: Handle walk-in members whose team ALREADY has locked/seated teammates (fill_gaps or manual locks)
  const partialTeams: number[] = [];
  for (const [noTim] of teamBuckets) {
    if (lockedTeamRows.has(noTim)) {
      partialTeams.push(noTim);
    }
  }
  partialTeams.sort((a, b) => a - b);

  for (const noTim of partialTeams) {
    const incoming = sortMembersWithinTeam(teamBuckets.get(noTim) ?? []);
    teamBuckets.delete(noTim);
    const teamMeta = teamByNo.get(noTim);
    const lockedEntries = lockedTeamRows.get(noTim) ?? [];
    const anchor = lockedEntries[0];

    const remainingUnplaced: Member[] = [];

    for (const member of incoming) {
      let placed = false;

      // Try adjacent seat in same row as teammates first
      if (anchor) {
        const minIdx = Math.min(...anchor.seatIndices);
        const maxIdx = Math.max(...anchor.seatIndices);
        const candidates: number[] = [];
        // Prefer directly right, then directly left, then other seats in same row ordered by distance
        for (let offset = 1; offset < seatsPerRow; offset++) {
          if (maxIdx + offset < seatsPerRow) candidates.push(maxIdx + offset);
          if (minIdx - offset >= 0) candidates.push(minIdx - offset);
        }
        for (const seatIdx of candidates) {
          if (anchor.slot.seats[seatIdx] === null) {
            placeAt(anchor.slot, seatIdx, member.id);
            anchor.seatIndices.push(seatIdx);
            placed = true;
            break;
          }
        }
      }

      // If no seat in teammates' row, place at nearest available seat without moving teammates
      if (!placed && anchor) {
        const anchorSeat = Math.max(...anchor.seatIndices);
        const nearest = findNearestFreeSeat(anchor.slot.globalRowIndex, anchorSeat);
        if (nearest) {
          placeAt(nearest.slot, nearest.seatIdx, member.id);
          placed = true;
        }
      }

      if (!placed) {
        remainingUnplaced.push(member);
      }
    }

    if (remainingUnplaced.length > 0) {
      unseated.push({
        key: `team-${noTim}`,
        noTim,
        namaTim: teamMeta?.nama ?? remainingUnplaced[0].namaTim,
        pic: teamMeta?.pic ?? "-",
        kategori: "member",
        members: remainingUnplaced,
        reason: "Kapasitas kursi aula sudah penuh",
      });
    }
  }

  // Count registered members per team so we know which teams are 100% complete (e.g. 3/3 or 4/4)
  const registeredCountByTeam = new Map<number, number>();
  for (const m of members) {
    if (m.kategori === "member" && m.noTim !== null) {
      registeredCountByTeam.set(m.noTim, (registeredCountByTeam.get(m.noTim) ?? 0) + 1);
    }
  }

  // Step 3B: Sort remaining full teams:
  // 1. Complete teams (3/3, 4/4 — all registered members attending) prioritized to the front!
  // 2. Largest attending size desc (4, 3, 2, 1)
  // 3. PIC asc -> team no asc
  interface TeamJob {
    noTim: number;
    namaTim: string;
    pic: string;
    isComplete: boolean;
    members: Member[];
  }

  const teamJobs: TeamJob[] = [];
  for (const [noTim, bucket] of teamBuckets.entries()) {
    if (bucket.length === 0) continue;
    const teamMeta = teamByNo.get(noTim);
    const registeredSize = Math.max(
      teamMeta?.jumlahTerdaftar ?? 0,
      registeredCountByTeam.get(noTim) ?? 0
    );
    const isComplete = registeredSize > 0 && bucket.length >= registeredSize;
    teamJobs.push({
      noTim,
      namaTim: teamMeta?.nama ?? bucket[0].namaTim,
      pic: teamMeta?.pic ?? "ZZZ",
      isComplete,
      members: sortMembersWithinTeam(bucket),
    });
  }

  teamJobs.sort((a, b) => {
    if (a.isComplete !== b.isComplete) {
      return a.isComplete ? -1 : 1;
    }
    if (b.members.length !== a.members.length) {
      return b.members.length - a.members.length;
    }
    const picCmp = a.pic.localeCompare(b.pic, "id", { sensitivity: "base" });
    if (picCmp !== 0) return picCmp;
    return a.noTim - b.noTim;
  });

  // Step 4: First-fit row placement for teams (never split a team)
  for (const job of teamJobs) {
    const teamSize = job.members.length;
    let placed = false;

    if (teamSize <= seatsPerRow) {
      for (const slot of rows) {
        const startIdx = findContiguousRunInRow(slot, teamSize);
        if (startIdx !== null) {
          job.members.forEach((member, idx) => {
            placeAt(slot, startIdx + idx, member.id);
          });
          placed = true;
          break;
        }
      }
    }

    if (!placed) {
      unseated.push({
        key: `team-${job.noTim}`,
        noTim: job.noTim,
        namaTim: job.namaTim,
        pic: job.pic === "ZZZ" ? "-" : job.pic,
        kategori: "member",
        members: job.members,
        reason:
          teamSize > seatsPerRow
            ? `Ukuran tim (${teamSize}) melebihi jumlah kursi per baris (${seatsPerRow})`
            : `Tidak ada baris dengan ${teamSize} kursi bersebelahan yang kosong`,
      });
    }
  }

  // Step 5: Place Umum AFTER all teams, grouped together in next available seats
  if (umumPending.length > 0) {
    const sortedUmum = [...umumPending].sort((a, b) => {
      if (a.urutanImport !== b.urutanImport) return a.urutanImport - b.urutanImport;
      return a.nama.localeCompare(b.nama, "id");
    });

    // Find the last occupied seat position across all rows so Umum can sit grouped contiguously after teams
    let lastOccupiedFlatIdx = -1;
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      for (let sIdx = 0; sIdx < seatsPerRow; sIdx++) {
        if (rows[rIdx].seats[sIdx] !== null) {
          lastOccupiedFlatIdx = rIdx * seatsPerRow + sIdx;
        }
      }
    }

    // Collect free seats after lastOccupiedFlatIdx first (for contiguous Umum grouping)
    const tailFreeSeats: { slot: RowSlot; seatIdx: number }[] = [];
    const earlierFreeSeats: { slot: RowSlot; seatIdx: number }[] = [];

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      for (let sIdx = 0; sIdx < seatsPerRow; sIdx++) {
        if (rows[rIdx].seats[sIdx] !== null) continue;
        const flatIdx = rIdx * seatsPerRow + sIdx;
        if (flatIdx > lastOccupiedFlatIdx) {
          tailFreeSeats.push({ slot: rows[rIdx], seatIdx: sIdx });
        } else {
          earlierFreeSeats.push({ slot: rows[rIdx], seatIdx: sIdx });
        }
      }
    }

    // Use tail seats first so Umum sits together as one block; if tail runs out, fill earlier free seats
    const umumSeatOrder = [...tailFreeSeats, ...earlierFreeSeats];
    const unseatedUmum: Member[] = [];

    sortedUmum.forEach((member, idx) => {
      const target = umumSeatOrder[idx];
      if (target) {
        placeAt(target.slot, target.seatIdx, member.id);
      } else {
        unseatedUmum.push(member);
      }
    });

    if (unseatedUmum.length > 0) {
      unseated.push({
        key: "umum",
        noTim: null,
        namaTim: "Umum",
        pic: "-",
        kategori: "umum",
        members: unseatedUmum,
        reason: "Kapasitas kursi aula sudah penuh",
      });
    }
  }

  // Compute stats
  let changedSeatCount = 0;
  for (const m of members) {
    const prev = originalSeatByMember.get(m.id) ?? null;
    const next = memberSeats[m.id] ?? null;
    if (prev !== next) changedSeatCount++;
  }

  const seatedCount = Object.keys(seatToMemberId).length;
  const unseatedCount = unseated.reduce((sum, g) => sum + g.members.length, 0);
  const usedRows = rows.filter((slot) =>
    slot.seats.some((cell) => cell !== null && cell !== "__RESERVED__")
  ).length;

  return {
    memberSeats,
    seatToMemberId,
    unseated,
    stats: {
      totalCapacity,
      attendingCount: attendingMembers.length,
      seatedCount,
      unseatedCount,
      changedSeatCount,
      usedRows,
    },
  };
}
