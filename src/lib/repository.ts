import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  writeBatch,
  Firestore,
} from "firebase/firestore";
import { getFirebaseDb, isFirebaseConfigured } from "./firebase-client";
import {
  AdminUser,
  AuditLog,
  DEFAULT_EVENT_CONFIG,
  EventConfig,
  Member,
  PublicSeat,
  SeatVersion,
  Team,
} from "./types";
import { buildPublicSeatsMap } from "./seat-algorithm";

export interface AdminDatasetState {
  config: EventConfig;
  teams: Team[];
  members: Member[];
  publicSeats: Record<string, PublicSeat>;
  versions: SeatVersion[];
  auditLogs: AuditLog[];
  admins: AdminUser[];
}

function makeLog(actor: string, action: string, summary: string): AuditLog {
  const now = new Date().toISOString();
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    actor,
    action,
    summary,
    timestamp: now,
  };
}

async function commitBatchedOps(
  db: Firestore,
  ops: Array<{ type: "set" | "delete"; path: string; data?: Record<string, unknown> }>
) {
  const CHUNK_SIZE = 400; // Strictly below Firestore 500-write batch limit
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.path);
      if (op.type === "set" && op.data) {
        batch.set(ref, op.data);
      } else if (op.type === "delete") {
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

export async function verifyAdminEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (!isFirebaseConfigured) return true;

  const db = getFirebaseDb();
  if (!db) return false;
  try {
    const snap = await getDoc(doc(db, "admins", normalized));
    return snap.exists();
  } catch {
    return false;
  }
}

export const LOCAL_BROWSER_DB_KEY = "gdgoc_tup_local_db_v3";

function readBrowserLocalState(): AdminDatasetState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LOCAL_BROWSER_DB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminDatasetState;
    if (parsed && parsed.config && Array.isArray(parsed.members)) {
      return parsed;
    }
  } catch {
    // Ignore storage corruption
  }
  return null;
}

function writeBrowserLocalState(state: AdminDatasetState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_BROWSER_DB_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export async function loadAdminState(): Promise<AdminDatasetState> {
  if (!isFirebaseConfigured) {
    const cached = readBrowserLocalState();
    if (cached) {
      // Sync browser state back to server local-store opportunistically
      void fetch("/api/local-store", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: cached }),
      }).catch(() => {});
      return cached;
    }
    const res = await fetch("/api/local-store", { cache: "no-store" });
    if (!res.ok) throw new Error("Gagal memuat data lokal.");
    const serverState = (await res.json()) as AdminDatasetState;
    writeBrowserLocalState(serverState);
    return serverState;
  }

  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase tidak terkonfigurasi.");

  const [configSnap, teamsSnap, membersSnap, publicSnap, versionsSnap, logsSnap, adminsSnap] =
    await Promise.all([
      getDoc(doc(db, "config", "event")),
      getDocs(collection(db, "teams")),
      getDocs(collection(db, "members")),
      getDocs(collection(db, "publicSeats")),
      getDocs(query(collection(db, "versions"), orderBy("publishedAt", "desc"), limit(20))),
      getDocs(query(collection(db, "auditLogs"), orderBy("timestamp", "desc"), limit(50))),
      getDocs(collection(db, "admins")),
    ]);

  const config: EventConfig = configSnap.exists()
    ? ({ ...DEFAULT_EVENT_CONFIG, ...configSnap.data() } as EventConfig)
    : DEFAULT_EVENT_CONFIG;

  const teams: Team[] = [];
  teamsSnap.forEach((d) => teams.push(d.data() as Team));
  teams.sort((a, b) => a.no - b.no);

  const members: Member[] = [];
  membersSnap.forEach((d) => members.push(d.data() as Member));
  members.sort((a, b) => a.urutanImport - b.urutanImport);

  const publicSeats: Record<string, PublicSeat> = {};
  publicSnap.forEach((d) => {
    const seat = d.data() as PublicSeat;
    publicSeats[seat.kode] = seat;
  });

  const versions: SeatVersion[] = [];
  versionsSnap.forEach((d) => versions.push(d.data() as SeatVersion));

  const auditLogs: AuditLog[] = [];
  logsSnap.forEach((d) => auditLogs.push(d.data() as AuditLog));

  const admins: AdminUser[] = [];
  adminsSnap.forEach((d) => admins.push(d.data() as AdminUser));

  return { config, teams, members, publicSeats, versions, auditLogs, admins };
}

async function persistLocalState(state: AdminDatasetState): Promise<void> {
  writeBrowserLocalState(state);
  try {
    await fetch("/api/local-store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state }),
    });
  } catch {
    // Browser localStorage already persisted the state even if serverless /tmp is ephemeral
  }
}

export async function resetDemoData(): Promise<AdminDatasetState> {
  if (isFirebaseConfigured) {
    throw new Error("Reset demo hanya tersedia di mode lokal.");
  }
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_BROWSER_DB_KEY);
    } catch {
      // Ignore
    }
  }
  const res = await fetch("/api/local-store", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "reset" }),
  });
  if (!res.ok) throw new Error("Gagal mereset data demo.");
  const fresh = (await res.json()) as AdminDatasetState;
  writeBrowserLocalState(fresh);
  return fresh;
}

export async function saveConfigUpdate(
  current: AdminDatasetState,
  nextConfig: EventConfig,
  actor: string,
  summary: string
): Promise<AdminDatasetState> {
  const updatedConfig: EventConfig = {
    ...nextConfig,
    updatedAt: new Date().toISOString(),
  };
  const log = makeLog(actor, "update_config", summary);
  const nextState: AdminDatasetState = {
    ...current,
    config: updatedConfig,
    auditLogs: [log, ...current.auditLogs].slice(0, 100),
  };

  if (!isFirebaseConfigured) {
    await persistLocalState(nextState);
    return nextState;
  }

  const db = getFirebaseDb()!;
  await setDoc(doc(db, "config", "event"), updatedConfig);
  await setDoc(doc(db, "auditLogs", log.id), log);
  return nextState;
}

export async function saveTeamsAndMembers(
  current: AdminDatasetState,
  teams: Team[],
  members: Member[],
  actor: string,
  action: string,
  summary: string
): Promise<AdminDatasetState> {
  const log = makeLog(actor, action, summary);
  const nextState: AdminDatasetState = {
    ...current,
    teams,
    members,
    auditLogs: [log, ...current.auditLogs].slice(0, 100),
  };

  if (!isFirebaseConfigured) {
    await persistLocalState(nextState);
    return nextState;
  }

  const db = getFirebaseDb()!;
  const ops: Array<{ type: "set" | "delete"; path: string; data?: Record<string, unknown> }> = [];

  // Delete removed teams & members
  const newTeamIds = new Set(teams.map((t) => String(t.no)));
  for (const oldTeam of current.teams) {
    if (!newTeamIds.has(String(oldTeam.no))) {
      ops.push({ type: "delete", path: `teams/${oldTeam.no}` });
    }
  }
  const newMemberIds = new Set(members.map((m) => m.id));
  for (const oldMember of current.members) {
    if (!newMemberIds.has(oldMember.id)) {
      ops.push({ type: "delete", path: `members/${oldMember.id}` });
    }
  }

  for (const t of teams) {
    ops.push({
      type: "set",
      path: `teams/${t.no}`,
      data: {
        no: t.no,
        nama: t.nama,
        pic: t.pic,
        tipe: t.tipe,
        jumlahTerdaftar: t.jumlahTerdaftar,
      },
    });
  }
  for (const m of members) {
    ops.push({
      type: "set",
      path: `members/${m.id}`,
      data: {
        id: m.id,
        nama: m.nama,
        nim: m.nim,
        noTim: m.noTim,
        namaTim: m.namaTim,
        kategori: m.kategori,
        roleDiTim: m.roleDiTim,
        roleTeknis: m.roleTeknis,
        tipe: m.tipe,
        urutanImport: m.urutanImport,
        statusRsvp: m.statusRsvp,
        hadir: m.hadir,
        kursi: m.kursi,
        terkunci: m.terkunci,
      },
    });
  }
  ops.push({
    type: "set",
    path: `auditLogs/${log.id}`,
    data: log as unknown as Record<string, unknown>,
  });

  await commitBatchedOps(db, ops);
  return nextState;
}

export async function saveMembersOnly(
  current: AdminDatasetState,
  members: Member[],
  actor: string,
  action: string,
  summary: string
): Promise<AdminDatasetState> {
  const log = makeLog(actor, action, summary);
  const nextState: AdminDatasetState = {
    ...current,
    members,
    auditLogs: [log, ...current.auditLogs].slice(0, 100),
  };

  if (!isFirebaseConfigured) {
    await persistLocalState(nextState);
    return nextState;
  }

  const db = getFirebaseDb()!;
  const ops: Array<{ type: "set" | "delete"; path: string; data?: Record<string, unknown> }> = [];
  const prevById = new Map(current.members.map((m) => [m.id, m]));
  const nextIds = new Set(members.map((m) => m.id));

  for (const old of current.members) {
    if (!nextIds.has(old.id)) {
      ops.push({ type: "delete", path: `members/${old.id}` });
    }
  }

  // Only write changed members to minimize Firestore write quota
  for (const m of members) {
    const prev = prevById.get(m.id);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(m)) {
      ops.push({
        type: "set",
        path: `members/${m.id}`,
        data: {
          id: m.id,
          nama: m.nama,
          nim: m.nim,
          noTim: m.noTim,
          namaTim: m.namaTim,
          kategori: m.kategori,
          roleDiTim: m.roleDiTim,
          roleTeknis: m.roleTeknis,
          tipe: m.tipe,
          urutanImport: m.urutanImport,
          statusRsvp: m.statusRsvp,
          hadir: m.hadir,
          kursi: m.kursi,
          terkunci: m.terkunci,
        },
      });
    }
  }

  ops.push({
    type: "set",
    path: `auditLogs/${log.id}`,
    data: log as unknown as Record<string, unknown>,
  });

  await commitBatchedOps(db, ops);
  return nextState;
}

export async function publishSeatingPlan(
  current: AdminDatasetState,
  actor: string,
  note: string
): Promise<AdminDatasetState> {
  const now = new Date().toISOString();
  const versionId = now.replace(/[:.]/g, "-");

  const nextPublicSeats = buildPublicSeatsMap(current.members, current.teams);
  const memberSeatMap: Record<string, { kursi: string | null; terkunci: boolean }> = {};

  for (const m of current.members) {
    memberSeatMap[m.id] = { kursi: m.kursi, terkunci: m.terkunci };
  }

  const version: SeatVersion = {
    id: versionId,
    publishedAt: now,
    publishedBy: actor,
    note: note.trim() || `Publikasi (${Object.keys(nextPublicSeats).length} kursi)`,
    seatCount: Object.keys(nextPublicSeats).length,
    seats: nextPublicSeats,
    memberSeatMap,
  };

  const nextConfig: EventConfig = {
    ...current.config,
    status: "published",
    publishedAt: now,
    updatedAt: now,
  };

  const log = makeLog(
    actor,
    "publish",
    `Publikasi denah (${version.seatCount} kursi terisi)${note.trim() ? ` — ${note.trim()}` : ""}`
  );

  const nextState: AdminDatasetState = {
    ...current,
    config: nextConfig,
    publicSeats: nextPublicSeats,
    versions: [version, ...current.versions],
    auditLogs: [log, ...current.auditLogs].slice(0, 100),
  };

  if (!isFirebaseConfigured) {
    await persistLocalState(nextState);
    return nextState;
  }

  const db = getFirebaseDb()!;
  const ops: Array<{ type: "set" | "delete"; path: string; data?: Record<string, unknown> }> = [];

  // Delete obsolete publicSeats docs
  for (const oldKode of Object.keys(current.publicSeats)) {
    if (!nextPublicSeats[oldKode]) {
      ops.push({ type: "delete", path: `publicSeats/${oldKode}` });
    }
  }
  // Write strictly sanitized PublicSeat docs
  for (const [kode, ps] of Object.entries(nextPublicSeats)) {
    ops.push({
      type: "set",
      path: `publicSeats/${kode}`,
      data: {
        kode: ps.kode,
        section: ps.section,
        row: ps.row,
        seat: ps.seat,
        nama: ps.nama,
        namaTim: ps.namaTim,
        noTim: ps.noTim,
        pic: ps.pic || "-",
        hadirTim: ps.hadirTim ?? 0,
        totalTim: ps.totalTim ?? 0,
        kategori: ps.kategori,
      },
    });
  }

  ops.push({
    type: "set",
    path: `versions/${version.id}`,
    data: version as unknown as Record<string, unknown>,
  });
  ops.push({
    type: "set",
    path: `config/event`,
    data: nextConfig as unknown as Record<string, unknown>,
  });
  ops.push({
    type: "set",
    path: `auditLogs/${log.id}`,
    data: log as unknown as Record<string, unknown>,
  });

  await commitBatchedOps(db, ops);
  return nextState;
}

export async function rollbackToVersion(
  current: AdminDatasetState,
  version: SeatVersion,
  actor: string
): Promise<AdminDatasetState> {
  const now = new Date().toISOString();
  const nextMembers = current.members.map((m) => {
    const saved = version.memberSeatMap?.[m.id];
    if (saved) {
      return { ...m, kursi: saved.kursi, terkunci: saved.terkunci };
    }
    // Fallback match by publicSeats nama+tim if memberSeatMap didn't exist
    const seatMatch = Object.values(version.seats).find(
      (s) => s.nama === m.nama && s.noTim === m.noTim
    );
    return { ...m, kursi: seatMatch?.kode ?? null };
  });

  const nextPublicSeats = { ...version.seats };
  const nextConfig: EventConfig = {
    ...current.config,
    status: "published",
    publishedAt: now,
    updatedAt: now,
  };

  const log = makeLog(
    actor,
    "rollback",
    `Rollback denah ke versi ${version.publishedAt} (${version.seatCount} kursi)`
  );

  const nextState: AdminDatasetState = {
    ...current,
    config: nextConfig,
    members: nextMembers,
    publicSeats: nextPublicSeats,
    auditLogs: [log, ...current.auditLogs].slice(0, 100),
  };

  if (!isFirebaseConfigured) {
    await persistLocalState(nextState);
    return nextState;
  }

  const db = getFirebaseDb()!;
  const ops: Array<{ type: "set" | "delete"; path: string; data?: Record<string, unknown> }> = [];

  for (const oldKode of Object.keys(current.publicSeats)) {
    if (!nextPublicSeats[oldKode]) {
      ops.push({ type: "delete", path: `publicSeats/${oldKode}` });
    }
  }
  for (const [kode, ps] of Object.entries(nextPublicSeats)) {
    ops.push({
      type: "set",
      path: `publicSeats/${kode}`,
      data: {
        kode: ps.kode,
        section: ps.section,
        row: ps.row,
        seat: ps.seat,
        nama: ps.nama,
        namaTim: ps.namaTim,
        noTim: ps.noTim,
        pic: ps.pic || "-",
        hadirTim: ps.hadirTim ?? 0,
        totalTim: ps.totalTim ?? 0,
        kategori: ps.kategori,
      },
    });
  }
  for (const m of nextMembers) {
    ops.push({
      type: "set",
      path: `members/${m.id}`,
      data: m as unknown as Record<string, unknown>,
    });
  }
  ops.push({
    type: "set",
    path: `config/event`,
    data: nextConfig as unknown as Record<string, unknown>,
  });
  ops.push({
    type: "set",
    path: `auditLogs/${log.id}`,
    data: log as unknown as Record<string, unknown>,
  });

  await commitBatchedOps(db, ops);
  return nextState;
}
