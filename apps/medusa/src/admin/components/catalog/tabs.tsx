import { clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

const TABS = [
  { to: "/catalog", name: "Changes" },
  { to: "/catalog/information", name: "Information" },
];

/** The two sides of the catalog: what Odoo changes, and what an Operator adds. */
export const CatalogTabs = (): ReactNode => (
  <nav aria-label="Catalog" className="flex gap-x-1">
    {TABS.map(({ to, name }) => (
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
      </NavLink>
    ))}
  </nav>
);
