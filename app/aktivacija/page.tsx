import { AuthForm } from "../../components/auth-form";
import { attendanceReturn } from "../../lib/auth-return";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  return (
    <AuthForm
      activation
      returnTo={attendanceReturn((await searchParams).next)}
    />
  );
}
