import { Button, Drawer, Label, Text, Textarea } from "@medusajs/ui";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import type { SupplierBrandDetails } from "../../../api/admin/catalog/types";
import { useSaveMaker } from "../../lib/information";
import type { Maker } from "../../lib/information";
import { Field } from "../checkout/field";

/** Who answers for the Products of a Supplier Brand. */
export function MakerForm({
  brand,
  onClose,
}: {
  brand: SupplierBrandDetails;
  onClose: () => void;
}): ReactNode {
  const { id, name: _name, product_count: _count, ...saved } = brand;
  const [maker, setMaker] = useState<Maker>(saved);
  const { mutate: save, isPending } = useSaveMaker(id, onClose);
  const field = (key: keyof Maker) => ({
    value: maker[key] ?? "",
    onChange: (value: string) => setMaker((now) => ({ ...now, [key]: value })),
  });

  return (
    <form
      className="flex flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        save(maker);
      }}
    >
      <Drawer.Body className="flex flex-col gap-y-8 overflow-y-auto">
        <Person
          title="Maker"
          note="The name on the label, as a Shopper sees it on the Product page."
          fields={{
            name: field("maker"),
            address: field("maker_address"),
            contact: field("maker_contact"),
          }}
        />
        <Person
          title="Responsible person in the EU"
          note="Only when the maker is outside the European Union. The label names this company too."
          fields={{
            name: field("responsible"),
            address: field("responsible_address"),
            contact: field("responsible_contact"),
          }}
        />
      </Drawer.Body>
      <Drawer.Footer>
        <Drawer.Close asChild>
          <Button size="small" variant="secondary" disabled={isPending}>
            Cancel
          </Button>
        </Drawer.Close>
        <Button size="small" type="submit" isLoading={isPending}>
          Save
        </Button>
      </Drawer.Footer>
    </form>
  );
}

interface TextField {
  readonly value: string;
  readonly onChange: (value: string) => void;
}

function Person({
  title,
  note,
  fields: { name, address, contact },
}: {
  title: string;
  note: string;
  fields: { readonly name: TextField; readonly address: TextField; readonly contact: TextField };
}): ReactNode {
  const addressField = useId();

  return (
    <fieldset className="flex flex-col gap-y-4">
      <div>
        <Text size="small" leading="compact" weight="plus" asChild>
          <legend>{title}</legend>
        </Text>
        <Text size="small" className="text-ui-fg-subtle mt-1 text-pretty">
          {note}
        </Text>
      </div>
      <Field label="Name" {...name} />
      <div>
        <Label size="small" weight="plus" htmlFor={addressField}>
          Postal address
        </Label>
        <Textarea
          id={addressField}
          rows={3}
          className="mt-1.5"
          value={address.value}
          onChange={({ target }) => address.onChange(target.value)}
        />
      </div>
      <Field label="Email or website" {...contact} />
    </fieldset>
  );
}
