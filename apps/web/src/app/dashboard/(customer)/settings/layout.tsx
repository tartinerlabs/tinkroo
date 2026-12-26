import { SettingsNav } from "@web/components/settings/settings-nav";
import { getOnboarding } from "@web/lib/data/maker/setup";

export default function SettingsLayout({
  children,
}: LayoutProps<"/dashboard/settings">) {
  const isMaker = getOnboarding().then((o) => o.canGoLive || o.acceptingJobs);
  return (
    <div className="flex flex-col gap-8 pt-6 lg:flex-row">
      <SettingsNav isMaker={isMaker} />
      <div className="min-w-0 max-w-2xl flex-1">{children}</div>
    </div>
  );
}
