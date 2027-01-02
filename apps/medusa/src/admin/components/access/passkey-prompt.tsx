import { Button, Prompt } from "@medusajs/ui";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { Waiting } from "../../lib/passkey";

const PROOF = "/admin/access/proof";

/**
 * Asks for the passkey in the middle of something. The button opens the window,
 * because a browser only lets a click do that.
 */
export function PasskeyPrompt({ waiting: { ability, answer } }: { waiting: Waiting }): ReactNode {
  useEffect(() => {
    const channel = new BroadcastChannel("mze-access");
    channel.addEventListener("message", () => answer(true));
    return () => channel.close();
  }, [answer]);

  return (
    <Prompt open variant="confirmation" onOpenChange={(isOpen) => !isOpen && answer(false)}>
      <Prompt.Content>
        <Prompt.Header>
          <Prompt.Title>Use your passkey again</Prompt.Title>
          <Prompt.Description className="text-pretty">
            “{Shop.get(ability).title}” needs it. It lasts 15 minutes.
          </Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel>Cancel</Prompt.Cancel>
          <Button
            size="small"
            onClick={() => window.open(PROOF, "mze-passkey", "popup,width=460,height=640")}
          >
            Use passkey
          </Button>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  );
}
