export type LayoutArrangement = "row" | "grid2x2";
export type EventPublishStatus = "draft" | "published";
export type RsvpStatus = "rsvp_ya" | "rsvp_tidak" | "belum_rsvp";
export type MemberCategory = "member" | "umum";
export type AttendanceFilter = "rsvp_ya" | "rsvp_ya_atau_hadir" | "hadir_saja";
export type AssignmentMode = "fill_gaps" | "full_reassign";

export interface EventConfig {
  eventName: string;
  venueName: string;
  eventDate: string;
  sections: string[]; // e.g. ["A", "B", "C", "D"]
  rowsPerSection: number; // default 8
  seatsPerRow: number; // default 6
  layoutArrangement: LayoutArrangement; // default "row"
  status: EventPublishStatus;
  publishedAt: string | null;
  updatedAt: string;
}

export interface Team {
  no: number;
  nama: string;
  pic: string;
  tipe: string; // "Tim" | "Individual"
  jumlahTerdaftar: number;
}

export interface Member {
  id: string;
  nama: string;
  nim: string;
  noTim: number | null;
  namaTim: string;
  kategori: MemberCategory;
  roleDiTim: string; // "Leader" | "Anggota" | ""
  roleTeknis: string; // "HACKER" | "HIPSTER" | "HUSTLER" | ""
  tipe: string; // "Tim" | "Individual" | "Umum"
  urutanImport: number;
  statusRsvp: RsvpStatus;
  hadir: boolean;
  kursi: string | null; // e.g. "B-3-5"
  terkunci: boolean;
}

/**
 * Strictly sanitized seat record exposed to Core Team / LO view.
 * NEVER includes NIM, WhatsApp, email, university, or technical role.
 */
export interface PublicSeat {
  kode: string; // "B-3-5"
  section: string; // "B"
  row: number; // 1..8
  seat: number; // 1..6
  nama: string;
  namaTim: string;
  noTim: number | null;
  pic: string; // e.g. "Indra" or "-" for Umum
  hadirTim: number; // attending/seated members in this team (0 for Umum)
  totalTim: number; // registered members in this team, e.g. 3 or 4 (0 for Umum)
  kategori: MemberCategory;
}

export interface SeatVersion {
  id: string; // timestamp string
  publishedAt: string;
  publishedBy: string;
  note: string;
  seatCount: number;
  seats: Record<string, PublicSeat>;
  memberSeatMap: Record<string, { kursi: string | null; terkunci: boolean }>;
}

export interface AdminUser {
  email: string;
  name?: string;
  role: "admin";
  addedAt: string;
}

export interface AuditLog {
  id: string;
  actor: string;
  action: string;
  summary: string;
  timestamp: string;
}

export interface SeatCoordinate {
  kode: string;
  section: string;
  row: number;
  seat: number;
}

export interface UnseatedGroup {
  key: string;
  noTim: number | null;
  namaTim: string;
  pic: string;
  kategori: MemberCategory;
  members: Member[];
  reason: string;
}

export interface SeatAssignmentResult {
  /** Updated seat code per member ID (for all input members) */
  memberSeats: Record<string, string | null>;
  /** Seat code -> Member ID */
  seatToMemberId: Record<string, string>;
  /** Teams / individuals who could not be placed */
  unseated: UnseatedGroup[];
  /** Stats summary */
  stats: {
    totalCapacity: number;
    attendingCount: number;
    seatedCount: number;
    unseatedCount: number;
    changedSeatCount: number;
    usedRows: number;
  };
}

export interface CsvImportIssue {
  row: number;
  field: string;
  message: string;
  rawValue?: string;
}

export interface MemberImportResult {
  teams: Team[];
  members: Member[];
  issues: CsvImportIssue[];
  ignoredSensitiveColumns: string[];
}

export interface RsvpImportResult {
  updatedMembers: Member[];
  matchedByNim: number;
  matchedByNameTeam: number;
  newUmum: Member[];
  totalRows: number;
  rsvpYesCount: number;
  rsvpNoCount: number;
  issues: CsvImportIssue[];
}

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  eventName: "Onboarding Member GDGoC TUP",
  venueName: "Aula Rachmat Effendi",
  eventDate: "Sabtu, 19 Desember 2026",
  sections: ["A", "B", "C", "D"],
  rowsPerSection: 8,
  seatsPerRow: 6,
  layoutArrangement: "grid2x2",
  status: "draft",
  publishedAt: null,
  updatedAt: new Date().toISOString(),
};
