import { clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { ParcelsResponse } from "../../../parcels/types";

const TABS = [
  {
    to: "/parcels",
    name: "To send",
    count: (board: ParcelsResponse) => board.to_pack.length + board.packed.length,
  },
  {
    to: "/parcels/on-the-way",
    name: "On the way",
    count: (board: ParcelsResponse) => board.on_the_way.length,
  },
];

/** Where the Parcels are: in the shop, or with a Carrier. */
export const ParcelTabs = ({ board }: { board: ParcelsResponse | undefined }): ReactNode => (
  <nav aria-label="Parcels" className="flex gap-x-1">
    {TABS.map(({ to, name, count }) => (
      <NavLink
        key={to}
        to={to}
        end
        className={({ isActive }) =>
          clx(
            "txt-compact-small-plus focus-visible:shadow-borders-focus rounded-full px-2.5 py-1 outline-none transition-colors",
            isActive
              ? "bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest"
              : "text-ui-fg-subtle hover:text-ui-fg-base",
          )
        }
      >
        {name}
        {board && <span className="text-ui-fg-muted ml-1.5 tabular-nums">{count(board)}</span>}
      </NavLink>
    ))}
  </nav>
);
