import { DashboardShell } from "@/components/shell/DashboardShell";

interface PresetRouteProps {
  params: Promise<{ id: string }>;
}

export default async function PresetSharePage({ params }: PresetRouteProps) {
  const { id } = await params;
  return <DashboardShell initialMode="focus" initialPresetId={id} />;
}
