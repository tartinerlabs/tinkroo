import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import type { Metadata } from "next";
import { Guides } from "./components/guides";
import { ContactRows, LegalRows } from "./components/link-rows";

export const metadata: Metadata = { title: "Help and legal" };

export default function HelpSettingsPage() {
  return (
    <SettingsPage title="Help and legal">
      <SettingsGroup title="Guides">
        <Guides />
      </SettingsGroup>
      <SettingsGroup title="Get help">
        <ContactRows />
      </SettingsGroup>
      <SettingsGroup title="Legal">
        <LegalRows />
      </SettingsGroup>
    </SettingsPage>
  );
}
