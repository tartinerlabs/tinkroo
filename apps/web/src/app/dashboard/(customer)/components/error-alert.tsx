import { Alert } from "@heroui/react";

/** Shows a failed action's message inside the open dialog. */
export function ErrorAlert({ error }: { error?: string }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {error ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{error}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
    </div>
  );
}
