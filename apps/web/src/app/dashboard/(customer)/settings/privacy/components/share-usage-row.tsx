"use client";

import { Switch } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import { applyShareUsage } from "@web/components/providers";
import { authClient } from "@web/lib/auth-client";
import { useState } from "react";
import { setShareUsageAction } from "../actions";

export function ShareUsageRow({ shareUsage }: { shareUsage: boolean }) {
  const { data: session } = authClient.useSession();
  const [isOn, setIsOn] = useState(shareUsage);
  const { isPending, error, save } = useAutosave();

  function change(on: boolean) {
    setIsOn(on);
    save(
      async () => {
        const result = await setShareUsageAction(on);
        if (result.ok && session?.user) applyShareUsage(session.user, on);
        return result;
      },
      () => setIsOn(!on),
    );
  }

  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title id="share-usage">Help improve Tinkroo</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            Shares which pages and buttons you use on the web, so we can make
            Tinkroo better. We never sell it.
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Switch
            aria-labelledby="share-usage"
            isSelected={isOn}
            isDisabled={isPending}
            onChange={change}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </ItemCard.Action>
      </ItemCard>
      <SaveError error={error} />
    </>
  );
}
