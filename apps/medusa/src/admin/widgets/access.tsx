import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LookBar } from "../components/access/look-bar";
import { MenuFilter } from "../components/access/menu-filter";
import { PasskeyPrompt } from "../components/access/passkey-prompt";
import { myAccess } from "../lib/me";
import { usePasskeyRequests } from "../lib/passkey";

// The top bar is on every page, so this is the one place that is always there.
export const config = defineWidgetConfig({ zone: "topbar" });

/** What access needs around each page. It has no look of its own. */
function AccessWidget(): ReactNode {
  const { data: me } = useQuery(myAccess);
  const waiting = usePasskeyRequests();

  return (
    <>
      {me && <MenuFilter me={me} />}
      {me?.look && <LookBar group={me.look} />}
      {waiting && <PasskeyPrompt waiting={waiting} />}
    </>
  );
}

export default AccessWidget;
