import { NextResponse } from "next/server";
import { getPublicSeatingData } from "@/lib/public-server";

export async function GET() {
  try {
    const payload = await getPublicSeatingData();
    return NextResponse.json(payload, {
      status: 200,
      headers: {
        // Short 30s edge/browser cache so hundreds of concurrent members don't spike Firestore reads
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (error) {
    console.error("Failed to fetch public seats:", error);
    return NextResponse.json(
      { error: "Gagal memuat denah kursi. Silakan muat ulang." },
      { status: 500 }
    );
  }
}
