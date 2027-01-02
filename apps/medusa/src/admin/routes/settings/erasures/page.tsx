import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Container, Heading, Table, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import { Row } from "../../../components/erasure/row";
import { Fact, Section } from "../../../components/section";
import { erasures, PAGE_SIZE } from "../../../lib/erasure";

const LABEL = "Erasures";
export const config = defineRouteConfig({ label: LABEL });
export const handle = { breadcrumb: () => LABEL };

/** Everybody who asked the shop to forget them, and what it forgets by itself. */
function ErasuresPage(): ReactNode {
  const [page, setPage] = useState(0);
  const { data, error } = useQuery(erasures(page * PAGE_SIZE));

  if (!data) {
    return (
      <Container className="px-6 py-4">
        <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
          {error?.message ?? "Loading…"}
        </Text>
      </Container>
    );
  }
  const { erasures: lines, count, copies } = data;
  const pages = Math.ceil(count / PAGE_SIZE);

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="p-0">
        <div className="px-6 py-4">
          <Heading>{LABEL}</Heading>
          <Text size="small" className="text-ui-fg-subtle text-pretty">
            Each person who asked the shop to forget them. Nothing removes a line, because it is the
            proof.
          </Text>
        </div>
        {lines.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row className="whitespace-nowrap">
                    <Table.HeaderCell>Customer</Table.HeaderCell>
                    <Table.HeaderCell>Asked</Table.HeaderCell>
                    <Table.HeaderCell>By</Table.HeaderCell>
                    <Table.HeaderCell>State</Table.HeaderCell>
                    <Table.HeaderCell>Answer before</Table.HeaderCell>
                    <Table.HeaderCell />
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {lines.map((line) => (
                    <Row key={line.id} line={line} />
                  ))}
                </Table.Body>
              </Table>
            </div>
            {pages > 1 && (
              <Table.Pagination
                count={count}
                pageSize={PAGE_SIZE}
                pageIndex={page}
                pageCount={pages}
                canPreviousPage={page > 0}
                canNextPage={page < pages - 1}
                previousPage={() => setPage(page - 1)}
                nextPage={() => setPage(page + 1)}
              />
            )}
          </>
        ) : (
          <div className="flex flex-col items-center border-t px-6 py-16 text-center">
            <Text size="small" leading="compact" weight="plus">
              Nobody asked yet
            </Text>
            <Text size="small" className="text-ui-fg-subtle mt-1 max-w-sm text-balance">
              A person asks in their Account. For somebody who writes or calls, use Erase on the
              page of the Customer.
            </Text>
          </div>
        )}
      </Container>
      <Section title="What goes by itself" note="An hourly job does it, also when nobody asks.">
        <Fact name="Buyer of an Order">3 years after the last Parcel. The Order stays.</Fact>
        <Fact name="Cart without an Order">30 days after the last change.</Fact>
        <Fact name="Sealed Copies">
          5 years after the last Order. The shop has {copies === 0 ? "none" : copies} now.
        </Fact>
      </Section>
    </div>
  );
}

export default ErasuresPage;
