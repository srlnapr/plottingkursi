"use client";

import React from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { EventConfig, Member, Team } from "@/lib/types";
import { formatSeatCode } from "@/lib/seat-algorithm";

interface PrintSectionViewProps {
  config: EventConfig;
  members: Member[];
  teams: Team[];
  onClose: () => void;
}

export function PrintSectionView({
  config,
  members,
  teams,
  onClose,
}: PrintSectionViewProps) {
  const { sections, rowsPerSection, seatsPerRow } = config;

  const teamByNo = new Map<number, Team>();
  for (const t of teams) teamByNo.set(t.no, t);

  const memberBySeat = new Map<string, Member>();
  for (const m of members) {
    if (m.kursi) memberBySeat.set(m.kursi, m);
  }

  return (
    <div className="min-h-screen bg-white text-black">
      {/* Control bar (hidden on print) */}
      <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-neutral-50 px-6 py-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-900"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Kembali ke Admin
        </button>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-600">
            Format cetak A4 · 1 halaman per Blok untuk ditempel di aula &amp; pegangan Core Team
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1a73e8] px-4 text-xs font-medium text-white"
          >
            <Printer className="h-4 w-4" strokeWidth={1.5} />
            Cetak / Simpan PDF
          </button>
        </div>
      </div>

      {/* One printable sheet per section */}
      <div className="mx-auto max-w-5xl p-6 space-y-10">
        {sections.map((section) => {
          const sectionOccupants: Array<{ kode: string; member: Member; pic: string }> = [];
          for (let r = 1; r <= rowsPerSection; r++) {
            for (let s = 1; s <= seatsPerRow; s++) {
              const code = formatSeatCode(section, r, s);
              const occ = memberBySeat.get(code);
              if (occ) {
                const pic = occ.noTim !== null ? teamByNo.get(occ.noTim)?.pic ?? "-" : "-";
                sectionOccupants.push({ kode: code, member: occ, pic });
              }
            }
          }

          return (
            <article key={section} className="print-section-break space-y-5">
              <header className="flex items-end justify-between border-b-2 border-black pb-3">
                <div>
                  <p className="text-xs font-medium text-neutral-600">
                    {config.eventName} · {config.venueName}
                  </p>
                  <h1 className="text-2xl font-semibold">Section {section}</h1>
                </div>
                <div className="text-right text-xs">
                  <p className="font-mono-tabular font-semibold">
                    {sectionOccupants.length} / {rowsPerSection * seatsPerRow} kursi terisi
                  </p>
                  <p className="text-neutral-600">{config.eventDate}</p>
                </div>
              </header>

              {/* Visual grid */}
              <div className="rounded-lg border border-black p-3">
                <div className="mb-2 border-b border-neutral-300 pb-1.5 text-center text-xs font-semibold">
                  ↑ Arah Panggung (Baris 1 paling depan, Kursi 1 paling kiri)
                </div>
                <div className="space-y-1.5">
                  {Array.from({ length: rowsPerSection }, (_, rIdx) => {
                    const rowNum = rIdx + 1;
                    return (
                      <div
                        key={rowNum}
                        className="grid items-stretch gap-1.5"
                        style={{
                          gridTemplateColumns: `28px repeat(${seatsPerRow}, minmax(0, 1fr))`,
                        }}
                      >
                        <div className="font-mono-tabular flex items-center justify-center text-xs font-semibold">
                          B{rowNum}
                        </div>
                        {Array.from({ length: seatsPerRow }, (_, sIdx) => {
                          const seatNum = sIdx + 1;
                          const code = formatSeatCode(section, rowNum, seatNum);
                          const occ = memberBySeat.get(code);
                          return (
                            <div
                              key={code}
                              className="min-h-[54px] rounded border border-neutral-400 p-1.5 text-[10px] leading-tight"
                            >
                              <div className="font-mono-tabular font-semibold text-neutral-700">
                                {code}
                              </div>
                              {occ ? (
                                <>
                                  <p className="mt-0.5 truncate font-semibold text-black">
                                    {occ.nama}
                                  </p>
                                  <p className="truncate text-[9px] text-neutral-700">
                                    {occ.namaTim}
                                  </p>
                                </>
                              ) : (
                                <p className="mt-1 text-neutral-400">Kosong</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Compact tabular roster for PIC checklist */}
              {sectionOccupants.length > 0 && (
                <div>
                  <h2 className="mb-2 text-xs font-semibold">
                    Daftar Kursi Section {section} ({sectionOccupants.length} orang)
                  </h2>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[10px]">
                    {sectionOccupants.map((item) => (
                      <div
                        key={item.kode}
                        className="flex items-center justify-between border-b border-neutral-200 py-0.5"
                      >
                        <span className="truncate">
                          <strong className="font-mono-tabular mr-1.5">{item.kode}</strong>
                          {item.member.nama}
                        </span>
                        <span className="ml-2 shrink-0 text-neutral-600">
                          {item.member.namaTim}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
