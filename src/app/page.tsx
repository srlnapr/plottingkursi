import React from "react";
import { getPublicSeatingData } from "@/lib/public-server";
import { PublicSeatingClient } from "@/components/PublicSeatingClient";

export const revalidate = 30;

interface HomePageProps {
  searchParams: Promise<{ kursi?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [payload, params] = await Promise.all([getPublicSeatingData(), searchParams]);
  const initialSeatCode = typeof params.kursi === "string" ? params.kursi.trim().toUpperCase() : null;

  return (
    <PublicSeatingClient
      config={payload.config}
      seats={payload.seats}
      mode={payload.mode}
      initialSeatCode={initialSeatCode}
    />
  );
}
