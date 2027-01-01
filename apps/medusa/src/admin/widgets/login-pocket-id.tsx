import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { Button, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { SignInsResponse } from "../../api/auth/user/providers/types";
import { PRESS } from "../components/catalog/motion";
import { PocketIdMark } from "../components/pocket-id-mark";
import { sdk } from "../lib/client";

export const config = defineWidgetConfig({ zone: "login.before" });

const POCKET_ID = "pocket-id";

/** The way in for an Operator. Medusa reads what Pocket ID brings back, on this same page. */
function LoginPocketIdWidget(): ReactNode {
  const { data } = useQuery({
    queryKey: ["sign-ins"],
    queryFn: () => sdk.client.fetch<SignInsResponse>("/auth/user/providers"),
  });
  const signIn = useMutation({
    mutationFn: async () => {
      const { location } = await sdk.client.fetch<{ readonly location: string }>(
        `/auth/user/${POCKET_ID}`,
        { method: "POST" },
      );
      window.location.assign(location);
    },
    onError: () => toast.error("Pocket ID does not answer. Try again in a moment."),
  });

  const has = (id: string) => data?.providers.some((one) => one.id === id) ?? false;
  if (!has(POCKET_ID)) {
    return null;
  }
  const hasPassword = has("emailpass");

  return (
    <div className="flex flex-col gap-y-3">
      <Button
        className={`w-full ${PRESS}`}
        variant={hasPassword ? "secondary" : "primary"}
        // The browser is leaving the page, so the button stays busy until it is gone.
        isLoading={signIn.isPending || signIn.isSuccess}
        onClick={() => signIn.mutate()}
      >
        <PocketIdMark />
        Continue with Pocket ID
      </Button>
      {hasPassword && (
        <div className="flex items-center gap-x-3">
          <hr className="h-px flex-1 border-0 bg-ui-border-base" />
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            or
          </Text>
          <hr className="h-px flex-1 border-0 bg-ui-border-base" />
        </div>
      )}
    </div>
  );
}

export default LoginPocketIdWidget;
