import { Button, Drawer, Label } from "@medusajs/ui";
import { format, Kind } from "@mze-store/catalog/content";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import type { ProductInformation } from "../../../api/admin/catalog/types";
import { KIND_NAMES, supplierBrands, useEditInformation } from "../../lib/information";
import { Field } from "../checkout/field";
import { Segments } from "../segments";
import { ContentField, contentOf } from "./content-field";
import { Pick } from "./pick";

interface InformationFormProps {
  readonly productId: string;
  readonly information: ProductInformation;
  readonly onClose: () => void;
}

/** Everything that Medusa's own form does not ask. */
export function InformationForm({
  productId,
  information,
  onClose,
}: InformationFormProps): ReactNode {
  const brandField = useId();
  const { data: brands = [] } = useQuery(supplierBrands);
  const { mutate: save, isPending } = useEditInformation(onClose);
  const [brand, setBrand] = useState(information.supplier_brand?.id ?? null);
  const [kind, setKind] = useState(information.kind);
  const [latinName, setLatinName] = useState(information.latin_name ?? "");
  const [contentText, setContentText] = useState(
    information.content ? format(information.content) : "",
  );
  const { content, isReadable } = contentOf(contentText);

  return (
    <form
      className="flex flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        save([{ id: productId, supplier_brand_id: brand, kind, latin_name: latinName, content }]);
      }}
    >
      <Drawer.Body className="flex flex-col gap-y-5 overflow-y-auto">
        <div>
          <Label size="small" weight="plus" htmlFor={brandField}>
            Supplier Brand
          </Label>
          <div className="mt-1.5">
            <Pick
              id={brandField}
              options={brands}
              value={brand}
              placeholder="Choose a Supplier Brand"
              nothing="No Supplier Brand has this name. Add it in Odoo, and import."
              onChange={setBrand}
            />
          </div>
        </div>
        <div>
          <Label size="small" weight="plus" className="mb-1.5 block">
            Kind
          </Label>
          <Segments
            label="Kind"
            value={kind ?? ""}
            segments={Kind.literals.map((value) => ({ value, label: KIND_NAMES[value] }))}
            onChange={(value) => setKind(value === "" ? null : value)}
          />
        </div>
        <Field label="Latin name (optional)" value={latinName} onChange={setLatinName} />
        <ContentField value={contentText} onChange={setContentText} />
      </Drawer.Body>
      <Drawer.Footer>
        <Drawer.Close asChild>
          <Button size="small" variant="secondary" disabled={isPending}>
            Cancel
          </Button>
        </Drawer.Close>
        <Button size="small" type="submit" isLoading={isPending} disabled={!isReadable}>
          Save
        </Button>
      </Drawer.Footer>
    </form>
  );
}
