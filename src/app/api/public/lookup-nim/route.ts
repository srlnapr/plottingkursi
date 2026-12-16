import { NextRequest, NextResponse } from "next/server";
import { lookupSeatByNimServer } from "@/lib/public-server";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { nim?: unknown };
    const nim = typeof body?.nim === "string" ? body.nim.trim() : "";

    if (nim.length < 4 || nim.length > 32) {
      return NextResponse.json(
        { found: false, error: "Masukkan NIM yang valid (4–32 karakter)." },
        { status: 400 }
      );
    }

    const result = await lookupSeatByNimServer(nim);

    if (result.status === "unpublished") {
      return NextResponse.json(
        { found: false, error: result.message ?? "Denah kursi belum dibuka." },
        { status: 403 }
      );
    }

    if (result.status === "unavailable") {
      return NextResponse.json(
        { found: false, error: result.message },
        { status: 503 }
      );
    }

    if (result.status === "not_found" || !result.seat) {
      return NextResponse.json({ found: false }, { status: 200 });
    }

    // Strictly return public seat info only — NEVER echo back NIM
    return NextResponse.json(
      {
        found: true,
        kode: result.seat.kode,
        nama: result.seat.nama,
        namaTim: result.seat.namaTim,
        noTim: result.seat.noTim,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("NIM lookup failed:", error);
    return NextResponse.json(
      { found: false, error: "Terjadi kesalahan saat mencari NIM." },
      { status: 500 }
    );
  }
}
