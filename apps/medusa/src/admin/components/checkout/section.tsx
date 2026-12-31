import { Container, Heading, Text } from "@medusajs/ui";
import type { ReactNode } from "react";

interface SectionProps {
  readonly title: ReactNode;
  readonly note?: ReactNode;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}

/** One card of the page. */
export const Section = ({ title, note, action, children }: SectionProps): ReactNode => (
  <Container className="divide-y p-0">
    <div className="flex items-center justify-between gap-4 px-6 py-4">
      <div className="min-w-0">
        <Heading level="h2">{title}</Heading>
        {note && (
          <Text size="small" className="text-ui-fg-subtle text-pretty">
            {note}
          </Text>
        )}
      </div>
      <div className="shrink-0 whitespace-nowrap">{action}</div>
    </div>
    {children}
  </Container>
);

interface FactProps {
  readonly name: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

/** One line of a card that says something and has no field. */
export const Fact = ({ name, action, children }: FactProps): ReactNode => (
  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-6 py-4 md:grid-cols-[11rem_minmax(0,1fr)_auto]">
    <Text size="small" leading="compact" className="text-ui-fg-subtle max-md:col-span-2">
      {name}
    </Text>
    <Text size="small" className="min-w-0 break-words max-md:mt-1">
      {children}
    </Text>
    {action}
  </div>
);
