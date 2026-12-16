import React from "react";
import { getPublicSeatingData } from "@/lib/public-server";
import { PublicSeatingClient } from "@/components/PublicSeatingClient";

export const revalidate = 30;

interface TeamPageProps {
  params: Promise<{ no: string }>;
}

export default async function TeamDirectPage({ params }: TeamPageProps) {
  const [payload, routeParams] = await Promise.all([getPublicSeatingData(), params]);
  const teamNo = Number(routeParams.no);
  const validTeamNo = Number.isInteger(teamNo) && teamNo > 0 ? teamNo : null;

  return (
    <PublicSeatingClient
      config={payload.config}
      seats={payload.seats}
      mode={payload.mode}
      initialTeamNo={validTeamNo}
    />
  );
}
