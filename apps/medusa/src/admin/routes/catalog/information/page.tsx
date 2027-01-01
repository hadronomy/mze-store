import { Button, Container, Heading, Input, Text, toast } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { PRESS } from "../../../components/catalog/motion";
import { CatalogTabs } from "../../../components/catalog/tabs";
import { Segments } from "../../../components/segments";
import { Sheet } from "../../../components/sheet/sheet";
import { rolesInShort } from "../../../lib/attribute-roles";
import { useCatalogImports } from "../../../lib/catalog";
import { plural } from "../../../lib/format";
import { supplierBrands } from "../../../lib/information";
import { hintsOf, isComplete, sheet, useSheetEdit } from "../../../lib/sheet";
import { bare } from "../../../lib/text";

export const handle = { breadcrumb: () => "Information" };

const VIEWS = [
  { value: "open", label: "To complete" },
  { value: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["value"];

/** Fills the facts of many Products at once. */
function InformationPage(): ReactNode {
  const imports = useCatalogImports();
  const { data, error } = useQuery(sheet(imports.version));
  const { data: brands = [] } = useQuery(supplierBrands);
  const { edit, undo, isSaving } = useSheetEdit();
  const [view, setView] = useState<View>("open");
  const [search, setSearch] = useState("");
  const text = useDeferredValue(bare(search));
  /** The Products that this page changed. They stay until the Operator asks for another list. */
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());

  const products = useMemo(
    () =>
      (data?.products ?? []).filter(
        (product) =>
          touched.has(product.id) ||
          ((view === "all" || !isComplete(product)) &&
            [product.title, product.odoo?.title, product.supplier_brand?.name].some(
              (name) => name && bare(name).includes(text),
            )),
      ),
    [data, text, touched, view],
  );
  const roles = useMemo(
    () => new Map(data?.odoo_products.map((one) => [one.odoo_key, rolesInShort(one)])),
    [data?.odoo_products],
  );
  const patches = products.flatMap((product) => {
    const hints = hintsOf(product);
    return Object.keys(hints).length > 0 ? [{ id: product.id, ...hints }] : [];
  });
  const hintCount = patches.reduce(
    (sum, { id: _id, ...hints }) => sum + Object.keys(hints).length,
    0,
  );
  const openCount = data?.products.filter((product) => !isComplete(product)).length;

  const touch = useCallback(
    (ids: ReadonlyArray<string>) => setTouched((before) => new Set([...before, ...ids])),
    [],
  );
  const acceptAll = () => {
    touch(patches.map(({ id }) => id));
    const takeBack = edit(products, patches);
    toast.success(`Accepted ${plural(hintCount, "suggestion")}`, {
      action: { label: "Undo", altText: "Undo the suggestions", onClick: takeBack },
    });
  };

  return (
    <div className="flex flex-col gap-y-3">
      <CatalogTabs />
      <Container className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
          <div>
            <Heading>Information</Heading>
            <Text
              size="small"
              aria-live="polite"
              className={error ? "text-ui-fg-error" : "text-ui-fg-subtle tabular-nums"}
            >
              {error?.message ??
                (openCount === undefined
                  ? "Loading…"
                  : `${openCount === 0 ? "Every Product is complete" : `${plural(openCount, "Product")} to complete`}${isSaving ? ". Saving…" : "."}`)}
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            <div className="max-sm:w-full sm:w-48">
              <Input
                type="search"
                size="small"
                aria-label="Search Products"
                placeholder="Search"
                value={search}
                onChange={({ target }) => {
                  setSearch(target.value);
                  setTouched(new Set());
                }}
              />
            </div>
            <Segments
              label="Which Products"
              value={view}
              segments={VIEWS}
              onChange={(next) => {
                setView(next);
                setTouched(new Set());
              }}
            />
            {hintCount > 0 && (
              <Button size="small" className={PRESS} onClick={acceptAll}>
                Accept {plural(hintCount, "suggestion")}
              </Button>
            )}
          </div>
        </div>
        {products.length > 0 && (
          <Sheet
            products={products}
            brands={brands}
            roles={roles}
            edit={edit}
            undo={undo}
            onTouch={touch}
            isBusy={imports.isBusy}
            onAcceptRoles={(keys) =>
              imports.decide(
                keys.flatMap((key) => {
                  const suggestion = roles.get(key)?.suggestion;
                  return suggestion ? [{ odoo_key: key, roles: suggestion.roles }] : [];
                }),
              )
            }
          />
        )}
        {data && products.length === 0 && (
          <Text size="small" className="text-ui-fg-subtle border-t px-6 py-8 text-center">
            {search ? "No Product has this name." : "Every Product has its information."}
          </Text>
        )}
      </Container>
    </div>
  );
}

export default InformationPage;
