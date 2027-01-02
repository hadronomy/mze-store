import { Button, Checkbox, Drawer, Label, Text, usePrompt } from "@medusajs/ui";
import { useId } from "react";
import type { ReactNode } from "react";
import type { KnownAccount } from "../../../carriers/types";
import { useAccountDraft, useStop } from "../../lib/carriers";
import type { AccountDraft, Declared } from "../../lib/carriers";
import { formatMomentInside, formatSinceInside } from "../../lib/format";
import { PRESS } from "../catalog/motion";
import { Only } from "../only";
import { CarrierLogo } from "../parcels/carrier-logo";
import { AccountField } from "./account-field";
import { Status } from "./status";

interface AccountDrawerProps {
  readonly carrier: Declared;
  readonly account: KnownAccount | undefined;
  readonly onClose: () => void;
}

/** Everything about one Carrier, in the order in which an Operator needs it. */
export function AccountDrawer({
  isOpen,
  ...props
}: AccountDrawerProps & { readonly isOpen: boolean }): ReactNode {
  return (
    <Drawer open={isOpen} onOpenChange={(open) => !open && props.onClose()}>
      {isOpen && <Panel {...props} />}
    </Drawer>
  );
}

function Panel({ carrier, account, onClose }: AccountDrawerProps): ReactNode {
  const draft = useAccountDraft(carrier, account);
  const stop = useStop(carrier.id);
  const ask = usePrompt();
  const { id, title, from } = carrier;

  const askToStop = async () => {
    const isSure = await ask({
      title: `Stop using the account with ${title}?`,
      description:
        "Medusa forgets the account. To use it again, somebody types all of it again. The Parcels that left stay as they are.",
      confirmText: "Stop using it",
      cancelText: "Cancel",
    });
    if (isSure) {
      stop.mutate(undefined, { onSuccess: onClose });
    }
  };

  return (
    <Drawer.Content
      // One press beside the panel must not throw away what somebody typed from a letter.
      onInteractOutside={(event) => draft.hasChanged && event.preventDefault()}
    >
      <Only can="checkout.carriers">
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            draft.save();
            const form = event.currentTarget;
            // The fields learn what is wrong with them in the next frame.
            requestAnimationFrame(() => {
              form.querySelector<HTMLElement>("input[aria-invalid=true]")?.focus();
            });
          }}
        >
          <Drawer.Header>
            <Drawer.Title aria-label={title} className="flex h-7 items-center">
              <CarrierLogo carrier={id} />
            </Drawer.Title>
            <Drawer.Description className="sr-only">
              The account of the shop with {title}, and the services in its contract.
            </Drawer.Description>
          </Drawer.Header>
          <Drawer.Body className="divide-y overflow-y-auto p-0">
            <section className="px-6 py-5">
              <Text weight="plus">Account</Text>
              <Text size="small" className="text-ui-fg-subtle text-pretty">
                {from}
              </Text>
              <div className="mt-4 grid items-start gap-x-3 gap-y-4 sm:grid-cols-2 sm:only:*:col-span-2">
                {draft.fields.map((field) => (
                  <AccountField key={field.name} field={field} typedAt={account?.typed_at} />
                ))}
              </div>
            </section>
            <Services draft={draft} />
          </Drawer.Body>
          <Drawer.Footer className="flex-wrap justify-between gap-y-3">
            {/* Beside the button, because a long list of services can hide the fields. */}
            <div className="w-full empty:hidden" aria-live="polite">
              <Said title={title} draft={draft} account={account} />
            </div>
            {account ? (
              <Button
                type="button"
                size="small"
                variant="secondary"
                className={PRESS}
                isLoading={stop.isPending}
                onClick={() => {
                  void askToStop();
                }}
              >
                Stop using it
              </Button>
            ) : (
              <Button type="button" size="small" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
            )}
            <Button
              type="submit"
              size="small"
              className={PRESS}
              disabled={stop.isPending}
              isLoading={draft.isAsking}
            >
              Save and test
            </Button>
          </Drawer.Footer>
        </form>
      </Only>
    </Drawer.Content>
  );
}

/** What the company says about the account: now, or the last time that somebody asked. */
function Said({
  title,
  draft: { answer, isAsking, hasChanged, hasMistake, needsService },
  account,
}: {
  readonly title: string;
  readonly draft: AccountDraft;
  readonly account: KnownAccount | undefined;
}): ReactNode {
  if (isAsking) {
    return <Status tone="quiet">{title} looks at the account…</Status>;
  }
  if (needsService && !hasMistake) {
    return <Status tone="bad">Turn on at least one service.</Status>;
  }
  if (answer?._tag === "Refused") {
    return (
      <Status tone="bad">
        {title} says no. {answer.said}
      </Status>
    );
  }
  if (answer?._tag === "NoAnswer") {
    return (
      <Status tone="bad">
        {title} does not answer, so nothing is saved. {answer.why} Try again in some minutes.
      </Status>
    );
  }
  if (!account || hasChanged) {
    return null;
  }

  return account.refused ? (
    <Status tone="bad">
      {title} does not accept it {formatSinceInside(account.refused.since)}. {account.refused.said}
    </Status>
  ) : (
    <Status tone="good">
      The account works. Tested {formatMomentInside(account.accepted_at)}.
    </Status>
  );
}

function Services({ draft }: { readonly draft: AccountDraft }): ReactNode {
  const id = useId();

  return (
    <section className="px-6 py-5" aria-labelledby={id}>
      <Text weight="plus" id={id}>
        Services
      </Text>
      <Text size="small" className="text-ui-fg-subtle text-pretty">
        Turn on the ones in your contract. The others do not appear anywhere.
      </Text>
      <ul className="-mx-2 mt-3">
        {draft.services.map(({ code, title, isOn, turn }) => (
          <li key={code}>
            <Label
              size="small"
              weight="regular"
              className="hover:bg-ui-bg-component-hover flex h-9 cursor-pointer items-center gap-x-3 rounded-md px-2"
            >
              <Checkbox checked={isOn} onCheckedChange={(is) => turn(is === true)} />
              <span className="min-w-0 flex-1 truncate">{title}</span>
              <span className="text-ui-fg-muted tabular-nums" translate="no">
                {code}
              </span>
            </Label>
          </li>
        ))}
      </ul>
    </section>
  );
}
