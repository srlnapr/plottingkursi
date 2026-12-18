"use client";

import React from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { EventConfig, Member, Team } from "@/lib/types";
import { formatSeatCode, getSectionDimensions } from "@/lib/seat-algorithm";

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
  const { sections } = config;

  const teamByNo = new Map<number, Team>();
  for (const t of teams) teamByNo.set(t.no, t);

  const memberBySeat = new Map<string, Member>();
  for (const m of members) {
    if (m.kursi) memberBySeat.set(m.kursi, m);
  }

  return (
    <div className="min-h-screen bg-white text-black">
      {/* Control bar (hidden on print) */}
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-neutral-50 px-6 py-3">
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
            Format cetak A4 Landscape · 1 halaman per Blok untuk ditempel di aula &amp; pegangan Core Team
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

      {/* One printable sheet per block */}
      <div className="mx-auto max-w-6xl p-6 space-y-10">
        {sections.map((section) => {
          const dim = getSectionDimensions(config, section);
          const blockCapacity = dim.rows * dim.seatsPerRow;
          const sectionOccupants: Array<{ kode: string; member: Member }> = [];
          for (let r = 1; r <= dim.rows; r++) {
            for (let s = 1; s <= dim.seatsPerRow; s++) {
              const code = formatSeatCode(section, r, s);
              const occ = memberBySeat.get(code);
              if (occ) {
                sectionOccupants.push({ kode: code, member: occ });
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
                  <h1 className="text-2xl font-semibold">
                    Blok {section} ({dim.seatsPerRow}×{dim.rows} · {blockCapacity} Kursi)
                  </h1>
                </div>
                <div className="text-right text-xs">
                  <p className="font-mono-tabular font-semibold">
                    {sectionOccupants.length} / {blockCapacity} kursi terisi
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
                  {Array.from({ length: dim.rows }, (_, rIdx) => {
                    const rowNum = rIdx + 1;
                    return (
                      <div
                        key={rowNum}
                        className="grid items-stretch gap-1"
                        style={{
                          gridTemplateColumns: `26px repeat(${dim.seatsPerRow}, minmax(0, 1fr))`,
                        }}
                      >
                        <div className="font-mono-tabular flex items-center justify-center text-xs font-semibold">
                          B{rowNum}
                        </div>
                        {Array.from({ length: dim.seatsPerRow }, (_, sIdx) => {
                          const seatNum = sIdx + 1;
                          const code = formatSeatCode(section, rowNum, seatNum);
                          const occ = memberBySeat.get(code);
                          return (
                            <div
                              key={code}
                              className="min-h-[52px] rounded border border-neutral-400 p-1 text-[9px] leading-tight overflow-hidden"
                            >
                              <div className="font-mono-tabular font-semibold text-neutral-700">
                                {code}
                              </div>
                              {occ ? (
                                <>
                                  <p className="mt-0.5 truncate font-semibold text-black">
                                    {occ.nama}
                                  </p>
                                  <p className="truncate text-[8.5px] text-neutral-700">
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

              {/* Compact tabular roster for Core Team checklist */}
              {sectionOccupants.length > 0 && (
                <div>
                  <h2 className="mb-2 text-xs font-semibold">
                    Daftar Kursi Blok {section} ({sectionOccupants.length} orang)
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-1 text-[10px]">
                    {sectionOccupants.map((item) => {
                      const team = item.member.noTim !== null ? teamByNo.get(item.member.noTim) : undefined;
                      return (
                        <div
                          key={item.kode}
                          className="flex items-center justify-between border-b border-neutral-200 py-0.5"
                        >
                          <span className="truncate">
                            <strong className="font-mono-tabular mr-1.5">{item.kode}</strong>
                            {item.member.nama}
                          </span>
                          <span className="ml-2 shrink-0 text-neutral-600">
                            {team?.nama ?? item.member.namaTim}
                          </span>
                        </div>
                      );
                    })}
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
