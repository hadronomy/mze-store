import { Envelope, Google, Key } from "@medusajs/icons";
import { Button, usePrompt } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { WayIn } from "../../../api/admin/customers/[id]/account/types";
import type { useHelp } from "../../lib/account";
import { formatDateInside } from "../../lib/format";
import { Only } from "../only";
import { Group } from "./group";
import { Line } from "./line";

interface WaysProps {
  readonly ways: ReadonlyArray<WayIn>;
  readonly help: ReturnType<typeof useHelp>;
}

/** `packages/auth/src/providers.ts` has the list. A new provider shows its ID here until it has a mark. */
const PROVIDERS = new Map([["google", { title: "Google", mark: <Google /> }]]);

const since = (moment: string | null) => (moment ? `since ${formatDateInside(moment)}` : "");

const faceOf = ({ kind, name, since: start }: WayIn) => {
  if (kind === "passkey") {
    return {
      title: name ?? "Passkey",
      mark: <Key />,
      detail: ["Passkey", since(start)].filter(Boolean).join(", "),
    };
  }
  const provider = PROVIDERS.get(name ?? "");

  return {
    title: provider?.title ?? name ?? "Provider",
    mark: provider?.mark ?? <Key />,
    detail: since(start).replace(/^s/u, "S"),
  };
};

/** How the person enters. The Sign-in Code is always there, so nobody can lock them out from here. */
export function Ways({ ways, help }: WaysProps): ReactNode {
  const prompt = usePrompt();
  const remove = async (way: WayIn) => {
    const { title } = faceOf(way);
    const isSure = await prompt({
      title: `Remove ${title}?`,
      description:
        "The person can still enter with a code by email, and add it again. Open devices stay open.",
      confirmText: "Remove",
    });
    if (isSure) {
      help.mutate({
        path: `ways/${way.id}`,
        done: `${title} does not open this Account any more.`,
      });
    }
  };

  return (
    <Group title="Ways in">
      <Line icon={<Envelope />} name="Code by email" detail="Always works" />
      {ways.map((way) => {
        const { title, mark, detail } = faceOf(way);

        return (
          <Line
            key={way.id}
            icon={mark}
            name={title}
            detail={detail}
            action={
              <Only can="customers.devices">
                <Button
                  size="small"
                  variant="transparent"
                  className="text-ui-fg-subtle -mr-2"
                  aria-label={`Remove ${title}`}
                  disabled={help.isPending}
                  onClick={() => void remove(way)}
                >
                  Remove
                </Button>
              </Only>
            }
          />
        );
      })}
    </Group>
  );
}
