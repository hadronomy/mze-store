import {
  Buildings,
  CogSixTooth,
  CurrencyDollar,
  ReceiptPercent,
  ShoppingCart,
  Tag,
  Users,
} from "@medusajs/icons";
import { Text, clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { AbilityId } from "../../../access/shop";
import { canOpen, MENU } from "../../lib/menu";
import { Fold } from "../catalog/fold";

/** The icons of the menu of Medusa. */
const ICONS = new Map<string, ReactNode>([
  ["/orders", <ShoppingCart key="orders" />],
  ["/products", <Tag key="products" />],
  ["/inventory", <Buildings key="inventory" />],
  ["/customers", <Users key="customers" />],
  ["/promotions", <ReceiptPercent key="promotions" />],
  ["/price-lists", <CurrencyDollar key="price-lists" />],
]);

const Item = ({ icon, label }: { icon?: ReactNode; label: string }): ReactNode => (
  <span
    className={clx(
      "text-ui-fg-subtle flex h-7 items-center gap-x-2",
      icon === undefined && "pl-[34px]",
    )}
  >
    {icon !== undefined && (
      <span className="flex size-6 shrink-0 items-center justify-center">{icon}</span>
    )}
    <Text
      as="span"
      size="small"
      leading="compact"
      weight={icon === undefined ? "regular" : "plus"}
      className="truncate"
    >
      {label}
    </Text>
  </span>
);

const isSetting = (to: string) => to.startsWith("/settings");

/** The menu as somebody with these Abilities sees it. It follows each change on the page. */
export function MenuCopy({
  name,
  held,
  isOwner,
}: {
  name: string;
  held: ReadonlyArray<AbilityId>;
  isOwner: boolean;
}): ReactNode {
  const pages = MENU.map((page) => ({ ...page, isOpen: canOpen(page, held, isOwner) }));
  const itemOf = ({ to, label, isOpen }: (typeof pages)[number]) => (
    <Fold key={to} isOpen={isOpen}>
      <Item icon={ICONS.get(to)} label={label} />
    </Fold>
  );

  return (
    <div
      role="group"
      aria-label={`The menu that ${name} sees`}
      className="bg-ui-bg-subtle min-w-0 px-5 py-3"
    >
      {pages.filter(({ to }) => !isSetting(to)).map(itemOf)}
      <Item icon={<CogSixTooth />} label="Settings" />
      {pages.filter(({ to }) => isSetting(to)).map(itemOf)}
    </div>
  );
}
