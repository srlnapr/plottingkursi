import Papa from "papaparse";
import {
  CsvImportIssue,
  Member,
  MemberImportResult,
  PublicSeat,
  RsvpImportResult,
  RsvpStatus,
  Team,
} from "./types";

const SENSITIVE_COLUMN_PATTERNS = [
  "whatsapp",
  "no wa",
  "nowa",
  "hp",
  "telepon",
  "phone",
  "email",
  "e-mail",
  "universitas",
  "kampus",
  "kode undangan",
  "link grup",
  "grup wa",
];

/**
 * Unwraps Excel formula-escaped strings like `="109082500006"` or `'+62856...`
 */
export function unwrapExcelFormula(value: string | undefined | null): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  const eqQuote = raw.match(/^="([\s\S]*)"$/);
  if (eqQuote) return eqQuote[1].trim();
  if (raw.startsWith("'") && raw.length > 1) return raw.slice(1).trim();
  return raw;
}

export function normalizeText(value: string | undefined | null): string {
  return unwrapExcelFormula(value)
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function normalizeNim(value: string | undefined | null): string {
  return unwrapExcelFormula(value)
    .trim()
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
}

/**
 * Normalizes human names from Bevy/spreadsheet exports for resilient matching:
 * - removes numeric prefixes like "153_Jona"
 * - replaces underscores & punctuation with spaces
 * - collapses curly/straight apostrophes ("Muthi'ah" / "Sa’bani" -> "muthiah" / "sabani")
 * - deduplicates repeated trailing tokens ("Chika Kristalita Ginting Ginting")
 */
export function normalizePersonName(value: string | undefined | null): string {
  const cleaned = unwrapExcelFormula(value)
    .replace(/^\d+[_\-\s]+/, "") // e.g. "153_Jona"
    .replace(/['’`]/g, "") // apostrophes inside names
    .replace(/[_\-.,()/]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  const tokens = cleaned.split(" ").filter(Boolean);
  // Collapse consecutive duplicate tokens ("Ginting Ginting", "Mustofa Mustofa")
  const deduped: string[] = [];
  for (const t of tokens) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== t) {
      deduped.push(t);
    }
  }
  return deduped.join(" ");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function tokensRoughlyEqual(a: string, b: string): boolean {
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 7 && levenshtein(a, b) <= 2) return true;
  if (minLen >= 4 && maxLen <= 7 && levenshtein(a, b) <= 1) return true;
  // Handle single-letter initial or consonant abbreviation like "fth" vs "fatah"
  if (a.length === 1 && b.startsWith(a)) return true;
  if (b.length === 1 && a.startsWith(b)) return true;
  if (a.length >= 3 && b.length >= 4 && a.length < b.length && isSubsequence(a, b) && a[0] === b[0] && a[a.length - 1] === b[b.length - 1]) {
    return true;
  }
  return false;
}

function isSubsequence(shortStr: string, longStr: string): boolean {
  let i = 0;
  for (let j = 0; j < longStr.length && i < shortStr.length; j++) {
    if (shortStr[i] === longStr[j]) i++;
  }
  return i === shortStr.length;
}

const COMMON_GIVEN_TOKENS = new Set([
  "muhammad",
  "muhamad",
  "mohamad",
  "mohammad",
  "m",
  "putri",
  "putra",
  "dwi",
  "tri",
  "sri",
  "nur",
  "dewi",
  "sari",
  "ayu",
  "ahmad",
  "achmad",
]);

const KNOWN_BEVY_NAME_ALIASES: Record<string, string> = {
  notrezz: "rezfatih dhita putra",
  "tekaje satu": "rizqi zidhani maula",
};

function scoreNameMatch(candidateRaw: string, memberName: string): number {
  const cNorm = normalizePersonName(candidateRaw);
  const mNorm = normalizePersonName(memberName);
  if (!cNorm || !mNorm) return 0;
  const aliased = KNOWN_BEVY_NAME_ALIASES[cNorm];
  if (aliased && aliased === mNorm) return 100;
  if (cNorm === mNorm) return 100;

  // Compact match ignoring spaces ("z faniafrasinta" vs "fania frasinta", "mirzaazkan" vs "mirza azka nashrullah")
  const cCompact = cNorm.replace(/\s+/g, "");
  const mCompact = mNorm.replace(/\s+/g, "");
  if (cCompact === mCompact) return 96;
  if (cCompact.length >= 8 && (mCompact.includes(cCompact) || cCompact.includes(mCompact))) {
    return 86;
  }

  const cTokens = cNorm.split(" ").filter((t) => t.length >= 1);
  const mTokens = mNorm.split(" ").filter((t) => t.length >= 1);
  if (cTokens.length === 0 || mTokens.length === 0) return 0;

  // Count how many candidate tokens match distinct member tokens
  const usedMemberIdx = new Set<number>();
  let matchedExact = 0;
  let matchedFuzzy = 0;

  for (const ct of cTokens) {
    // Exact token first
    const exactIdx = mTokens.findIndex((mt, idx) => !usedMemberIdx.has(idx) && mt === ct);
    if (exactIdx !== -1) {
      usedMemberIdx.add(exactIdx);
      matchedExact++;
      continue;
    }
    const fuzzyIdx = mTokens.findIndex(
      (mt, idx) => !usedMemberIdx.has(idx) && tokensRoughlyEqual(ct, mt)
    );
    if (fuzzyIdx !== -1) {
      usedMemberIdx.add(fuzzyIdx);
      matchedFuzzy++;
    }
  }

  const totalMatched = matchedExact + matchedFuzzy;

  // All candidate tokens matched (e.g. "Bagas Manggala" -> "Bagas Manggala Putra", "Zlatan Firmansyah" -> "Zlatan Firmansyah Putra Khasani")
  if (totalMatched === cTokens.length && cTokens.length >= 2) {
    return matchedFuzzy === 0 ? 92 : 85;
  }

  // All member tokens matched (e.g. "Ali Mustofa INDO" -> "Ali Mustofa")
  if (totalMatched === mTokens.length && mTokens.length >= 2) {
    return matchedFuzzy === 0 ? 90 : 83;
  }

  // High-ratio substantial token overlap (e.g. "Imzaaa azmi adli" -> "Muhammad Azmi Adli"),
  // requiring >= 60% overlap on either side and at least 2 distinctive (non-generic) tokens.
  const exactDistinctive = cTokens.filter(
    (ct) => ct.length >= 3 && !COMMON_GIVEN_TOKENS.has(ct) && mTokens.some((mt) => mt === ct)
  ).length;
  const maxRatio = Math.max(totalMatched / cTokens.length, totalMatched / mTokens.length);

  if (exactDistinctive >= 2 && maxRatio >= 0.6) {
    return 88;
  }

  return 0;
}

function findColumnKey(headers: string[], candidates: string[]): string | null {
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeText(h) }));
  for (const cand of candidates) {
    const exact = normalizedHeaders.find((h) => h.norm === cand);
    if (exact) return exact.raw;
  }
  for (const cand of candidates) {
    const partial = normalizedHeaders.find((h) => h.norm.includes(cand));
    if (partial) return partial.raw;
  }
  return null;
}

function detectSensitiveColumns(headers: string[]): string[] {
  return headers.filter((h) => {
    const norm = normalizeText(h);
    return SENSITIVE_COLUMN_PATTERNS.some((pattern) => norm.includes(pattern));
  });
}

function parseCsvRows(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  const parsed = Papa.parse<Record<string, string>>(cleaned, {
    header: true,
    skipEmptyLines: "greedy",
  });
  const headers = parsed.meta.fields ?? [];
  return { headers, rows: parsed.data ?? [] };
}

export function parseTeamsCsv(csvText: string): { teams: Team[]; issues: CsvImportIssue[] } {
  const { headers, rows } = parseCsvRows(csvText);
  const issues: CsvImportIssue[] = [];

  const noKey = findColumnKey(headers, ["no", "no tim", "nomor tim", "nomor"]);
  const namaKey = findColumnKey(headers, ["nama tim", "tim", "nama"]);
  const picKey = findColumnKey(headers, ["pic", "mentor", "pendamping"]);
  const jumlahKey = findColumnKey(headers, ["jumlah anggota", "jumlah", "anggota"]);
  const tipeKey = findColumnKey(headers, ["tipe", "jenis", "kategori"]);

  if (!noKey || !namaKey) {
    issues.push({
      row: 1,
      field: "header",
      message: `Kolom wajib Daftar Tim tidak lengkap. Diperlukan: No, Nama Tim. Ditemukan: ${headers.join(", ")}`,
    });
    return { teams: [], issues };
  }

  const teams: Team[] = [];
  const seenNo = new Set<number>();

  rows.forEach((row, index) => {
    const lineNum = index + 2;
    const rawNo = unwrapExcelFormula(row[noKey]);
    const nama = unwrapExcelFormula(row[namaKey]);
    if (!rawNo && !nama) return;

    const no = Number(rawNo);
    if (!Number.isInteger(no) || no < 1) {
      issues.push({
        row: lineNum,
        field: "No",
        message: `Nomor tim tidak valid: "${rawNo}"`,
        rawValue: rawNo,
      });
      return;
    }

    if (seenNo.has(no)) {
      issues.push({
        row: lineNum,
        field: "No",
        message: `Nomor tim ganda: ${no}`,
        rawValue: rawNo,
      });
      return;
    }
    seenNo.add(no);

    const pic = picKey ? unwrapExcelFormula(row[picKey]) || "-" : "-";
    const jumlahTerdaftar = jumlahKey ? Number(unwrapExcelFormula(row[jumlahKey])) || 0 : 0;
    const inferredTipe =
      (tipeKey ? unwrapExcelFormula(row[tipeKey]) : "") ||
      (nama.toLowerCase().startsWith("individual") ? "Individual" : "Tim");

    teams.push({
      no,
      nama,
      pic,
      tipe: inferredTipe,
      jumlahTerdaftar,
    });
  });

  return { teams, issues };
}

/**
 * Parses Data Member CSV and matches against Daftar Tim.
 * Automatically unwraps Excel formula values (e.g. `="109082500006"`) and
 * explicitly drops sensitive columns (WhatsApp, Email, Universitas, Kode Undangan, Link Grup WA).
 */
export function parseMembersCsv(
  memberCsvText: string,
  teamsInput: Team[]
): MemberImportResult {
  const { headers, rows } = parseCsvRows(memberCsvText);
  const issues: CsvImportIssue[] = [];
  const ignoredSensitiveColumns = detectSensitiveColumns(headers);

  const namaKey = findColumnKey(headers, ["nama anggota", "nama lengkap", "nama"]);
  const namaTimKey = findColumnKey(headers, ["nama tim", "tim", "kelompok"]);
  const roleDiTimKey = findColumnKey(headers, ["role di tim", "role tim", "jabatan", "peran"]);
  const roleTeknisKey = findColumnKey(headers, ["role teknis", "divisi", "role"]);
  const nimKey = findColumnKey(headers, ["nim", "npm", "nrp"]);
  const tipeKey = findColumnKey(headers, ["tipe", "jenis"]);

  if (!namaKey || !namaTimKey) {
    issues.push({
      row: 1,
      field: "header",
      message: `Kolom wajib Data Member tidak lengkap. Diperlukan: Nama Anggota, Nama Tim. Ditemukan: ${headers.join(", ")}`,
    });
    return { teams: teamsInput, members: [], issues, ignoredSensitiveColumns };
  }

  // Build normalized lookup for teams
  const teams = [...teamsInput];
  const teamByNormName = new Map<string, Team>();
  for (const t of teams) {
    teamByNormName.set(normalizeText(t.nama), t);
  }

  // If no Daftar Tim was uploaded yet, auto-derive teams from Data Member
  const autoDeriveTeams = teams.length === 0;
  let nextTeamNo = teams.reduce((max, t) => Math.max(max, t.no), 0) + 1;

  const members: Member[] = [];
  const seenNims = new Map<string, number>();

  rows.forEach((row, index) => {
    const lineNum = index + 2;
    const nama = unwrapExcelFormula(row[namaKey]);
    const rawNamaTim = unwrapExcelFormula(row[namaTimKey]);
    if (!nama && !rawNamaTim) return;

    if (!nama) {
      issues.push({
        row: lineNum,
        field: "Nama Anggota",
        message: "Nama anggota kosong",
      });
      return;
    }

    const nim = nimKey ? unwrapExcelFormula(row[nimKey]) : "";
    const normNim = normalizeNim(nim);
    if (!normNim) {
      issues.push({
        row: lineNum,
        field: "NIM",
        message: `NIM kosong untuk ${nama} (pencocokan RSVP akan memakai Nama / Tim)`,
      });
    } else if (seenNims.has(normNim)) {
      issues.push({
        row: lineNum,
        field: "NIM",
        message: `NIM ganda "${nim}" pada ${nama} (sebelumnya di baris ${seenNims.get(normNim)})`,
        rawValue: nim,
      });
    } else {
      seenNims.set(normNim, lineNum);
    }

    const normTeamName = normalizeText(rawNamaTim);
    let matchedTeam = teamByNormName.get(normTeamName);

    if (!matchedTeam && autoDeriveTeams && rawNamaTim) {
      const tipe =
        (tipeKey ? unwrapExcelFormula(row[tipeKey]) : "") ||
        (rawNamaTim.toLowerCase().startsWith("individual") ? "Individual" : "Tim");
      matchedTeam = {
        no: nextTeamNo++,
        nama: rawNamaTim,
        pic: "-",
        tipe,
        jumlahTerdaftar: 0,
      };
      teams.push(matchedTeam);
      teamByNormName.set(normTeamName, matchedTeam);
    }

    if (!matchedTeam) {
      issues.push({
        row: lineNum,
        field: "Nama Tim",
        message: `Nama tim "${rawNamaTim}" milik ${nama} tidak ditemukan di Daftar Tim`,
        rawValue: rawNamaTim,
      });
    }

    const roleDiTim = roleDiTimKey ? unwrapExcelFormula(row[roleDiTimKey]) : "";
    const roleTeknis = roleTeknisKey ? unwrapExcelFormula(row[roleTeknisKey]) : "";
    const tipe =
      (tipeKey ? unwrapExcelFormula(row[tipeKey]) : "") ||
      matchedTeam?.tipe ||
      (rawNamaTim.toLowerCase().startsWith("individual") ? "Individual" : "Tim");

    members.push({
      id: `mem-${String(index + 1).padStart(4, "0")}`,
      nama,
      nim,
      noTim: matchedTeam ? matchedTeam.no : null,
      namaTim: matchedTeam ? matchedTeam.nama : rawNamaTim,
      kategori: "member",
      roleDiTim: roleDiTim || "Anggota",
      roleTeknis,
      tipe,
      urutanImport: index + 1,
      statusRsvp: "belum_rsvp",
      hadir: false,
      kursi: null,
      terkunci: false,
    });
  });

  // Update jumlahTerdaftar on derived teams
  if (autoDeriveTeams) {
    const counts = new Map<number, number>();
    for (const m of members) {
      if (m.noTim !== null) {
        counts.set(m.noTim, (counts.get(m.noTim) ?? 0) + 1);
      }
    }
    for (const t of teams) {
      t.jumlahTerdaftar = counts.get(t.no) ?? 0;
    }
  }

  return { teams, members, issues, ignoredSensitiveColumns };
}

function interpretRsvpValue(raw: string | undefined): RsvpStatus {
  const norm = normalizeText(raw);
  if (!norm) return "rsvp_ya"; // Bevy/ticket exports only contain confirmed registrants
  if (
    norm === "ya" ||
    norm === "yes" ||
    norm === "hadir" ||
    norm === "rsvp_ya" ||
    norm === "true" ||
    norm === "1" ||
    norm.includes("akan hadir") ||
    norm.includes("konfirmasi hadir") ||
    norm.startsWith("ya,")
  ) {
    return "rsvp_ya";
  }
  if (
    norm === "tidak" ||
    norm === "no" ||
    norm === "tidak hadir" ||
    norm === "rsvp_tidak" ||
    norm === "false" ||
    norm === "0" ||
    norm.includes("tidak bisa") ||
    norm.includes("berhalangan")
  ) {
    return "rsvp_tidak";
  }
  return "rsvp_ya";
}

/**
 * Matches RSVP or H-day check-in CSV rows against existing members.
 * Supports BOTH standard CSV (Nama, NIM, Nama Tim, Status) AND Bevy GDGoC export CSV
 * (First Name, Last Name, Paid by (name), Checkin Date (UTC)).
 *
 * Matching priority:
 * 1. Exact normalized NIM (when present)
 * 2. Exact normalized Nama + Nama Tim (when present)
 * 3. Smart normalized & fuzzy name matching (handling Bevy prefixes, typos, missing middle/last names, Paid by name)
 * 4. Unmatched positive registrants automatically become category "umum"
 */
export function computeMaskedEmailPattern(email: string | undefined | null): string {
  const cleaned = unwrapExcelFormula(email).trim().toLowerCase();
  const atIdx = cleaned.indexOf("@");
  if (atIdx <= 0) return "";
  const local = cleaned.slice(0, atIdx);
  const domain = cleaned.slice(atIdx + 1);
  if (!domain) return "";
  return `${local[0]}${"*".repeat(Math.max(0, local.length - 1))}@${domain}`;
}

/**
 * Extracts an ephemeral, in-memory-only map of memberId -> maskedEmailPattern
 * (e.g. "k*******@gmail.com") so Bevy RSVP aliases can be matched during the same
 * admin browser session WITHOUT ever storing raw emails in Firestore or local DB.
 */
export function extractEphemeralMaskedEmails(memberCsvText: string): Map<string, string> {
  const { headers, rows } = parseCsvRows(memberCsvText);
  const emailKey = findColumnKey(headers, ["email", "e-mail"]);
  const result = new Map<string, string>();
  if (!emailKey) return result;
  rows.forEach((row, index) => {
    const pattern = computeMaskedEmailPattern(row[emailKey]);
    if (pattern) {
      result.set(`mem-${String(index + 1).padStart(4, "0")}`, pattern);
    }
  });
  return result;
}

export function parseRsvpOrCheckinCsv(
  csvText: string,
  existingMembers: Member[],
  mode: "rsvp" | "checkin" = "rsvp",
  ephemeralMaskedEmails?: Map<string, string>
): RsvpImportResult {
  const { headers, rows } = parseCsvRows(csvText);
  const issues: CsvImportIssue[] = [];

  const firstNameKey = findColumnKey(headers, ["first name", "nama depan"]);
  const lastNameKey = findColumnKey(headers, ["last name", "nama belakang"]);
  const paidByNameKey = findColumnKey(headers, ["paid by (name)", "paid by name"]);
  const checkinDateKey = findColumnKey(headers, ["checkin date (utc)", "checkin date", "check-in"]);
  const maskedEmailKey = findColumnKey(headers, ["email", "paid by (email)"]);

  const namaKey = findColumnKey(headers, ["nama anggota", "nama lengkap", "nama", "name"]);
  const nimKey = findColumnKey(headers, ["nim", "npm", "nrp"]);
  const namaTimKey = findColumnKey(headers, ["nama tim", "tim", "kelompok", "team"]);
  const statusKey = findColumnKey(headers, [
    "status rsvp",
    "status kehadiran",
    "kehadiran",
    "status",
    "rsvp",
    "hadir",
  ]);

  const isBevyFormat = Boolean(firstNameKey && lastNameKey);

  if (!isBevyFormat && !namaKey && !nimKey) {
    issues.push({
      row: 1,
      field: "header",
      message: `CSV RSVP/Presensi harus memiliki kolom Nama/NIM atau First Name + Last Name (format Bevy). Ditemukan: ${headers.join(", ")}`,
    });
    return {
      updatedMembers: existingMembers,
      matchedByNim: 0,
      matchedByNameTeam: 0,
      newUmum: [],
      totalRows: 0,
      rsvpYesCount: 0,
      rsvpNoCount: 0,
      issues,
    };
  }

  const updated = existingMembers.map((m) => ({ ...m }));
  const regularMembers = updated.filter((m) => m.kategori === "member");

  // Build fast exact indexes
  const byNim = new Map<string, Member[]>();
  const byNameTeam = new Map<string, Member[]>();

  for (const m of regularMembers) {
    const nNim = normalizeNim(m.nim);
    if (nNim) {
      const list = byNim.get(nNim) ?? [];
      list.push(m);
      byNim.set(nNim, list);
    }
    const ntKey = `${normalizePersonName(m.nama)}||${normalizeText(m.namaTim)}`;
    const ntList = byNameTeam.get(ntKey) ?? [];
    ntList.push(m);
    byNameTeam.set(ntKey, ntList);
  }

  let matchedByNim = 0;
  let matchedByNameTeam = 0;
  let rsvpYesCount = 0;
  let rsvpNoCount = 0;
  const newUmum: Member[] = [];
  let maxImportOrder = updated.reduce((max, m) => Math.max(max, m.urutanImport), 0);

  rows.forEach((row, idx) => {
    const lineNum = idx + 2;

    const candidateNames: string[] = [];
    let displayName = "";

    if (isBevyFormat) {
      const fn = unwrapExcelFormula(row[firstNameKey!]);
      const ln = unwrapExcelFormula(row[lastNameKey!]);
      const combined = [fn, ln].filter(Boolean).join(" ").trim();
      const paidBy = paidByNameKey ? unwrapExcelFormula(row[paidByNameKey]) : "";
      displayName = combined || paidBy;
      if (combined) candidateNames.push(combined);
      if (paidBy && paidBy.toLowerCase() !== combined.toLowerCase()) {
        candidateNames.push(paidBy);
      }
    } else {
      const rawName = namaKey ? unwrapExcelFormula(row[namaKey]) : "";
      displayName = rawName;
      if (rawName) candidateNames.push(rawName);
    }

    const rawNim = nimKey ? unwrapExcelFormula(row[nimKey]) : "";
    const rawTeam = namaTimKey ? unwrapExcelFormula(row[namaTimKey]) : "";
    const rawStatus = statusKey ? unwrapExcelFormula(row[statusKey]) : "";
    const rawCheckinDate = checkinDateKey ? unwrapExcelFormula(row[checkinDateKey]) : "";

    if (!displayName && !rawNim) return;

    // Determine attendance status
    let status: RsvpStatus;
    if (mode === "checkin" && isBevyFormat && checkinDateKey) {
      status = rawCheckinDate ? "rsvp_ya" : "rsvp_tidak";
    } else {
      status = interpretRsvpValue(rawStatus);
    }

    if (status === "rsvp_ya") rsvpYesCount++;
    else if (status === "rsvp_tidak") rsvpNoCount++;

    let target: Member | null = null;
    const nNim = normalizeNim(rawNim);

    // 1. Try NIM first
    if (nNim) {
      const nimHits = byNim.get(nNim);
      if (nimHits && nimHits.length === 1) {
        target = nimHits[0];
        matchedByNim++;
      } else if (nimHits && nimHits.length > 1 && displayName) {
        const narrowed = nimHits.find(
          (m) => normalizePersonName(m.nama) === normalizePersonName(displayName)
        );
        if (narrowed) {
          target = narrowed;
          matchedByNim++;
        }
      }
    }

    // 2. Try Nama + Nama Tim exact
    if (!target && rawTeam && candidateNames.length > 0) {
      for (const cname of candidateNames) {
        const ntHits = byNameTeam.get(`${normalizePersonName(cname)}||${normalizeText(rawTeam)}`);
        if (ntHits && ntHits.length >= 1) {
          target = ntHits[0];
          matchedByNameTeam++;
          break;
        }
      }
    }

    // 3. Smart Name matching (handles Bevy First+Last, Paid by name, missing middle/last name, minor typos)
    if (!target && candidateNames.length > 0) {
      let bestMember: Member | null = null;
      let bestScore = 0;
      let tieCount = 0;

      for (const m of regularMembers) {
        let memberBest = 0;
        for (const cname of candidateNames) {
          const s = scoreNameMatch(cname, m.nama);
          if (s > memberBest) memberBest = s;
        }
        if (memberBest > bestScore) {
          bestScore = memberBest;
          bestMember = m;
          tieCount = 1;
        } else if (memberBest > 0 && memberBest === bestScore) {
          tieCount++;
        }
      }

      // Accept unique high-confidence matches (>= 82)
      if (bestMember && bestScore >= 82 && tieCount === 1) {
        target = bestMember;
        matchedByNameTeam++;
      }
    }

    // 4. Optional ephemeral masked-email fallback (in-memory only).
    // Guard against random length collisions between unrelated full names (e.g. two different
    // 3-4 word names both having m****************@gmail.com): require that the target member
    // hasn't already been matched by another RSVP row, AND either shares a distinctive token
    // (like "Fahri" in "Muhammad Fahri Putra Perkasa") or is a short <=2-word handle/nickname.
    if (!target && ephemeralMaskedEmails && maskedEmailKey) {
      const rsvpMasked = unwrapExcelFormula(row[maskedEmailKey]).trim().toLowerCase();
      if (rsvpMasked.includes("*@")) {
        const hits = regularMembers.filter(
          (m) => ephemeralMaskedEmails.get(m.id) === rsvpMasked && m.statusRsvp !== "rsvp_ya"
        );
        if (hits.length === 1) {
          const hit = hits[0];
          const mTokens = normalizePersonName(hit.nama)
            .split(" ")
            .filter((t) => t.length >= 3 && !COMMON_GIVEN_TOKENS.has(t));
          const hasDistinctiveOverlap = candidateNames.some((cname) => {
            const cTokens = normalizePersonName(cname)
              .split(" ")
              .filter((t) => t.length >= 3 && !COMMON_GIVEN_TOKENS.has(t));
            return cTokens.some((ct) => mTokens.some((mt) => tokensRoughlyEqual(ct, mt)));
          });
          const looksLikeShortHandle = candidateNames.some(
            (cname) => normalizePersonName(cname).split(" ").filter(Boolean).length <= 2
          );
          if (hasDistinctiveOverlap || looksLikeShortHandle) {
            target = hit;
            matchedByNameTeam++;
          }
        }
      }
    }

    if (target) {
      if (mode === "rsvp") {
        target.statusRsvp = status;
      } else {
        target.hadir = status === "rsvp_ya";
      }
    } else if (status === "rsvp_ya") {
      // Unmatched positive registrant -> automatically categorized as Umum
      const umumName =
        displayName.replace(/^\d+[_\-\s]+/, "").trim() || `Peserta Umum ${newUmum.length + 1}`;
      const existingUmum = updated.find(
        (m) =>
          m.kategori === "umum" &&
          ((nNim && normalizeNim(m.nim) === nNim) ||
            normalizePersonName(m.nama) === normalizePersonName(umumName))
      );

      if (existingUmum) {
        if (mode === "rsvp") existingUmum.statusRsvp = "rsvp_ya";
        else existingUmum.hadir = true;
      } else {
        const umumMember: Member = {
          id: `umum-${Date.now()}-${idx + 1}`,
          nama: umumName,
          nim: rawNim,
          noTim: null,
          namaTim: "Umum",
          kategori: "umum",
          roleDiTim: "",
          roleTeknis: "",
          tipe: "Umum",
          urutanImport: ++maxImportOrder,
          statusRsvp: mode === "rsvp" ? "rsvp_ya" : "belum_rsvp",
          hadir: mode === "checkin",
          kursi: null,
          terkunci: false,
        };
        updated.push(umumMember);
        newUmum.push(umumMember);
        issues.push({
          row: lineNum,
          field: "Pencocokan",
          message: `"${umumName}" tidak cocok dengan Data Member, masuk kategori Umum`,
          rawValue: rawNim || umumName,
        });
      }
    }
  });

  return {
    updatedMembers: updated,
    matchedByNim,
    matchedByNameTeam,
    newUmum,
    totalRows: rows.length,
    rsvpYesCount,
    rsvpNoCount,
    issues,
  };
}

export function exportSeatingCsv(seats: PublicSeat[], teams: Team[]): string {
  const teamPicByNo = new Map<number, string>();
  for (const t of teams) {
    teamPicByNo.set(t.no, t.pic);
  }

  const sorted = [...seats].sort((a, b) => {
    if (a.section !== b.section) return a.section.localeCompare(b.section);
    if (a.row !== b.row) return a.row - b.row;
    return a.seat - b.seat;
  });

  const rows = sorted.map((s) => ({
    "Kode Kursi": s.kode,
    Blok: s.section,
    Baris: s.row,
    Kursi: s.seat,
    Nama: s.nama,
    Tim: s.namaTim,
    "No Tim": s.noTim ?? "-",
    PIC: s.noTim !== null ? teamPicByNo.get(s.noTim) ?? s.pic ?? "-" : "-",
  }));

  return Papa.unparse(rows);
}
