import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import type { KnownAccount } from "../../../../carriers/types";
import { Known } from "../../../../parcels/known";
import { AccountDrawer } from "../../../components/carriers/account-drawer";
import { Status } from "../../../components/carriers/status";
import { WhoBringsIt } from "../../../components/carriers/who-brings-it";
import { PRESS } from "../../../components/catalog/motion";
import { CarrierLogo } from "../../../components/parcels/carrier-logo";
import { Section } from "../../../components/section";
import { carrierAccounts } from "../../../lib/carriers";
import type { Declared } from "../../../lib/carriers";
import { formatMomentInside, formatSinceInside } from "../../../lib/format";

const LABEL = "Carriers";
export const config = defineRouteConfig({ label: "Carriers" });
export const handle = { breadcrumb: () => LABEL };

/** The companies that bring the Parcels, and the account of the shop with each one. */
function CarriersPage(): ReactNode {
  const { data, error } = useQuery(carrierAccounts);

  if (!data) {
    return (
      <Container className="px-6 py-4">
        <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
          {error?.message ?? "Loading…"}
        </Text>
      </Container>
    );
  }

  return (
    <div className="flex flex-col gap-y-3">
      <WhoBringsIt accounts={data.accounts} />
      <Section
        title={LABEL}
        note="Medusa asks each one before it saves an account, and again each morning."
      >
        {Known.list.map((carrier) => (
          <CarrierRow
            key={carrier.id}
            carrier={carrier}
            account={data.accounts.find(({ id }) => id === carrier.id)}
            isUsed={(data.used[carrier.id] ?? 0) > 0}
          />
        ))}
      </Section>
    </div>
  );
}

interface CarrierRowProps {
  readonly carrier: Declared;
  readonly account: KnownAccount | undefined;
  readonly isUsed: boolean;
}

function CarrierRow({ carrier, account, isUsed }: CarrierRowProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 px-6 py-3 md:min-h-14 md:grid-cols-[10.5rem_minmax(0,1fr)_auto]">
      <CarrierLogo carrier={carrier.id} />
      <div className="max-md:col-start-1 max-md:row-start-2">
        <State account={account} isUsed={isUsed} />
      </div>
      <Button
        size="small"
        variant="secondary"
        className={`${PRESS} max-md:row-span-2`}
        onClick={() => setIsOpen(true)}
        aria-label={`${actionOf(account)} ${carrier.title}`}
      >
        {actionOf(account)}
      </Button>
      <AccountDrawer
        carrier={carrier}
        account={account}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      />
    </div>
  );
}

const actionOf = (account: KnownAccount | undefined): string => {
  if (!account) {
    return "Connect";
  }

  return account.refused ? "Fix" : "Open";
};

const State = ({ account, isUsed }: Omit<CarrierRowProps, "carrier">): ReactNode => {
  if (account?.refused) {
    return (
      <Status tone="bad">
        Does not accept the account {formatSinceInside(account.refused.since)}
      </Status>
    );
  }
  if (account) {
    return (
      <Status tone="good">
        The account works. Tested {formatMomentInside(account.accepted_at)}
      </Status>
    );
  }
  if (isUsed) {
    return <Status tone="quiet">By hand: you type the number, Medusa writes the link</Status>;
  }

  return (
    <Text size="small" className="text-ui-fg-muted">
      Not in use
    </Text>
  );
};

export default CarriersPage;
