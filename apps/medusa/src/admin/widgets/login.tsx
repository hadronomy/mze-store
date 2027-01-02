import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { Button, Text, toast } from "@medusajs/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { SignInsResponse } from "../../api/auth/user/providers/types";
import { Flower } from "../components/login/flower";
import "../components/login/login.css";
import { PressedName } from "../components/login/pressed-name";
import { PocketIdMark } from "../components/pocket-id-mark";
import { sdk } from "../lib/client";

export const config = defineWidgetConfig({ zone: "login.before" });

const POCKET_ID = "pocket-id";

function usePocketId() {
  const { t } = useTranslation();
  const signIn = useMutation({
    mutationFn: async () => {
      const { location } = await sdk.client.fetch<{ readonly location: string }>(
        `/auth/user/${POCKET_ID}`,
        { method: "POST" },
      );
      window.location.assign(location);
    },
    onError: () => toast.error(t("login.pocketId.failed")),
  });
  const { reset } = signIn;

  // “Back” from Pocket ID can show this page exactly as the person left it, still opening.
  useEffect(() => {
    const comeBack = ({ persisted }: PageTransitionEvent) => {
      if (persisted) {
        reset();
      }
    };
    window.addEventListener("pageshow", comeBack);

    return () => window.removeEventListener("pageshow", comeBack);
  }, [reset]);

  // The browser is leaving the page after a success, so it still opens then.
  return { open: () => signIn.mutate(), opens: signIn.isPending || signIn.isSuccess };
}

/**
 * The way in for an Operator. Medusa reads what Pocket ID brings back, on this same page.
 *
 * The welcome above it is the one of Medusa, with the words of `src/admin/i18n`.
 */
function LoginWidget(): ReactNode {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: ["sign-ins"],
    queryFn: () => sdk.client.fetch<SignInsResponse>("/auth/user/providers"),
  });
  const { open, opens } = usePocketId();
  const has = (id: string) => data?.providers.some((one) => one.id === id) ?? false;
  const hasPassword = has("emailpass");
  // The button is there before the answer, so that the page does not jump when it comes.
  const hasPocketId = data === undefined || has(POCKET_ID);

  return (
    <div
      data-login
      data-opens={opens}
      className={`mt-3 flex flex-col ${hasPocketId ? "" : "-mb-3"}`}
    >
      <div className="login-stand">
        <Flower />
        {hasPocketId && (
          <Button
            className="relative grid w-full"
            variant={hasPassword ? "secondary" : "primary"}
            aria-disabled={opens}
            onClick={() => opens || open()}
          >
            <span className="login-words" aria-hidden={opens}>
              <PocketIdMark />
              {t("login.pocketId.continue")}
            </span>
            <span className="login-words" aria-hidden={!opens}>
              {t("login.pocketId.opens")}
            </span>
          </Button>
        )}
      </div>
      {hasPocketId && hasPassword && (
        <div className="mt-3 flex items-center gap-x-3">
          <hr className="h-px flex-1 border-0 bg-ui-border-base" />
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            {t("login.pocketId.or")}
          </Text>
          <hr className="h-px flex-1 border-0 bg-ui-border-base" />
        </div>
      )}
      <PressedName />
    </div>
  );
}

export default LoginWidget;
