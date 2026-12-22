"use client";

import { Button, Separator, toast } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { StatusMark } from "@web/components/settings/status-mark";
import type { LoggedInDevice } from "@web/lib/data/settings/types";
import type { ActionResult } from "@web/lib/data/types";
import { formatDay } from "@web/lib/format";
import { Laptop, Smartphone } from "lucide-react";
import { Fragment, useState, useTransition } from "react";
import { logOutDeviceAction, logOutOtherDevicesAction } from "../actions";

export function DeviceRows({ devices }: { devices: LoggedInDevice[] }) {
  const [isPending, startTransition] = useTransition();
  /** The device being logged out, or "others". */
  const [target, setTarget] = useState<string>();

  function run(id: string, action: () => Promise<ActionResult>) {
    setTarget(id);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok)
          toast.success("Logged out. It can take up to 30 minutes.");
        else toast.danger(result.error);
      } catch {
        toast.danger("Couldn’t log out. Check your connection and try again.");
      }
    });
  }

  return (
    <>
      {devices.map((device, i) => {
        const Icon = device.kind === "phone" ? Smartphone : Laptop;
        return (
          <Fragment key={device.id}>
            {i > 0 ? <Separator /> : null}
            <ItemCard>
              <ItemCard.Icon>
                <Icon aria-hidden="true" />
              </ItemCard.Icon>
              <ItemCard.Content>
                <ItemCard.Title>{device.name}</ItemCard.Title>
                <ItemCard.Description>
                  {device.isCurrent
                    ? "Active now"
                    : `Last active around ${formatDay(device.lastActiveAt)}`}
                </ItemCard.Description>
              </ItemCard.Content>
              <ItemCard.Action>
                {device.isCurrent ? (
                  <StatusMark>This one</StatusMark>
                ) : (
                  <Button
                    variant="tertiary"
                    aria-label={`Log out ${device.name}`}
                    isPending={isPending && target === device.id}
                    isDisabled={isPending}
                    onPress={() =>
                      run(device.id, () => logOutDeviceAction(device.id))
                    }
                  >
                    Log out
                  </Button>
                )}
              </ItemCard.Action>
            </ItemCard>
          </Fragment>
        );
      })}
      {devices.some((device) => !device.isCurrent) ? (
        <>
          <Separator />
          <ItemCard>
            <Button
              variant="tertiary"
              isPending={isPending && target === "others"}
              isDisabled={isPending}
              onPress={() => run("others", () => logOutOtherDevicesAction())}
            >
              Log out everywhere else
            </Button>
          </ItemCard>
        </>
      ) : null}
    </>
  );
}
