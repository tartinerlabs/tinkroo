import { SettingsNav } from "@web/components/settings/settings-nav";

export default function MakerSettingsLayout({
  children,
}: LayoutProps<"/maker/settings">) {
  return (
    <div className="flex flex-col gap-8 pt-6 lg:flex-row">
      <SettingsNav isMaker={Promise.resolve(true)} />
      <div className="min-w-0 max-w-2xl flex-1">{children}</div>
    </div>
  );
}
