import {
  DEFAULT_EVENT_CONFIG,
  EventConfig,
  Member,
  PublicSeat,
  SeatVersion,
  Team,
} from "./types";
import { assignSeats, buildPublicSeatsMap } from "./seat-algorithm";
import sheetSeed from "./sheet-seed.json";

/**
 * Loads the sanitized real GDGoC TUP Onboarding dataset (from the official sheet):
 * - 295 registered members across 97 teams (71 Tim + 26 Individual; 4 teams of 4 + 93 teams of 3)
 * - 158 Bevy RSVP registrants (147 matched to Data Member incl. notrezz -> Rezfatih Dhita Putra + 11 Umum)
 * - Strictly sanitized: zero WhatsApp, Email, Universitas, Invite Code, or WA Group Link stored.
 * - Complete teams (3/3 & 4/4) prioritized to front rows.
 */
export function generatePrdDemoDataset(): {
  config: EventConfig;
  teams: Team[];
  members: Member[];
  publicSeats: Record<string, PublicSeat>;
  versions: SeatVersion[];
} {
  const teams: Team[] = sheetSeed.teams.map((t) => ({ ...t }));
  const members: Member[] = (sheetSeed.members as Member[]).map((m) => ({
    ...m,
    kursi: null,
    terkunci: false,
  }));

  const config: EventConfig = {
    ...DEFAULT_EVENT_CONFIG,
    layoutArrangement: "grid2x2",
    status: "published",
    publishedAt: "2026-12-18T21:15:00+07:00",
    updatedAt: "2026-12-18T21:15:00+07:00",
  };

  const assignment = assignSeats({
    members,
    teams,
    layout: config,
    attendanceFilter: "rsvp_ya",
    mode: "full_reassign",
  });

  const memberSeatMap: Record<string, { kursi: string | null; terkunci: boolean }> = {};
  for (const m of members) {
    m.kursi = assignment.memberSeats[m.id] ?? null;
    memberSeatMap[m.id] = { kursi: m.kursi, terkunci: m.terkunci };
  }

  const publicSeats = buildPublicSeatsMap(members, teams);
  const seatedCount = Object.keys(publicSeats).length;

  const initialVersion: SeatVersion = {
    id: "2026-12-16T21-00-00",
    publishedAt: config.publishedAt!,
    publishedBy: "serlin@gdgoctup.org",
    note: `Data sheet asli (${seatedCount} kursi terisi dari 97 tim)`,
    seatCount: seatedCount,
    seats: { ...publicSeats },
    memberSeatMap,
  };

  return {
    config,
    teams,
    members,
    publicSeats,
    versions: [initialVersion],
  };
}
