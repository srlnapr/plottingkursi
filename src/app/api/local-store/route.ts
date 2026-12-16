import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isFirebaseConfigured } from "@/lib/firebase-client";
import { LocalDatabaseState, readLocalDb, resetLocalDb, writeLocalDb } from "@/lib/local-store";

/**
 * Local JSON store API — ONLY active when Firebase environment variables are not configured.
 * Allows full end-to-end testing of Admin + Public + NIM Lookup + /tim/[no] in local demo mode.
 */
export async function GET() {
  if (isFirebaseConfigured) {
    return NextResponse.json({ error: "Not available in Firebase mode" }, { status: 404 });
  }
  const db = readLocalDb();
  return NextResponse.json(db, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (isFirebaseConfigured) {
    return NextResponse.json({ error: "Not available in Firebase mode" }, { status: 404 });
  }
  try {
    const body = (await request.json()) as { action?: string; state?: LocalDatabaseState };
    if (body.action === "reset") {
      const fresh = resetLocalDb();
      revalidatePath("/", "layout");
      return NextResponse.json(fresh, { status: 200 });
    }
    if (!body.state || !body.state.config || !Array.isArray(body.state.members)) {
      return NextResponse.json({ error: "Invalid state payload" }, { status: 400 });
    }
    writeLocalDb(body.state);
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("Local store write error:", error);
    return NextResponse.json({ error: "Gagal menyimpan state lokal" }, { status: 500 });
  }
}
