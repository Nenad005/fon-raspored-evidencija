import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "../../lib/prisma";
import { Organization } from "../../components/organization";

export default async function Page() {
  const token = (await cookies()).get("fon_session")?.value;
  const session = token ? await prisma.authSession.findFirst({
    where: { token, expires_at: { gt: BigInt(Date.now()) } }, include: { user: true },
  }) : null;
  if (!session) redirect("/prijava");
  const user = session.user;
  const assignment = user.role === "moderator" ? await prisma.teachingAssignment.findFirst({
    where: { user_id: user.id, profesor: true }, orderBy: { academic_year: "desc" },
  }) : null;
  if (user.role !== "admin" && !assignment) redirect(user.role === "student" ? "/raspored" : "/moderacija");
  return <Organization initialYear={assignment?.academic_year} />;
}
