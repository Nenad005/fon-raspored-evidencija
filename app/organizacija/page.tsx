import { redirect } from "next/navigation";
import { pageUser } from "../../lib/http";
import { homePath } from "../../lib/auth-return";
import { Organization } from "../../components/organization";

export default async function Page() {
  const user = await pageUser();
  if (!user) redirect("/prijava");
  if (user.role !== "admin" && !user.professorYear)
    redirect(homePath(user.role));
  return <Organization initialYear={user.professorYear} />;
}
