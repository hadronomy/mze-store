import { Button, Drawer, Label, Switch, Text, Textarea } from "@medusajs/ui";
import { format, Kind } from "@mze-store/catalog/content";
import { automatic } from "@mze-store/catalog/snippet";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { KIND_NAMES, supplierBrands, useEditInformation } from "../../lib/information";
import { Field } from "../checkout/field";
import { Segments } from "../segments";
import { ContentField, contentOf } from "./content-field";
import type { InformationCardProps } from "./information-card";
import { Pick } from "./pick";

interface InformationFormProps extends InformationCardProps {
  readonly onClose: () => void;
}

/** Everything that Medusa's own form does not ask. */
export function InformationForm({
  product,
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
  const [snippetTitle, setSnippetTitle] = useState(information.snippet.title ?? "");
  const [snippetText, setSnippetText] = useState(information.snippet.text ?? "");
  const [isFirst, setIsFirst] = useState(information.is_first);
  const snippetField = useId();
  const firstField = useId();
  const snippet = automatic({
    title: product.title,
    supplierBrand: brands.find(({ id }) => id === brand)?.name,
    text: product.description ?? undefined,
  });
  const { content, isReadable } = contentOf(contentText);

  return (
    <form
      className="flex flex-1 flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        save([
          {
            id: product.id,
            supplier_brand_id: brand,
            kind,
            latin_name: latinName,
            content,
            snippet_title: snippetTitle,
            snippet_text: snippetText,
            is_first: isFirst,
          },
        ]);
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
        <div className="flex items-start justify-between gap-x-4 border-t pt-5">
          <div>
            <Label size="small" weight="plus" htmlFor={firstField}>
              Shown first
            </Label>
            <Text size="small" className="text-ui-fg-subtle text-pretty">
              Before the other Products, until a Shopper sorts the list.
            </Text>
          </div>
          <Switch id={firstField} checked={isFirst} onCheckedChange={setIsFirst} />
        </div>
        <fieldset className="flex flex-col gap-y-4 border-t pt-5">
          <div>
            <Text size="small" leading="compact" weight="plus" asChild>
              <legend>In Google</legend>
            </Text>
            <Text size="small" className="text-ui-fg-subtle mt-1 text-pretty">
              Automatic while a field is empty. The grey words are what Google gets.
            </Text>
          </div>
          <Field
            label="Title"
            value={snippetTitle}
            placeholder={snippet.title}
            onChange={setSnippetTitle}
          />
          <div>
            <Label size="small" weight="plus" htmlFor={snippetField}>
              Text
            </Label>
            <Textarea
              id={snippetField}
              rows={4}
              className="mt-1.5"
              maxLength={500}
              value={snippetText}
              placeholder={snippet.text ?? "The Product has no text yet."}
              onChange={({ target }) => setSnippetText(target.value)}
            />
          </div>
        </fieldset>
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
