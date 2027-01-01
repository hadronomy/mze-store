import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Container, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ProvinceCode } from "@mze-store/territory/spain";
import { useState } from "react";
import type { ReactNode } from "react";
import { Delivery } from "../../../components/checkout/delivery";
import { NewOrders } from "../../../components/checkout/new-orders";
import { Pickup } from "../../../components/checkout/pickup";
import { Only } from "../../../components/only";
import { LeaveGuard, SaveBar } from "../../../components/save-bar";
import { Emails, Payment } from "../../../components/checkout/services";
import { ShopperView } from "../../../components/checkout/shopper-view";
import { ToFinish } from "../../../components/checkout/to-finish";
import { ZoneEditor } from "../../../components/checkout/zone-editor";
import { checkoutStatus, useCheckoutEditor } from "../../../lib/checkout";

const LABEL = "Shipping & checkout";
export const config = defineRouteConfig({ label: "Shipping & checkout" });
export const handle = { breadcrumb: () => LABEL };

/** Everything an Operator decides about the checkout, beside what a Shopper gets from it. */
function CheckoutPage(): ReactNode {
  const { editor, error } = useCheckoutEditor();
  const { data: status } = useQuery(checkoutStatus);
  const [editing, setEditing] = useState<number>();
  const [closed, setClosed] = useState<number>();
  const [province, setProvince] = useState<ProvinceCode>("es-tf");

  if (!editor) {
    return (
      <Container className="px-6 py-4">
        <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
          {error?.message ?? "Loading…"}
        </Text>
      </Container>
    );
  }
  const zone = editing === undefined ? undefined : editor.settings.zones[editing];
  const edit = (index: number) => {
    const inside = editor.settings.zones[index]?.provinces ?? [];
    setEditing(index);
    // The Shopper beside the zone is one who gets its prices.
    if (inside[0] && !inside.includes(province)) {
      setProvince(inside[0]);
    }
  };

  return (
    <div className="flex flex-col gap-y-3">
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_25rem]">
        <div className="flex min-w-0 flex-col gap-y-3">
          {zone && editing !== undefined ? (
            <ZoneEditor
              key={editing}
              zone={zone}
              index={editing}
              editor={editor}
              onPick={setProvince}
              onClose={() => {
                setEditing(undefined);
                setClosed(editing);
              }}
            />
          ) : (
            <>
              <ToFinish editor={editor} status={status} />
              <Only can="checkout.change">
                <Delivery editor={editor} onEdit={edit} closed={closed} />
                <Pickup editor={editor} />
              </Only>
              <Only can="checkout.pause">
                <NewOrders editor={editor} />
              </Only>
              {status && (
                <>
                  <Payment payment={status.payment} />
                  <Emails emails={status.emails} />
                </>
              )}
            </>
          )}
        </div>
        <div className="lg:sticky lg:top-3">
          <ShopperView
            editor={editor}
            hasMap={!zone}
            province={province}
            onProvince={setProvince}
          />
        </div>
      </div>
      {editor.changes.length > 0 && (
        <SaveBar
          editor={{
            ...editor,
            save: () => {
              // The saved zones come back in another order, so a place in the list means nothing then.
              setEditing(undefined);
              editor.save();
            },
          }}
        />
      )}
      <LeaveGuard hasChanges={editor.changes.length > 0} />
    </div>
  );
}

export default CheckoutPage;
