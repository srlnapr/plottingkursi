import { describe, expect, it } from "vitest";
import { generatePrdDemoDataset } from "./demo-data";

describe("Public seating privacy invariants", () => {
  it("never includes NIM, WhatsApp, Email, Universitas, or Role Teknis in publicSeats payload", () => {
    const demo = generatePrdDemoDataset();
    const publicSeatValues = Object.values(demo.publicSeats);
    expect(publicSeatValues.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(publicSeatValues);
    const forbiddenKeys = [
      '"nim"',
      '"roleTeknis"',
      '"whatsapp"',
      '"email"',
      '"universitas"',
      '"statusRsvp"',
      '"kodeUndangan"',
    ];

    for (const key of forbiddenKeys) {
      expect(serialized).not.toContain(key);
    }

    // Ensure no member NIM value leaks into serialized publicSeats
    for (const member of demo.members) {
      if (member.nim) {
        expect(serialized).not.toContain(member.nim);
      }
    }
  });
});
