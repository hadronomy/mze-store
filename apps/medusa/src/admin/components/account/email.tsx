import { Button, Drawer } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import type { KnownAccount, Move } from "../../../api/admin/customers/[id]/account/types";
import type { useHelp } from "../../lib/account";
import { formatDateInside, formatMoment } from "../../lib/format";
import { Only } from "../only";
import { Line } from "./line";
import { MoveForm } from "./move-form";

interface EmailProps {
  readonly account: KnownAccount;
  readonly help: ReturnType<typeof useHelp>;
}

const wordsOf = ({ state, due_at: due }: Move, emailOfNow: string) => {
  switch (state) {
    case "asked":
      return "Did not confirm yet.";
    case "confirmed":
      return Date.parse(due) > Date.now()
        ? `Confirmed. It takes over on ${formatMoment(due)}.`
        : "Confirmed. It takes over within the hour.";
    case "stopped":
      return `Stopped from ${emailOfNow}. Somebody reads that mailbox, so ask for more proof.`;
  }
};

/** The mailbox that opens the Account, and the one that comes after it. */
export function Email({ account: { email, since, move }, help }: EmailProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const isMoving = move !== null && move.state !== "stopped";

  return (
    <div className="flex flex-col gap-4 px-6 py-4">
      <Line
        name={email}
        detail={`Account since ${formatDateInside(since)}`}
        action={
          !isMoving && (
            <Drawer open={isOpen} onOpenChange={setIsOpen}>
              <Only can="customers.email">
                <Drawer.Trigger asChild>
                  <Button size="small" variant="secondary">
                    Correct
                  </Button>
                </Drawer.Trigger>
              </Only>
              <Drawer.Content>
                <Drawer.Header>
                  <Drawer.Title>Correct the email</Drawer.Title>
                  <Drawer.Description>{email}</Drawer.Description>
                </Drawer.Header>
                <MoveForm help={help} onClose={() => setIsOpen(false)} />
              </Drawer.Content>
            </Drawer>
          )
        }
      />
      {move && (
        <Line
          name={move.email}
          detail={wordsOf(move, email)}
          action={
            <Only can="customers.devices">
              <Button
                size="small"
                variant="secondary"
                disabled={help.isPending}
                onClick={() =>
                  help.mutate({
                    path: "move",
                    done: isMoving ? `The Account stays with ${email}.` : "The note is gone.",
                  })
                }
              >
                {isMoving ? "Stop" : "Dismiss"}
              </Button>
            </Only>
          }
        />
      )}
    </div>
  );
}
