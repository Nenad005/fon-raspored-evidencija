import { AuthForm } from "../../components/auth-form";
import { attendanceReturn } from "../../lib/auth-return";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  return <AuthForm returnTo={attendanceReturn((await searchParams).next)} />;
}
