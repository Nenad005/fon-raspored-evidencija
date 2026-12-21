import { ModerationClass } from "../../../components/moderation-class";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ModerationClass key={id} id={id} />;
}
