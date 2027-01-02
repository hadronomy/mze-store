import { Button, clx, Drawer, Text } from "@medusajs/ui";
import { format } from "@mze-store/catalog/content";
import { automatic } from "@mze-store/catalog/snippet";
import { useState } from "react";
import type { ReactNode } from "react";
import type { ProductInformation } from "../../../api/admin/catalog/types";
import { inWords, KIND_NAMES, useEditInformation } from "../../lib/information";
import type { Field } from "../../lib/information";
import { PRESS } from "../catalog/motion";
import { Thumbnail } from "../catalog/thumbnail";
import { Section } from "../section";
import { InformationForm } from "./information-drawer";
import { leaveEscapeToList } from "./pick";
import { Only } from "../only";

export interface InformationCardProps {
  readonly product: {
    readonly id: string;
    readonly title: string;
    readonly description: string | null;
    readonly images: ReadonlyArray<{ readonly id: string; readonly url: string }> | null;
  };
  readonly information: ProductInformation;
}

/** What a Shopper reads about a Product, and where each value comes from. */
export function InformationCard({ product, information }: InformationCardProps): ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const {
    odoo,
    own,
    supplier_brand: brand,
    kind,
    content,
    choice_contents: contents,
  } = information;
  const snippet = automatic({
    title: product.title,
    supplierBrand: brand?.name,
    text: product.description ?? undefined,
  });
  const snippetText = information.snippet.text ?? snippet.text;
  const isAutomatic = information.snippet.title === null && information.snippet.text === null;
  const followed = odoo ? WORDS.filter(({ field }) => !own.includes(field)) : [];

  return (
    <Section
      title="Information"
      note={followed.length > 0 && `From Odoo: ${listed.format(followed.map(({ name }) => name))}.`}
      action={
        <Drawer open={isOpen} onOpenChange={setIsOpen}>
          <Only can="products.write">
            <Drawer.Trigger asChild>
              <Button size="small" variant="secondary" className={PRESS}>
                Edit
              </Button>
            </Drawer.Trigger>
          </Only>
          <Drawer.Content onEscapeKeyDown={leaveEscapeToList}>
            <Drawer.Header>
              <Drawer.Title>Information</Drawer.Title>
              <Drawer.Description>{product.title}</Drawer.Description>
            </Drawer.Header>
            <InformationForm
              product={product}
              information={information}
              onClose={() => setIsOpen(false)}
            />
          </Drawer.Content>
        </Drawer>
      }
    >
      <dl className="divide-y">
        {odoo && own.includes("title") && (
          <Line
            name="Title"
            source={<Source of="title" {...{ product, information }} said={odoo.title} />}
          >
            {product.title}
          </Line>
        )}
        {odoo && own.includes("text") && (
          <Line
            name="Text"
            source={
              <Source
                of="text"
                {...{ product, information }}
                said={odoo.text && <span className="line-clamp-2">{odoo.text}</span>}
              />
            }
          >
            <span className="line-clamp-2">{product.description || <Empty />}</span>
          </Line>
        )}
        {odoo && own.includes("images") && (
          <Line
            name="Images"
            source={
              <Source
                of="images"
                {...{ product, information }}
                said={odoo.images.length > 0 && <Gallery urls={odoo.images} />}
              />
            }
          >
            {product.images?.length ? (
              <Gallery urls={product.images.map(({ url }) => url)} />
            ) : (
              <Empty />
            )}
          </Line>
        )}
        <Line
          name="Supplier Brand"
          source={
            odoo &&
            (own.includes("supplierBrand") ? (
              <Source
                of="supplierBrand"
                {...{ product, information }}
                said={odoo.supplier_brand?.name}
              />
            ) : (
              brand && <Note>From Odoo</Note>
            ))
          }
        >
          {brand?.name ?? <Empty isNeeded />}
        </Line>
        <Line name="Kind">{kind ? KIND_NAMES[kind] : <Empty isNeeded />}</Line>
        <Line name="Latin name">
          {information.latin_name ? <i>{information.latin_name}</i> : <Empty />}
        </Line>
        <Line name="Content">
          {content ? format(content) : inWords(contents) || <Empty isNeeded />}
        </Line>
        {information.is_first && <Line name="In lists">Shown first</Line>}
        <Line name="In Google" source={isAutomatic && <Note>Automatic</Note>}>
          <span className="block">{information.snippet.title ?? snippet.title}</span>
          {snippetText && (
            <span className="text-ui-fg-subtle mt-1 line-clamp-2">{snippetText}</span>
          )}
        </Line>
      </dl>
    </Section>
  );
}

const listed = new Intl.ListFormat("en");
/** Medusa shows these itself, so the card has a line for one only when it differs from Odoo. */
const WORDS = [
  { field: "title", name: "title" },
  { field: "text", name: "text" },
  { field: "images", name: "images" },
] as const satisfies ReadonlyArray<{ field: Field; name: string }>;

const Line = ({
  name,
  source,
  children,
}: {
  name: string;
  source?: ReactNode;
  children: ReactNode;
}): ReactNode => (
  <div className="grid gap-x-4 gap-y-1 px-6 py-4 md:grid-cols-[11rem_minmax(0,1fr)]">
    <Text size="small" leading="compact" weight="plus" className="text-ui-fg-subtle" asChild>
      <dt>{name}</dt>
    </Text>
    <dd className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <Text size="small" leading="compact" asChild>
        <div className="min-w-0 break-words">{children}</div>
      </Text>
      {source}
    </dd>
  </div>
);

const Note = ({ children }: { children: ReactNode }): ReactNode => (
  <Text size="small" leading="compact" className="text-ui-fg-muted">
    {children}
  </Text>
);

const Empty = ({ isNeeded = false }: { isNeeded?: boolean }): ReactNode => (
  <span className={clx(isNeeded ? "text-ui-tag-orange-text" : "text-ui-fg-muted")}>
    {isNeeded ? "Missing" : "Empty"}
  </span>
);

const Gallery = ({ urls }: { urls: ReadonlyArray<string> }): ReactNode => (
  <span className="flex flex-wrap gap-1.5">
    {urls.map((url) => (
      <Thumbnail key={url} src={url} />
    ))}
  </span>
);

interface SourceProps extends InformationCardProps {
  readonly of: Field;
  /** What Odoo says instead. Nothing when it has no value. */
  readonly said: ReactNode;
}

/** What Odoo says below an Operator's own value, and the way back to it. */
function Source({ of: field, product, information, said }: SourceProps): ReactNode {
  const { mutate, isPending, variables } = useEditInformation();
  const isNews = information.news.includes(field);
  const isFollowing = variables?.[0]?.use_odoo !== undefined;

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="text-ui-fg-subtle txt-compact-small flex min-w-0 flex-1 basis-48 items-center gap-x-2">
        <span className="shrink-0">{isNews ? "Odoo has a new one:" : "Odoo:"}</span>
        <span className="min-w-0 break-words">{said || "empty"}</span>
      </div>
      <div className="flex gap-x-2">
        {isNews && (
          <Button
            size="small"
            variant="transparent"
            className={PRESS}
            disabled={isPending}
            isLoading={isPending && !isFollowing}
            onClick={() => mutate([{ id: product.id, keep_own: [field] }])}
          >
            Keep mine
          </Button>
        )}
        <Button
          size="small"
          variant={isNews ? "secondary" : "transparent"}
          className={PRESS}
          disabled={isPending}
          isLoading={isPending && isFollowing}
          onClick={() => mutate([{ id: product.id, use_odoo: [field] }])}
        >
          Use Odoo
        </Button>
      </div>
    </div>
  );
}
