import fs from "fs";
import os from "os";
import path from "path";
import {
  AdminUser,
  AuditLog,
  EventConfig,
  Member,
  PublicSeat,
  SeatVersion,
  Team,
} from "./types";
import { generatePrdDemoDataset } from "./demo-data";

export interface LocalDatabaseState {
  config: EventConfig;
  teams: Team[];
  members: Member[];
  publicSeats: Record<string, PublicSeat>;
  versions: SeatVersion[];
  auditLogs: AuditLog[];
  admins: AdminUser[];
}

const DB_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), "gdgoc-plottingkursi-db.json")
  : path.join(process.cwd(), ".local-demo-db.json");

let memoryState: LocalDatabaseState | null = null;

function createInitialState(): LocalDatabaseState {
  const seed = generatePrdDemoDataset();
  return {
    config: seed.config,
    teams: seed.teams,
    members: seed.members,
    publicSeats: seed.publicSeats,
    versions: seed.versions,
    auditLogs: [
      {
        id: "log-init-1",
        actor: "serlin@gdgoctup.org",
        action: "publish",
        summary: `Data sheet asli GDGoC TUP dimuat (295 member, 97 tim, ${Object.keys(seed.publicSeats).length} kursi dipublikasikan)`,
        timestamp: seed.config.publishedAt ?? new Date().toISOString(),
      },
    ],
    admins: [
      {
        email: "serlin@gdgoctup.org",
        name: "Serlin Aprilia (Demo Admin)",
        role: "admin",
        addedAt: "2026-12-16T08:00:00+07:00",
      },
      {
        email: "admin@gdgoctup.org",
        name: "Core Team Education & Event",
        role: "admin",
        addedAt: "2026-12-16T08:00:00+07:00",
      },
    ],
  };
}

export function readLocalDb(): LocalDatabaseState {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, "utf-8");
      const parsed = JSON.parse(raw) as LocalDatabaseState;
      if (parsed && parsed.config && Array.isArray(parsed.members)) {
        memoryState = parsed;
        return parsed;
      }
    }
  } catch {
    // Fall back to in-memory / initial seed
  }
  if (memoryState) return memoryState;
  const initial = createInitialState();
  writeLocalDb(initial);
  return initial;
}

export function writeLocalDb(state: LocalDatabaseState): void {
  memoryState = state;
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), "utf-8");
  } catch {
    // Graceful fallback when running on read-only serverless filesystem
  }
}

export function resetLocalDb(): LocalDatabaseState {
  const fresh = createInitialState();
  writeLocalDb(fresh);
  return fresh;
}
