import { describe, expect, it } from "vitest";
import { assignSeats, buildPublicSeat, getTotalCapacity, parseSeatCode } from "./seat-algorithm";
import { DEFAULT_EVENT_CONFIG, EventConfig, Member, Team } from "./types";

const UNIFORM_192_LAYOUT: Pick<EventConfig, "sections" | "rowsPerSection" | "seatsPerRow"> = {
  sections: ["A", "B", "C", "D"],
  rowsPerSection: 8,
  seatsPerRow: 6,
};

function makeMember(partial: Partial<Member> & { id: string; nama: string }): Member {
  return {
    nim: "2311100001",
    noTim: 1,
    namaTim: "Tim 1",
    kategori: "member",
    roleDiTim: "Anggota",
    roleTeknis: "HACKER",
    tipe: "Tim",
    urutanImport: 1,
    statusRsvp: "rsvp_ya",
    hadir: false,
    kursi: null,
    terkunci: false,
    ...partial,
  };
}

describe("assignSeats - PRD acceptance criteria", () => {
  it("fills exactly 30 rows with 180 attending members from 60 teams of 3 without splitting any team", () => {
    const teams: Team[] = [];
    const members: Member[] = [];
    const pics = ["Indra", "Wahid", "Niko", "Serlin", "Azka", "Bintang"];
    let importIdx = 0;

    for (let t = 1; t <= 60; t++) {
      teams.push({
        no: t,
        nama: `Tim ${t}`,
        pic: pics[(t - 1) % pics.length],
        tipe: "Tim",
        jumlahTerdaftar: 3,
      });
      for (let m = 0; m < 3; m++) {
        importIdx++;
        members.push(
          makeMember({
            id: `m-${t}-${m}`,
            nama: `Anggota ${t}-${m}`,
            noTim: t,
            namaTim: `Tim ${t}`,
            roleDiTim: m === 0 ? "Leader" : "Anggota",
            urutanImport: importIdx,
            statusRsvp: "rsvp_ya",
          })
        );
      }
    }

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    expect(result.stats.seatedCount).toBe(180);
    expect(result.stats.unseatedCount).toBe(0);
    expect(result.stats.usedRows).toBe(30); // Section A(8)+B(8)+C(8)=24 + 6 rows in D

    // Verify no team is split across rows or sections and every team is contiguous
    for (let t = 1; t <= 60; t++) {
      const teamSeats = [0, 1, 2]
        .map((m) => parseSeatCode(result.memberSeats[`m-${t}-${m}`]!))
        .filter((x): x is NonNullable<typeof x> => x !== null);
      expect(teamSeats).toHaveLength(3);
      const sectionSet = new Set(teamSeats.map((s) => s.section));
      const rowSet = new Set(teamSeats.map((s) => s.row));
      expect(sectionSet.size).toBe(1);
      expect(rowSet.size).toBe(1);
      const seatNums = teamSeats.map((s) => s.seat).sort((a, b) => a - b);
      expect(seatNums[2] - seatNums[0]).toBe(2);
      // Leader sits first (lowest seat number)
      expect(teamSeats[0].seat).toBe(seatNums[0]);
    }

    // Verify rows 7 and 8 of Section D are completely empty
    for (const r of [7, 8]) {
      for (let s = 1; s <= 6; s++) {
        expect(result.seatToMemberId[`D-${r}-${s}`]).toBeUndefined();
      }
    }
  });

  it("pairs 4-member teams with 2-member teams (or smaller) in the same row using first-fit", () => {
    const teams: Team[] = [
      { no: 1, nama: "Tim Empat", pic: "Azka", tipe: "Individual", jumlahTerdaftar: 4 },
      { no: 2, nama: "Tim Tiga", pic: "Azka", tipe: "Tim", jumlahTerdaftar: 3 },
      { no: 3, nama: "Tim Dua", pic: "Azka", tipe: "Tim", jumlahTerdaftar: 2 },
    ];
    const members: Member[] = [
      ...Array.from({ length: 4 }, (_, i) =>
        makeMember({
          id: `t1-${i}`,
          nama: `Empat ${i}`,
          noTim: 1,
          namaTim: "Tim Empat",
          roleDiTim: i === 0 ? "Leader" : "Anggota",
          urutanImport: i + 1,
        })
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        makeMember({
          id: `t2-${i}`,
          nama: `Tiga ${i}`,
          noTim: 2,
          namaTim: "Tim Tiga",
          roleDiTim: i === 0 ? "Leader" : "Anggota",
          urutanImport: 10 + i,
        })
      ),
      ...Array.from({ length: 2 }, (_, i) =>
        makeMember({
          id: `t3-${i}`,
          nama: `Dua ${i}`,
          noTim: 3,
          namaTim: "Tim Dua",
          roleDiTim: i === 0 ? "Leader" : "Anggota",
          urutanImport: 20 + i,
        })
      ),
    ];

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    // Team of 4 gets A-1-1..A-1-4
    expect(result.memberSeats["t1-0"]).toBe("A-1-1");
    expect(result.memberSeats["t1-3"]).toBe("A-1-4");
    // Team of 3 cannot fit in remaining 2 seats of A-1 -> goes to A-2-1..A-2-3
    expect(result.memberSeats["t2-0"]).toBe("A-2-1");
    expect(result.memberSeats["t2-2"]).toBe("A-2-3");
    // Team of 2 uses first-fit -> takes A-1-5..A-1-6 right beside Team of 4!
    expect(result.memberSeats["t3-0"]).toBe("A-1-5");
    expect(result.memberSeats["t3-1"]).toBe("A-1-6");
  });

  it("orders teams by attending size desc, then PIC asc, then team number asc, and places Leader first", () => {
    const teams: Team[] = [
      { no: 10, nama: "Tim Wahid 10", pic: "Wahid", tipe: "Tim", jumlahTerdaftar: 3 },
      { no: 5, nama: "Tim Azka 5", pic: "Azka", tipe: "Tim", jumlahTerdaftar: 3 },
      { no: 2, nama: "Tim Azka 2", pic: "Azka", tipe: "Tim", jumlahTerdaftar: 3 },
    ];
    const members: Member[] = [
      // Team 10: 3 attending
      makeMember({ id: "t10-a", nama: "Anggota A", noTim: 10, namaTim: "Tim Wahid 10", roleDiTim: "Anggota", urutanImport: 1 }),
      makeMember({ id: "t10-l", nama: "Leader 10", noTim: 10, namaTim: "Tim Wahid 10", roleDiTim: "Leader", urutanImport: 2 }),
      makeMember({ id: "t10-b", nama: "Anggota B", noTim: 10, namaTim: "Tim Wahid 10", roleDiTim: "Anggota", urutanImport: 3 }),
      // Team 5: 3 attending
      makeMember({ id: "t5-a", nama: "A5", noTim: 5, namaTim: "Tim Azka 5", roleDiTim: "Leader", urutanImport: 4 }),
      makeMember({ id: "t5-b", nama: "B5", noTim: 5, namaTim: "Tim Azka 5", roleDiTim: "Anggota", urutanImport: 5 }),
      makeMember({ id: "t5-c", nama: "C5", noTim: 5, namaTim: "Tim Azka 5", roleDiTim: "Anggota", urutanImport: 6 }),
      // Team 2: 3 attending
      makeMember({ id: "t2-a", nama: "A2", noTim: 2, namaTim: "Tim Azka 2", roleDiTim: "Leader", urutanImport: 7 }),
      makeMember({ id: "t2-b", nama: "B2", noTim: 2, namaTim: "Tim Azka 2", roleDiTim: "Anggota", urutanImport: 8 }),
      makeMember({ id: "t2-c", nama: "C2", noTim: 2, namaTim: "Tim Azka 2", roleDiTim: "Anggota", urutanImport: 9 }),
    ];

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    // Azka team 2 comes first (A-1-1..3), then Azka team 5 (A-1-4..6), then Wahid team 10 (A-2-1..3)
    expect(result.memberSeats["t2-a"]).toBe("A-1-1");
    expect(result.memberSeats["t5-a"]).toBe("A-1-4");
    // In team 10, Leader sits first even though urutanImport was 2!
    expect(result.memberSeats["t10-l"]).toBe("A-2-1");
    expect(result.memberSeats["t10-a"]).toBe("A-2-2");
    expect(result.memberSeats["t10-b"]).toBe("A-2-3");
  });

  it("places overflow members (> 192 capacity) into unseated with exact count and never splits a team", () => {
    const teams: Team[] = [];
    const members: Member[] = [];
    // 66 teams of 3 = 198 attending members (> 192 capacity -> 64 teams seated = 192, 2 teams unseated = 6)
    for (let t = 1; t <= 66; t++) {
      teams.push({ no: t, nama: `Tim ${t}`, pic: "Indra", tipe: "Tim", jumlahTerdaftar: 3 });
      for (let m = 0; m < 3; m++) {
        members.push(
          makeMember({
            id: `ov-${t}-${m}`,
            nama: `User ${t}-${m}`,
            noTim: t,
            namaTim: `Tim ${t}`,
            roleDiTim: m === 0 ? "Leader" : "Anggota",
            urutanImport: t * 10 + m,
          })
        );
      }
    }

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    expect(result.stats.attendingCount).toBe(198);
    expect(result.stats.seatedCount).toBe(192);
    expect(result.stats.unseatedCount).toBe(6);
    expect(result.unseated).toHaveLength(2);
    expect(result.unseated[0].members).toHaveLength(3);
    expect(result.unseated[1].members).toHaveLength(3);
  });

  it("fill_gaps mode never moves a single already-assigned seat and seats walk-in teammate adjacent if free", () => {
    const teams: Team[] = [
      { no: 1, nama: "Tim Alpha", pic: "Indra", tipe: "Tim", jumlahTerdaftar: 3 },
      { no: 2, nama: "Tim Beta", pic: "Indra", tipe: "Tim", jumlahTerdaftar: 2 },
    ];
    const members: Member[] = [
      // Team 1: 2 already published at A-1-1, A-1-2; 3rd teammate arrives walk-in!
      makeMember({ id: "a1", nama: "A1", noTim: 1, namaTim: "Tim Alpha", kursi: "A-1-1", statusRsvp: "rsvp_ya", hadir: true }),
      makeMember({ id: "a2", nama: "A2", noTim: 1, namaTim: "Tim Alpha", kursi: "A-1-2", statusRsvp: "rsvp_ya", hadir: true }),
      makeMember({ id: "a3", nama: "A3 Walkin", noTim: 1, namaTim: "Tim Alpha", kursi: null, statusRsvp: "belum_rsvp", hadir: true }),
      // Team 2: already published at A-2-1, A-2-2
      makeMember({ id: "b1", nama: "B1", noTim: 2, namaTim: "Tim Beta", kursi: "A-2-1", statusRsvp: "rsvp_ya", hadir: true }),
      makeMember({ id: "b2", nama: "B2", noTim: 2, namaTim: "Tim Beta", kursi: "A-2-2", statusRsvp: "rsvp_ya", hadir: true }),
    ];

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya_atau_hadir",
      mode: "fill_gaps",
    });

    // Previously published seats MUST NOT move
    expect(result.memberSeats["a1"]).toBe("A-1-1");
    expect(result.memberSeats["a2"]).toBe("A-1-2");
    expect(result.memberSeats["b1"]).toBe("A-2-1");
    expect(result.memberSeats["b2"]).toBe("A-2-2");
    // Walk-in teammate gets adjacent seat A-1-3!
    expect(result.memberSeats["a3"]).toBe("A-1-3");
  });

  it("places Umum after all teams and groups them contiguously", () => {
    const teams: Team[] = [
      { no: 1, nama: "Tim Satu", pic: "Indra", tipe: "Tim", jumlahTerdaftar: 3 },
    ];
    const members: Member[] = [
      makeMember({ id: "m1", nama: "M1", noTim: 1, namaTim: "Tim Satu", urutanImport: 1 }),
      makeMember({ id: "m2", nama: "M2", noTim: 1, namaTim: "Tim Satu", urutanImport: 2 }),
      makeMember({ id: "m3", nama: "M3", noTim: 1, namaTim: "Tim Satu", urutanImport: 3 }),
      makeMember({ id: "u1", nama: "Umum 1", noTim: null, namaTim: "Umum", kategori: "umum", urutanImport: 4 }),
      makeMember({ id: "u2", nama: "Umum 2", noTim: null, namaTim: "Umum", kategori: "umum", urutanImport: 5 }),
    ];

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    expect(result.memberSeats["m1"]).toBe("A-1-1");
    expect(result.memberSeats["m3"]).toBe("A-1-3");
    expect(result.memberSeats["u1"]).toBe("A-1-4");
    expect(result.memberSeats["u2"]).toBe("A-1-5");

    const publicSeat = buildPublicSeat(members[3], result.memberSeats["u1"]!);
    expect(publicSeat?.namaTim).toBe("Umum");
    expect(publicSeat).not.toHaveProperty("nim");
    expect(publicSeat).not.toHaveProperty("roleTeknis");
  });

  it("prioritizes complete teams (3/3 or 4/4) in front of incomplete teams (e.g. 3/4 or 2/3)", () => {
    const teams: Team[] = [
      { no: 1, nama: "Tim Parsial 3 dari 4", pic: "Azka", tipe: "Individual", jumlahTerdaftar: 4 },
      { no: 2, nama: "Tim Lengkap 3 dari 3", pic: "Wahid", tipe: "Tim", jumlahTerdaftar: 3 },
    ];
    const members: Member[] = [
      // Team 1: 4 registered, only 3 attending (incomplete 3/4)
      makeMember({ id: "p1", nama: "P1", noTim: 1, namaTim: "Tim Parsial 3 dari 4", roleDiTim: "Leader", urutanImport: 1, statusRsvp: "rsvp_ya" }),
      makeMember({ id: "p2", nama: "P2", noTim: 1, namaTim: "Tim Parsial 3 dari 4", urutanImport: 2, statusRsvp: "rsvp_ya" }),
      makeMember({ id: "p3", nama: "P3", noTim: 1, namaTim: "Tim Parsial 3 dari 4", urutanImport: 3, statusRsvp: "rsvp_ya" }),
      makeMember({ id: "p4", nama: "P4 Absent", noTim: 1, namaTim: "Tim Parsial 3 dari 4", urutanImport: 4, statusRsvp: "belum_rsvp" }),
      // Team 2: 3 registered, all 3 attending (complete 3/3)
      makeMember({ id: "c1", nama: "C1", noTim: 2, namaTim: "Tim Lengkap 3 dari 3", roleDiTim: "Leader", urutanImport: 5, statusRsvp: "rsvp_ya" }),
      makeMember({ id: "c2", nama: "C2", noTim: 2, namaTim: "Tim Lengkap 3 dari 3", urutanImport: 6, statusRsvp: "rsvp_ya" }),
      makeMember({ id: "c3", nama: "C3", noTim: 2, namaTim: "Tim Lengkap 3 dari 3", urutanImport: 7, statusRsvp: "rsvp_ya" }),
    ];

    const result = assignSeats({
      members,
      teams,
      layout: UNIFORM_192_LAYOUT,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    // Complete 3/3 team gets A-1-1..A-1-3 ahead of incomplete 3/4 team at A-1-4..A-1-6
    expect(result.memberSeats["c1"]).toBe("A-1-1");
    expect(result.memberSeats["c3"]).toBe("A-1-3");
    expect(result.memberSeats["p1"]).toBe("A-1-4");
    expect(result.memberSeats["p3"]).toBe("A-1-6");
  });

  it("supports asymmetric per-block layout (Blok A/C 9x5=45, Blok B/D 12x4=48 -> 186 total capacity)", () => {
    expect(getTotalCapacity(DEFAULT_EVENT_CONFIG)).toBe(186);

    const teams: Team[] = [];
    const members: Member[] = [];
    // 31 teams of 3 = 93 attending -> Blok A takes 15 teams (45 seats = 5 rows x 9), Blok B takes 16 teams (48 seats = 4 rows x 12)
    for (let t = 1; t <= 31; t++) {
      teams.push({ no: t, nama: `Tim ${t}`, pic: "-", tipe: "Tim", jumlahTerdaftar: 3 });
      for (let m = 0; m < 3; m++) {
        members.push(
          makeMember({
            id: `as-${t}-${m}`,
            nama: `M ${t}-${m}`,
            noTim: t,
            namaTim: `Tim ${t}`,
            roleDiTim: m === 0 ? "Leader" : "Anggota",
            urutanImport: t * 10 + m,
          })
        );
      }
    }

    const result = assignSeats({
      members,
      teams,
      layout: DEFAULT_EVENT_CONFIG,
      attendanceFilter: "rsvp_ya",
      mode: "full_reassign",
    });

    expect(result.stats.totalCapacity).toBe(186);
    expect(result.stats.seatedCount).toBe(93);
    expect(result.stats.usedRows).toBe(9); // 5 rows in A + 4 rows in B = 9 rows!
    // Team 15 ends at A-5-9; Team 16 starts at B-1-1; Team 31 ends at B-4-12
    expect(result.memberSeats["as-15-2"]).toBe("A-5-9");
    expect(result.memberSeats["as-16-0"]).toBe("B-1-1");
    expect(result.memberSeats["as-31-2"]).toBe("B-4-12");
  });
});
