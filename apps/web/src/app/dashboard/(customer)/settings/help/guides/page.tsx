import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import type { Metadata } from "next";
import { Guides } from "../components/guides";

export const metadata: Metadata = { title: "Guides" };

export default function GuidesPage() {
  return (
    <SettingsPage title="Guides">
      <SettingsGroup title="Ordering on Tinkroo">
        <Guides />
      </SettingsGroup>
    </SettingsPage>
  );
}
