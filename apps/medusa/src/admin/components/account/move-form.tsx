import { Button, Drawer, Label, RadioGroup, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import type { MoveAccount } from "../../../api/admin/customers/[id]/account/schema";
import type { useHelp } from "../../lib/account";
import { Field } from "../checkout/field";

interface MoveFormProps {
  readonly help: ReturnType<typeof useHelp>;
  readonly onClose: () => void;
}

const REASONS = [
  {
    value: "face",
    label: "In the shop",
    description: "You saw an ID, or you know the person.",
  },
  {
    value: "order",
    label: "By phone or email",
    description: "They gave the number and the total of an Order.",
  },
] as const satisfies ReadonlyArray<{
  value: MoveAccount["known_by"];
  label: string;
  description: string;
}>;

/** Asks to move an Account to a new email, and says what happens then. */
export function MoveForm({ help, onClose }: MoveFormProps): ReactNode {
  const [email, setEmail] = useState("");
  const [knownBy, setKnownBy] = useState<MoveAccount["known_by"]>();
  const reason = useId();

  return (
    <form
      className="flex flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        if (knownBy) {
          help.mutate(
            {
              path: "move",
              move: { email, known_by: knownBy },
              done: `Both mailboxes have an email now. ${email} must confirm.`,
            },
            { onSuccess: onClose },
          );
        }
      }}
    >
      <Drawer.Body className="flex flex-col gap-6 overflow-y-auto">
        <Text size="small" className="text-ui-fg-subtle text-pretty">
          Only for a person who lost the current mailbox. Everybody else can change the email alone.
        </Text>
        <Field label="New email" value={email} onChange={setEmail} />
        <div className="flex flex-col gap-2">
          <Label size="small" weight="plus" id={reason}>
            How do you know who asks?
          </Label>
          <RadioGroup
            aria-labelledby={reason}
            className="flex flex-col gap-2"
            onValueChange={(value) => setKnownBy(REASONS.find((one) => one.value === value)?.value)}
          >
            {REASONS.map((one) => (
              <RadioGroup.ChoiceBox key={one.value} {...one} />
            ))}
          </RadioGroup>
        </div>
        <div>
          <Text size="small" leading="compact" weight="plus">
            Then
          </Text>
          <ol className="text-ui-fg-subtle txt-small mt-2 flex list-decimal flex-col gap-1 pl-4">
            <li>The new email gets a link and confirms.</li>
            <li>The current email hears about it, and can stop it.</li>
            <li>After 3 days the Account has the new email, and every device closes.</li>
          </ol>
        </div>
      </Drawer.Body>
      <Drawer.Footer>
        <Drawer.Close asChild>
          <Button size="small" variant="secondary" disabled={help.isPending}>
            Cancel
          </Button>
        </Drawer.Close>
        <Button
          size="small"
          type="submit"
          isLoading={help.isPending}
          disabled={!email.includes("@") || !knownBy}
        >
          Ask the new email
        </Button>
      </Drawer.Footer>
    </form>
  );
}
