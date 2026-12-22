"use client";

import { Button, Separator, toast } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { formatDay } from "@web/lib/format";
import { Fragment, useState, useTransition } from "react";
import { unblockUserAction } from "../actions";

type Person = { id: string; name: string; blockedAt: string };

export function BlockedPeopleRows({ people }: { people: Person[] }) {
  const [isPending, startTransition] = useTransition();
  const [target, setTarget] = useState<string>();

  if (people.length === 0)
    return (
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Description>
            You haven’t blocked anyone.
          </ItemCard.Description>
        </ItemCard.Content>
      </ItemCard>
    );

  function unblock(id: string) {
    setTarget(id);
    startTransition(async () => {
      try {
        const result = await unblockUserAction(id);
        if (!result.ok) toast.danger(result.error);
      } catch {
        toast.danger("Couldn’t unblock. Check your connection and try again.");
      }
    });
  }

  return people.map((person, i) => (
    <Fragment key={person.id}>
      {i > 0 ? <Separator /> : null}
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title>{person.name}</ItemCard.Title>
          <ItemCard.Description>
            Blocked {formatDay(person.blockedAt)}
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Button
            variant="tertiary"
            aria-label={`Unblock ${person.name}`}
            isPending={isPending && target === person.id}
            isDisabled={isPending}
            onPress={() => unblock(person.id)}
          >
            Unblock
          </Button>
        </ItemCard.Action>
      </ItemCard>
    </Fragment>
  ));
}
