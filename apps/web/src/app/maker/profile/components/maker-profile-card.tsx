import { buttonVariants, Card, Link } from "@heroui/react";
import { serializeOnboarding } from "@web/app/maker/onboarding/search-params";
import type { MakerProfile } from "@web/lib/data/types";
import NextLink from "next/link";

type Props = { profile?: MakerProfile };

export function MakerProfileCard({ profile }: Props) {
  const editHref = serializeOnboarding("/maker/onboarding", {
    step: "profile",
    from: "profile",
  });
  return (
    <Card id="about" className="scroll-mt-6">
      <Card.Header className="flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Card.Title>About you</Card.Title>
          <Card.Description>
            Customers see your name, experience and hours.
          </Card.Description>
        </div>
        <NextLink
          href={editHref}
          aria-label="Edit about you"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Edit
        </NextLink>
      </Card.Header>
      <Card.Content className="gap-6">
        {profile ? (
          <>
            <section aria-labelledby="public-h" className="flex flex-col gap-4">
              <h3 id="public-h" className="text-sm font-semibold">
                Customers see
              </h3>
              <dl className="grid gap-4 sm:grid-cols-3">
                <Detail label="Name" value={profile.displayName} />
                <Detail
                  label="Experience"
                  value={
                    profile.yearsExperience === undefined
                      ? undefined
                      : `${profile.yearsExperience} ${profile.yearsExperience === 1 ? "year" : "years"}`
                  }
                />
                <Detail label="Hours" value={profile.hours} />
              </dl>
            </section>
            <section
              aria-labelledby="private-h"
              className="flex flex-col gap-4"
            >
              <h3 id="private-h" className="text-sm font-semibold">
                Only Tinkroo sees
              </h3>
              <dl className="grid gap-4 sm:grid-cols-3">
                <Detail
                  label="You print as"
                  value={
                    profile.kind === "business"
                      ? `Registered business${profile.uen ? ` · ${profile.uen}` : ""}`
                      : "An individual"
                  }
                />
                <Detail label="Phone" value={profile.phone} />
                <Detail label="Country" value="Singapore" />
              </dl>
            </section>
          </>
        ) : (
          <p className="text-sm text-muted">
            Not set up yet. Add your name so customers know who they're picking.{" "}
            <Link href={editHref}>Add your details</Link>
          </p>
        )}
      </Card.Content>
    </Card>
  );
}

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted text-sm">{label}</dt>
      <dd className={value ? "font-medium" : "text-muted"}>
        {value || "Not added"}
      </dd>
    </div>
  );
}
