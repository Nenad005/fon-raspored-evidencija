import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AttendanceCheckIn } from "../../../../components/attendance-check-in";

export const metadata: Metadata = {
  title: "Prijava prisustva · FON Evidencija",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; token: string }>;
}) {
  const { id, token } = await params;
  if (!/^[1-9]\d*$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();
  return <AttendanceCheckIn id={id} token={token} />;
}
