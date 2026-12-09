import { DashboardShell } from "@/components/shell/DashboardShell";

interface RoomRouteProps {
  params: Promise<{ id: string }>;
}

export default async function SharedRoomPage({ params }: RoomRouteProps) {
  const { id } = await params;
  return <DashboardShell initialMode="focus" initialRoomId={id} />;
}
