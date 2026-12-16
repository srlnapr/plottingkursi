"use client";

import React, { useMemo, useState } from "react";
import { ArrowRightLeft, Check, Search, UserCheck } from "lucide-react";
import { Member, Team } from "@/lib/types";

interface MembersPanelProps {
  members: Member[];
  teams: Team[];
  onToggleCheckin: (memberId: string) => void;
  onChangeMemberTeam: (memberId: string, newTeamNo: number | null) => void;
  onPromoteUmumToMember: (umumId: string, targetMemberId: string) => void;
  onQuickFillGaps: () => void;
}

type FilterTab = "all" | "rsvp_ya" | "hadir" | "umum" | "unseated" | "no_team";

export function MembersPanel({
  members,
  teams,
  onToggleCheckin,
  onChangeMemberTeam,
  onPromoteUmumToMember,
  onQuickFillGaps,
}: MembersPanelProps) {
  const [filter, setFilter] = useState<FilterTab>("all");
  const [query, setQuery] = useState("");
  const [mergeTargetByUmum, setMergeTargetByUmum] = useState<Record<string, string>>({});

  const teamByNo = useMemo(() => {
    const map = new Map<number, Team>();
    for (const t of teams) map.set(t.no, t);
    return map;
  }, [teams]);

  const regularMembers = useMemo(
    () => members.filter((m) => m.kategori === "member"),
    [members]
  );

  const umumMembers = useMemo(
    () => members.filter((m) => m.kategori === "umum"),
    [members]
  );

  const counts = useMemo(() => {
    return {
      all: members.length,
      rsvp_ya: members.filter((m) => m.statusRsvp === "rsvp_ya").length,
      hadir: members.filter((m) => m.hadir).length,
      umum: umumMembers.length,
      unseated: members.filter((m) => (m.statusRsvp === "rsvp_ya" || m.hadir) && !m.kursi).length,
      no_team: members.filter((m) => m.kategori === "member" && m.noTim === null).length,
    };
  }, [members, umumMembers.length]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return members
      .filter((m) => {
        if (filter === "rsvp_ya" && m.statusRsvp !== "rsvp_ya") return false;
        if (filter === "hadir" && !m.hadir) return false;
        if (filter === "umum" && m.kategori !== "umum") return false;
        if (filter === "unseated" && !((m.statusRsvp === "rsvp_ya" || m.hadir) && !m.kursi))
          return false;
        if (filter === "no_team" && !(m.kategori === "member" && m.noTim === null)) return false;

        if (!needle) return true;
        return (
          m.nama.toLowerCase().includes(needle) ||
          m.namaTim.toLowerCase().includes(needle) ||
          m.nim.toLowerCase().includes(needle) ||
          (m.kursi ?? "").toLowerCase().includes(needle)
        );
      })
      .slice(0, 120);
  }, [members, filter, query]);

  return (
    <div className="space-y-5">
      {/* Umum reconciliation helper (PRD requirement) */}
      {umumMembers.length > 0 && (
        <section
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                Daftar Peserta Umum ({umumMembers.length})
              </h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Jika peserta Umum ternyata member yang salah ketik nama/NIM saat RSVP, gabungkan ke data member aslinya di sini.
              </p>
            </div>
          </div>

          <div className="divide-y rounded-xl border" style={{ borderColor: "var(--border-hairline)" }}>
            {umumMembers.map((u) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-[180px]">
                  <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {u.nama}
                  </p>
                  <p className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
                    NIM: {u.nim || "-"} · Kursi: {u.kursi ?? "Belum duduk"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={mergeTargetByUmum[u.id] ?? ""}
                    onChange={(e) =>
                      setMergeTargetByUmum((prev) => ({ ...prev, [u.id]: e.target.value }))
                    }
                    className="h-8 max-w-[240px] rounded-lg border px-2 text-xs"
                    style={{
                      backgroundColor: "var(--bg-page)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="">Pindahkan ke member...</option>
                    {regularMembers.map((rm) => (
                      <option key={rm.id} value={rm.id}>
                        {rm.nama} ({rm.namaTim})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!mergeTargetByUmum[u.id]}
                    onClick={() => {
                      const targetId = mergeTargetByUmum[u.id];
                      if (!targetId) return;
                      onPromoteUmumToMember(u.id, targetId);
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium disabled:opacity-40"
                    style={{
                      borderColor: "var(--accent)",
                      color: "var(--accent)",
                    }}
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Pindahkan
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search + filter pills + H-day action */}
      <section
        className="rounded-2xl border p-4 space-y-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              strokeWidth={1.5}
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, NIM, nama tim, atau kode kursi"
              className="h-9 w-full rounded-lg border pl-9 pr-3 text-xs outline-none"
              style={{
                backgroundColor: "var(--bg-page)",
                borderColor: "var(--border-strong)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <button
            type="button"
            onClick={onQuickFillGaps}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium text-white"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <UserCheck className="h-4 w-4" strokeWidth={1.5} />
            Tempatkan yang baru check-in (Isi celah)
          </button>
        </div>

        {/* Filter pills (horizontal scroll on mobile) */}
        <div className="no-scrollbar flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs">
          {(
            [
              ["all", `Semua (${counts.all})`],
              ["rsvp_ya", `RSVP Ya (${counts.rsvp_ya})`],
              ["hadir", `Check-in Hari H (${counts.hadir})`],
              ["umum", `Umum (${counts.umum})`],
              ["unseated", `Hadir belum dapat kursi (${counts.unseated})`],
              ["no_team", `Tanpa tim (${counts.no_team})`],
            ] as Array<[FilterTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className="shrink-0 rounded-lg border px-3 py-1.5 font-medium transition-colors"
              style={{
                backgroundColor: filter === key ? "var(--text-primary)" : "var(--bg-page)",
                borderColor: filter === key ? "var(--text-primary)" : "var(--border-hairline)",
                color: filter === key ? "#ffffff" : "var(--text-secondary)",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Mobile Member Cards (< md) */}
        <div className="space-y-2.5 md:hidden">
          {filtered.map((m) => {
            const team = m.noTim !== null ? teamByNo.get(m.noTim) : undefined;
            return (
              <div
                key={m.id}
                className="rounded-xl border p-3 space-y-2.5 text-xs"
                style={{ backgroundColor: "var(--bg-page)", borderColor: "var(--border-hairline)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                      {m.nama}
                    </p>
                    <p className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {m.nim || "NIM kosong"} {m.roleDiTim ? `· ${m.roleDiTim}` : ""}
                    </p>
                  </div>
                  {m.kursi ? (
                    <span
                      className="font-mono-tabular shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent-soft-ink)",
                      }}
                    >
                      {m.kursi}
                    </span>
                  ) : (
                    <span className="shrink-0 text-[11px]" style={{ color: "var(--text-muted)" }}>
                      Belum duduk
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {m.kategori === "umum" ? (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                      Umum
                    </span>
                  ) : (
                    <select
                      value={m.noTim ?? ""}
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        onChangeMemberTeam(m.id, val);
                      }}
                      aria-label={`Tim untuk ${m.nama}`}
                      className="h-8 max-w-[200px] rounded-lg border px-2 text-xs"
                      style={{
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <option value="">Tanpa tim</option>
                      {teams.map((t) => (
                        <option key={t.no} value={t.no}>
                          #{t.no} {t.nama}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block rounded-md px-2 py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor:
                          m.statusRsvp === "rsvp_ya"
                            ? "#dcfce7"
                            : m.statusRsvp === "rsvp_tidak"
                            ? "#fee2e2"
                            : "var(--bg-subtle)",
                        color:
                          m.statusRsvp === "rsvp_ya"
                            ? "#166534"
                            : m.statusRsvp === "rsvp_tidak"
                            ? "#991b1b"
                            : "var(--text-muted)",
                      }}
                    >
                      {m.statusRsvp === "rsvp_ya"
                        ? "RSVP Ya"
                        : m.statusRsvp === "rsvp_tidak"
                        ? "Tidak"
                        : "Belum"}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleCheckin(m.id)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: m.hadir ? "var(--accent)" : "var(--bg-surface)",
                        borderColor: m.hadir ? "var(--accent)" : "var(--border-strong)",
                        color: m.hadir ? "#ffffff" : "var(--text-primary)",
                      }}
                    >
                      {m.hadir && <Check className="h-3 w-3" strokeWidth={2} />}
                      {m.hadir ? "Hadir" : "Check-in"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border-hairline)" }}>
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr
                className="border-b"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-secondary)",
                }}
              >
                <th className="px-3 py-2.5 font-medium">Nama & NIM</th>
                <th className="px-3 py-2.5 font-medium">Tim</th>
                <th className="px-3 py-2.5 font-medium">Role</th>
                <th className="px-3 py-2.5 font-medium">RSVP</th>
                <th className="px-3 py-2.5 font-medium">Hadir Hari H</th>
                <th className="px-3 py-2.5 font-medium">Kursi</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border-hairline)" }}>
              {filtered.map((m) => {
                const team = m.noTim !== null ? teamByNo.get(m.noTim) : undefined;
                return (
                  <tr key={m.id} className="hover:bg-black/[0.015]">
                    <td className="px-3 py-2.5">
                      <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                        {m.nama}
                      </p>
                      <p className="font-mono-tabular text-[11px]" style={{ color: "var(--text-muted)" }}>
                        {m.nim || "NIM kosong"}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      {m.kategori === "umum" ? (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                          Umum
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <select
                            value={m.noTim ?? ""}
                            onChange={(e) => {
                              const val = e.target.value ? Number(e.target.value) : null;
                              onChangeMemberTeam(m.id, val);
                            }}
                            aria-label={`Tim untuk ${m.nama}`}
                            className="h-7 max-w-[180px] rounded border px-1.5 text-[11px]"
                            style={{
                              backgroundColor: "var(--bg-page)",
                              borderColor: "var(--border-hairline)",
                              color: "var(--text-primary)",
                            }}
                          >
                            <option value="">Tanpa tim</option>
                            {teams.map((t) => (
                              <option key={t.no} value={t.no}>
                                #{t.no} {t.nama}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5" style={{ color: "var(--text-secondary)" }}>
                      <p>{m.roleDiTim || "-"}</p>
                      {m.roleTeknis && (
                        <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          {m.roleTeknis}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className="inline-block rounded-md px-2 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor:
                            m.statusRsvp === "rsvp_ya"
                              ? "#dcfce7"
                              : m.statusRsvp === "rsvp_tidak"
                              ? "#fee2e2"
                              : "var(--bg-subtle)",
                          color:
                            m.statusRsvp === "rsvp_ya"
                              ? "#166534"
                              : m.statusRsvp === "rsvp_tidak"
                              ? "#991b1b"
                              : "var(--text-muted)",
                        }}
                      >
                        {m.statusRsvp === "rsvp_ya"
                          ? "RSVP Ya"
                          : m.statusRsvp === "rsvp_tidak"
                          ? "RSVP Tidak"
                          : "Belum RSVP"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleCheckin(m.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: m.hadir ? "var(--accent)" : "var(--bg-surface)",
                          borderColor: m.hadir ? "var(--accent)" : "var(--border-strong)",
                          color: m.hadir ? "#ffffff" : "var(--text-primary)",
                        }}
                      >
                        {m.hadir && <Check className="h-3 w-3" strokeWidth={2} />}
                        {m.hadir ? "Hadir" : "Tandai hadir"}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular">
                      {m.kursi ? (
                        <span
                          className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: "var(--accent-soft)",
                            color: "var(--accent-soft-ink)",
                          }}
                        >
                          {m.kursi}
                        </span>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          Menampilkan {filtered.length} baris (maks. 120 baris per tampilan; gunakan kolom pencarian untuk menyaring cepat).
        </p>
      </section>
    </div>
  );
}
