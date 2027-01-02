import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Container, Drawer, Heading, Input, Table, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { ReactNode } from "react";
import type { SupplierBrandDetails } from "../../../api/admin/catalog/types";
import { MakerForm } from "../../components/information/maker-form";
import { plural } from "../../lib/format";
import { supplierBrands } from "../../lib/information";

const LABEL = "Supplier Brands";

export const config = defineRouteConfig({ label: LABEL, nested: "/products" });
export const handle = { breadcrumb: () => LABEL };

/** Who makes what the shop sells. Odoo has the list, and this page has who answers for each one. */
function SupplierBrandsPage(): ReactNode {
  const { data: brands, error } = useQuery(supplierBrands);
  const [search, setSearch] = useState("");
  const text = useDeferredValue(search.trim().toLowerCase());
  const [openId, setOpenId] = useState<string>();
  const open = brands?.find(({ id }) => id === openId);
  const shown = brands?.filter(({ name, maker }) =>
    [name, maker].some((value) => value?.toLowerCase().includes(text)),
  );

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
        <div>
          <Heading>{LABEL}</Heading>
          <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
            {error?.message ?? (brands ? summaryOf(brands) : "Loading…")}
          </Text>
        </div>
        <Input
          type="search"
          size="small"
          aria-label="Search Supplier Brands"
          placeholder="Search"
          className="w-full sm:w-56"
          value={search}
          onChange={({ target }) => setSearch(target.value)}
        />
      </div>
      {shown && shown.length > 0 && (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell>Name</Table.HeaderCell>
              <Table.HeaderCell className="text-right">Products</Table.HeaderCell>
              <Table.HeaderCell className="max-md:hidden">Maker</Table.HeaderCell>
              <Table.HeaderCell className="max-md:hidden">Contact</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {shown.map((brand) => (
              <Table.Row
                key={brand.id}
                className="cursor-pointer"
                onClick={() => setOpenId(brand.id)}
              >
                <Table.Cell>
                  <button
                    type="button"
                    className="txt-compact-small-plus text-ui-fg-base focus-visible:shadow-borders-focus rounded outline-none"
                  >
                    {brand.name}
                  </button>
                </Table.Cell>
                <Table.Cell className="text-right tabular-nums">{brand.product_count}</Table.Cell>
                <Table.Cell className="max-md:hidden">
                  {hasMaker(brand) ? (
                    <span className="line-clamp-1">
                      {[brand.maker, firstLineOf(brand.maker_address)].filter(Boolean).join(", ")}
                    </span>
                  ) : (
                    <span
                      className={
                        brand.product_count > 0 ? "text-ui-tag-orange-text" : "text-ui-fg-muted"
                      }
                    >
                      {missingIn(brand)}
                    </span>
                  )}
                </Table.Cell>
                <Table.Cell className="max-md:hidden">
                  {brand.maker_contact ?? <span className="text-ui-fg-muted">Empty</span>}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
      {shown?.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle px-6 py-8 text-center">
          {brands?.length === 0
            ? "Odoo has no Supplier Brands yet. Add them there, and import."
            : "No Supplier Brand has this name."}
        </Text>
      )}
      <Drawer open={open !== undefined} onOpenChange={() => setOpenId(undefined)}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>{open?.name}</Drawer.Title>
            <Drawer.Description>The name comes from Odoo.</Drawer.Description>
          </Drawer.Header>
          {open && <MakerForm key={open.id} brand={open} onClose={() => setOpenId(undefined)} />}
        </Drawer.Content>
      </Drawer>
    </Container>
  );
}

const hasMaker = ({
  maker,
  maker_address: address,
  maker_contact: contact,
}: SupplierBrandDetails) => Boolean(maker && address && contact);

const missingIn = ({ maker, maker_address: address }: SupplierBrandDetails): string => {
  if (!maker) {
    return "No maker yet";
  }
  return address ? `${maker}, no contact yet` : `${maker}, no address yet`;
};

const firstLineOf = (address: string | null) => address?.split("\n")[0];

const summaryOf = (brands: ReadonlyArray<SupplierBrandDetails>): string => {
  const incomplete = brands.filter((brand) => brand.product_count > 0 && !hasMaker(brand)).length;

  return incomplete === 0
    ? "The list comes from Odoo."
    : `The list comes from Odoo. ${plural(incomplete, "Supplier Brand")} with Products ${
        incomplete === 1 ? "needs" : "need"
      } a maker.`;
};

export default SupplierBrandsPage;
