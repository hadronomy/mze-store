import { Eye } from "@medusajs/icons";
import { Button, Text, toast } from "@medusajs/ui";
import { useMutation } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useHref } from "react-router-dom";
import { ACCESS } from "../../lib/access";
import { sdk } from "../../lib/client";
import { PRESS } from "../catalog/motion";

/** Starts or ends the look through the eyes of a group. Every page is another one then, so the admin loads again. */
export function useLook(to: string) {
  const href = useHref(to);

  return useMutation({
    mutationFn: (group: string | null) =>
      sdk.client.fetch(`${ACCESS}/look`, { method: "POST", body: { group } }),
    onSuccess: () => window.location.assign(href),
    onError: ({ message }) => toast.error(message),
  });
}

/** Stays on every page, so that nobody forgets through whose eyes they look. */
export function LookBar({ group }: { group: string }): ReactNode {
  const look = useLook("/settings/access");

  return createPortal(
    <div
      role="status"
      className="bg-ui-contrast-bg-base shadow-elevation-flyout fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-xl items-center justify-between gap-x-4 rounded-xl py-2 pl-4 pr-2"
    >
      {/* Room below the page, so that the bar never hides its last line. */}
      <style>{"main { padding-bottom: 4rem }"}</style>
      <div className="flex min-w-0 items-center gap-x-3">
        <Eye className="text-ui-contrast-fg-secondary shrink-0" />
        <Text size="small" leading="compact" className="text-ui-contrast-fg-primary text-pretty">
          You see the admin as {group}. You can look, and nothing changes.
        </Text>
      </div>
      <Button
        size="small"
        variant="secondary"
        className={PRESS}
        isLoading={look.isPending || look.isSuccess}
        onClick={() => look.mutate(null)}
      >
        Leave
      </Button>
    </div>,
    document.body,
  );
}
