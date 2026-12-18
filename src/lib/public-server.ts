import { getAdminDb, isFirebaseAdminConfigured } from "./firebase-admin";
import { isFirebaseConfigured } from "./firebase-client";
import { readLocalDb } from "./local-store";
import { DEFAULT_EVENT_CONFIG, EventConfig, PublicSeat } from "./types";
import { normalizeNim } from "./csv";

export interface PublicSeatingPayload {
  config: EventConfig;
  seats: PublicSeat[];
  mode: "firebase" | "demo";
}

function sanitizePublicSeat(raw: Record<string, unknown>): PublicSeat | null {
  if (typeof raw.kode !== "string" || typeof raw.nama !== "string") return null;
  const kategori = raw.kategori === "umum" ? "umum" : "member";
  return {
    kode: raw.kode,
    section: typeof raw.section === "string" ? raw.section : raw.kode.split("-")[0] ?? "A",
    row: typeof raw.row === "number" ? raw.row : Number(raw.kode.split("-")[1] ?? 1),
    seat: typeof raw.seat === "number" ? raw.seat : Number(raw.kode.split("-")[2] ?? 1),
    nama: raw.nama,
    namaTim: typeof raw.namaTim === "string" ? raw.namaTim : "Umum",
    noTim: typeof raw.noTim === "number" ? raw.noTim : null,
    pic: typeof raw.pic === "string" && raw.pic.trim() ? raw.pic : "-",
    hadirTim: kategori === "umum" ? 0 : typeof raw.hadirTim === "number" ? raw.hadirTim : 0,
    totalTim: kategori === "umum" ? 0 : typeof raw.totalTim === "number" ? raw.totalTim : 0,
    kategori,
  };
}

function sanitizeEventConfig(raw: Record<string, unknown> | undefined): EventConfig {
  if (!raw) return DEFAULT_EVENT_CONFIG;
  let sectionConfigs: EventConfig["sectionConfigs"] = DEFAULT_EVENT_CONFIG.sectionConfigs;
  if (raw.sectionConfigs && typeof raw.sectionConfigs === "object" && !Array.isArray(raw.sectionConfigs)) {
    const parsedMap: Record<string, { rows: number; seatsPerRow: number }> = {};
    for (const [k, v] of Object.entries(raw.sectionConfigs as Record<string, unknown>)) {
      if (v && typeof v === "object") {
        const entry = v as { rows?: unknown; seatsPerRow?: unknown };
        if (typeof entry.rows === "number" && typeof entry.seatsPerRow === "number") {
          parsedMap[k] = { rows: entry.rows, seatsPerRow: entry.seatsPerRow };
        }
      }
    }
    if (Object.keys(parsedMap).length > 0) {
      sectionConfigs = parsedMap;
    }
  }
  return {
    eventName: typeof raw.eventName === "string" ? raw.eventName : DEFAULT_EVENT_CONFIG.eventName,
    venueName: typeof raw.venueName === "string" ? raw.venueName : DEFAULT_EVENT_CONFIG.venueName,
    eventDate: typeof raw.eventDate === "string" ? raw.eventDate : DEFAULT_EVENT_CONFIG.eventDate,
    sections:
      Array.isArray(raw.sections) && raw.sections.length > 0
        ? raw.sections.filter((s): s is string => typeof s === "string")
        : DEFAULT_EVENT_CONFIG.sections,
    rowsPerSection:
      typeof raw.rowsPerSection === "number" ? raw.rowsPerSection : DEFAULT_EVENT_CONFIG.rowsPerSection,
    seatsPerRow:
      typeof raw.seatsPerRow === "number" ? raw.seatsPerRow : DEFAULT_EVENT_CONFIG.seatsPerRow,
    sectionConfigs,
    layoutArrangement: raw.layoutArrangement === "row" ? "row" : "grid2x2",
    status: raw.status === "published" ? "published" : "draft",
    publishedAt: typeof raw.publishedAt === "string" ? raw.publishedAt : null,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : DEFAULT_EVENT_CONFIG.updatedAt,
  };
}

export async function getPublicSeatingData(): Promise<PublicSeatingPayload> {
  // 1. Firebase Admin SDK path (recommended production path)
  if (isFirebaseAdminConfigured) {
    const db = getAdminDb();
    if (db) {
      const configSnap = await db.doc("config/event").get();
      const config = sanitizeEventConfig(configSnap.data());

      if (config.status !== "published") {
        return { config, seats: [], mode: "firebase" };
      }

      const seatsSnap = await db.collection("publicSeats").get();
      const seats: PublicSeat[] = [];
      seatsSnap.forEach((doc) => {
        const sanitized = sanitizePublicSeat(doc.data());
        if (sanitized) seats.push(sanitized);
      });
      return { config, seats, mode: "firebase" };
    }
  }

  // 2. Fallback to Firestore REST API when only client Firebase env is set
  if (isFirebaseConfigured) {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
    try {
      const cfgRes = await fetch(`${base}/config/event`, { next: { revalidate: 30 } });
      if (cfgRes.ok) {
        const cfgJson = await cfgRes.json();
        const fields = parseRestFields(cfgJson.fields);
        const config = sanitizeEventConfig(fields);
        if (config.status !== "published") {
          return { config, seats: [], mode: "firebase" };
        }
        const seatsRes = await fetch(`${base}/publicSeats?pageSize=300`, {
          next: { revalidate: 30 },
        });
        const seats: PublicSeat[] = [];
        if (seatsRes.ok) {
          const seatsJson = await seatsRes.json();
          const docs = Array.isArray(seatsJson.documents) ? seatsJson.documents : [];
          for (const d of docs) {
            const parsed = sanitizePublicSeat(parseRestFields(d.fields));
            if (parsed) seats.push(parsed);
          }
        }
        return { config, seats, mode: "firebase" };
      }
    } catch {
      // Fall through to default draft if unreachable
    }
    return { config: DEFAULT_EVENT_CONFIG, seats: [], mode: "firebase" };
  }

  // 3. Demo / Local Mode
  const local = readLocalDb();
  const config = sanitizeEventConfig(local.config as unknown as Record<string, unknown>);
  if (config.status !== "published") {
    return { config, seats: [], mode: "demo" };
  }
  const seats = Object.values(local.publicSeats)
    .map((s) => sanitizePublicSeat(s as unknown as Record<string, unknown>))
    .filter((s): s is PublicSeat => s !== null);

  return { config, seats, mode: "demo" };
}

/**
 * Server-side NIM lookup (P1).
 * NEVER exposes NIM in response — returns only the seat code and public display info.
 */
export async function lookupSeatByNimServer(rawNim: string): Promise<{
  status: "found" | "not_found" | "unpublished" | "unavailable";
  seat?: PublicSeat;
  message?: string;
}> {
  const targetNim = normalizeNim(rawNim);
  if (targetNim.length < 4) {
    return { status: "not_found", message: "Masukkan minimal 4 karakter NIM." };
  }

  // 1. Firebase Admin SDK
  if (isFirebaseAdminConfigured) {
    const db = getAdminDb();
    if (db) {
      const configSnap = await db.doc("config/event").get();
      const config = sanitizeEventConfig(configSnap.data());
      if (config.status !== "published") {
        return { status: "unpublished", message: "Denah kursi belum dibuka." };
      }

      // Query exact NIM first; fallback scan if formatting differs (non-standard NIMs noted in PRD)
      const exactSnap = await db
        .collection("members")
        .where("nim", "==", rawNim.trim())
        .limit(5)
        .get();

      let matchedSeatCode: string | null = null;
      exactSnap.forEach((doc) => {
        const data = doc.data();
        if (!matchedSeatCode && typeof data.kursi === "string" && data.kursi) {
          matchedSeatCode = data.kursi;
        }
      });

      if (!matchedSeatCode) {
        const allSnap = await db.collection("members").select("nim", "kursi").get();
        allSnap.forEach((doc) => {
          const data = doc.data();
          if (
            !matchedSeatCode &&
            typeof data.nim === "string" &&
            normalizeNim(data.nim) === targetNim &&
            typeof data.kursi === "string" &&
            data.kursi
          ) {
            matchedSeatCode = data.kursi;
          }
        });
      }

      if (!matchedSeatCode) {
        return { status: "not_found" };
      }

      const publicSeatSnap = await db.doc(`publicSeats/${matchedSeatCode}`).get();
      if (!publicSeatSnap.exists) {
        return { status: "not_found" };
      }
      const seat = sanitizePublicSeat(publicSeatSnap.data() ?? {});
      if (!seat) return { status: "not_found" };
      return { status: "found", seat };
    }
  }

  if (isFirebaseConfigured) {
    return {
      status: "unavailable",
      message:
        "Pencarian NIM memerlukan konfigurasi Firebase Admin SDK di server. Gunakan pencarian Nama atau Nama Tim.",
    };
  }

  // Demo / Local Mode
  const local = readLocalDb();
  if (local.config.status !== "published") {
    return { status: "unpublished", message: "Denah kursi belum dibuka." };
  }

  const matchedMember = local.members.find(
    (m) => m.nim && normalizeNim(m.nim) === targetNim && m.kursi
  );
  if (!matchedMember || !matchedMember.kursi) {
    return { status: "not_found" };
  }
  const seat = local.publicSeats[matchedMember.kursi];
  if (!seat) {
    return { status: "not_found" };
  }
  const sanitized = sanitizePublicSeat(seat as unknown as Record<string, unknown>);
  if (!sanitized) return { status: "not_found" };
  return { status: "found", seat: sanitized };
}

function parseRestValue(v: Record<string, unknown> | undefined): unknown {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return Boolean(v.booleanValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) {
    const arr = (v.arrayValue as { values?: Record<string, unknown>[] })?.values ?? [];
    return arr.map((item) => parseRestValue(item));
  }
  if ("mapValue" in v) {
    const mapFields = (v.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields;
    return parseRestFields(mapFields);
  }
  return null;
}

function parseRestFields(
  fields: Record<string, Record<string, unknown>> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [key, val] of Object.entries(fields)) {
    out[key] = parseRestValue(val);
  }
  return out;
}
