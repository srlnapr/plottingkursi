import { describe, expect, it } from "vitest";
import {
  extractEphemeralMaskedEmails,
  parseMembersCsv,
  parseRsvpOrCheckinCsv,
  parseTeamsCsv,
} from "./csv";
import { generatePrdDemoDataset } from "./demo-data";

describe("CSV parsing & PRD data integrity", () => {
  it("loads exact sanitized sheet dataset counts (295 members, 97 teams, 147 RSVP member + 11 Umum = 158 seated)", () => {
    const demo = generatePrdDemoDataset();
    const regularMembers = demo.members.filter((m) => m.kategori === "member");
    const umumMembers = demo.members.filter((m) => m.kategori === "umum");
    expect(regularMembers).toHaveLength(295);
    expect(demo.teams).toHaveLength(97);
    expect(demo.teams.filter((t) => t.tipe === "Tim")).toHaveLength(71);
    expect(demo.teams.filter((t) => t.tipe === "Individual")).toHaveLength(26);
    expect(demo.teams.filter((t) => t.jumlahTerdaftar === 4)).toHaveLength(4);
    expect(regularMembers.filter((m) => m.statusRsvp === "rsvp_ya")).toHaveLength(147);
    expect(umumMembers).toHaveLength(11);
    expect(Object.keys(demo.publicSeats)).toHaveLength(158);
    // Verify notrezz alias resolved to Rezfatih Dhita Putra in Tim Apik Jos (complete 3/3)
    const rez = regularMembers.find((m) => m.nama === "Rezfatih Dhita Putra");
    expect(rez?.namaTim).toBe("Tim Apik Jos");
    expect(rez?.statusRsvp).toBe("rsvp_ya");
    expect(rez?.kursi).toBeTruthy();
  });

  it("strips sensitive columns on Data Member import and normalizes team matching", () => {
    const teamsCsv = `No,Nama Tim,PIC,Jumlah Anggota
1,Karsa Digital,Indra,3
2,Individual 21,Serlin,4`;

    const membersCsv = `Nama Anggota,Nama Tim,Role di Tim,Role Teknis,NIM,Tipe,No WhatsApp,Email,Universitas,Kode Undangan,Link Grup WA
Alya Putri,  karsa   digital ,Leader,HACKER,2311101001,Tim,08123456789,alya@mail.com,Telkom University,INV123,https://chat.whatsapp.com/abc
Bagas Wijaya,Karsa Digital,Anggota,HIPSTER,,Tim,08123456780,bagas@mail.com,Telkom University,INV124,https://chat.whatsapp.com/abc`;

    const { teams, issues: teamIssues } = parseTeamsCsv(teamsCsv);
    expect(teamIssues).toHaveLength(0);
    expect(teams).toHaveLength(2);

    const parsed = parseMembersCsv(membersCsv, teams);
    expect(parsed.members).toHaveLength(2);
    expect(parsed.members[0].noTim).toBe(1);
    expect(parsed.members[0].namaTim).toBe("Karsa Digital");
    expect(parsed.ignoredSensitiveColumns).toEqual(
      expect.arrayContaining(["No WhatsApp", "Email", "Universitas", "Kode Undangan", "Link Grup WA"])
    );
    // Ensure sensitive keys do not exist on Member object
    expect(parsed.members[0]).not.toHaveProperty("email");
    expect(parsed.members[0]).not.toHaveProperty("whatsapp");
    expect(parsed.members[0]).not.toHaveProperty("universitas");
    // Empty NIM flagged as warning issue
    expect(parsed.issues.some((i) => i.field === "NIM")).toBe(true);
  });

  it("matches RSVP by NIM first, falls back to Name + Team, and routes unmatched to Umum", () => {
    const teamsCsv = `No,Nama Tim,PIC,Jumlah Anggota
1,Karsa Digital,Indra,2`;
    const membersCsv = `Nama Anggota,Nama Tim,Role di Tim,Role Teknis,NIM,Tipe
Alya Putri,Karsa Digital,Leader,HACKER,2311101001,Tim
Bagas Wijaya,Karsa Digital,Anggota,HIPSTER,0812999999,Tim`;

    const { teams } = parseTeamsCsv(teamsCsv);
    const { members } = parseMembersCsv(membersCsv, teams);

    const rsvpCsv = `Nama,NIM,Nama Tim,Status
Alya P.,2311101001,Salah Ketik Tim,Ya
bagas wijaya,NON-STANDAR,karsa digital,Hadir
Tamu Luar,999999,Eksternal,Ya`;

    const rsvp = parseRsvpOrCheckinCsv(rsvpCsv, members, "rsvp");
    expect(rsvp.matchedByNim).toBe(1); // Alya matched by NIM despite name/team typo
    expect(rsvp.matchedByNameTeam).toBe(1); // Bagas matched by Name+Team despite non-standard NIM
    expect(rsvp.newUmum).toHaveLength(1);
    expect(rsvp.newUmum[0].kategori).toBe("umum");
    expect(rsvp.newUmum[0].namaTim).toBe("Umum");
  });

  it("unwraps Excel formula NIMs and matches Bevy GDGoC RSVP format (First/Last Name, prefixes, typos, Paid by, masked email)", () => {
    const membersCsv = `\uFEFF"No","Nama Tim","Kode Undangan","Status","Link Grup WA","Nama Anggota","Role di Tim","Role Teknis","No WhatsApp","Email","NIM","Universitas","Tanggal Dibuat"
"1","Individual 04","GDG-1","Approved","https://wa.me/1","Jona Faozan Putra Pratama","Anggota","HUSTLER","=""082334942110""","adipudjono@gmail.com","=""2503040153""","UMP","26/11/2026"
"2","KaryaRaya","GDG-2","Approved","https://wa.me/2","Qas'am Al Arqam","Leader","HACKER","0852","kakaq421@gmail.com","=""109102600007""","TUP","24/11/2026"
"3","Individual 20","GDG-3","Approved","https://wa.me/3","juaa liaa","Anggota","HUSTLER","=""0888""","juaaliaa814@gmail.com","=""109052600149""","TUP","30/11/2026"
"4","KaguraTim","GDG-4","Approved","https://wa.me/4","Firas Abdurrhaman Sandro","Anggota","HUSTLER","=""0858""","lulufiras9@gmail.com","=""109092600009""","TUP","5/11/2026"`;

    const parsed = parseMembersCsv(membersCsv, []);
    expect(parsed.members).toHaveLength(4);
    expect(parsed.members[0].nim).toBe("2503040153");
    expect(parsed.members[1].nim).toBe("109102600007");
    expect(parsed.teams).toHaveLength(4);

    const maskedEmails = extractEphemeralMaskedEmails(membersCsv);

    const bevyRsvpCsv = `Order number,Ticket number,First Name,Last Name,Email,Paid by (name),Checkin Date (UTC)
GOOGE1,T1,153_Jona,Faozan Putra Pratama,a*********@gmail.com,153_Jona Faozan Putra Pratama,
GOOGE2,T2,KAKA,Qamar,k*******@gmail.com,KAKA Qamar,
GOOGE3,T3,Najwa,Aulia,j**********@gmail.com,juaa liaa,
GOOGE4,T4,Firas,Abdurrahman Sandro,l*********@gmail.com,Firas Abdurrahman Sandro,
GOOGE5,T5,Tamu,Eksternal,x******@gmail.com,Tamu Eksternal,`;

    const res = parseRsvpOrCheckinCsv(bevyRsvpCsv, parsed.members, "rsvp", maskedEmails);
    expect(res.matchedByNameTeam).toBe(4);
    expect(res.newUmum).toHaveLength(1);
    expect(res.newUmum[0].nama).toBe("Tamu Eksternal");
    expect(res.updatedMembers.filter((m) => m.kategori === "member" && m.statusRsvp === "rsvp_ya")).toHaveLength(4);
  });
});
