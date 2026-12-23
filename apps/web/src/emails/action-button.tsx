import { Button } from "react-email";

/** The one thing to do next. Full width, so it's easy to tap on a phone. */
export function ActionButton({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <Button
      href={href}
      className="mt-6 box-border block w-full rounded-lg bg-ink px-6 py-4 text-center font-semibold text-base text-white no-underline"
    >
      {children}
    </Button>
  );
}
