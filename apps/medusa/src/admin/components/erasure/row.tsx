import { ArrowDownTray } from "@medusajs/icons";
import { Button, IconButton, Table, Tooltip, clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ErasureLine } from "../../../erasure/types";
import { useDownload, useErasure } from "../../lib/erasure";
import { answerOf, stateOf } from "../../lib/erasure-words";
import { formatDate } from "../../lib/format";
import { useCan } from "../../lib/me";
import { Only } from "../only";

/** One Erasure Request. The Customer has no name any more when it is done. */
export function Row({ line }: { line: ErasureLine }): ReactNode {
  const { id, customer_id: customerId, email, by, asked_at: askedAt, state } = line;
  const change = useErasure(customerId);
  const answer = answerOf(line);

  return (
    <Table.Row className="whitespace-nowrap">
      <Table.Cell className="max-w-64 truncate">
        <Link
          to={`/customers/${customerId}`}
          className="text-ui-fg-base hover:text-ui-fg-interactive outline-none focus-visible:underline"
        >
          {email ?? "Without a name"}
        </Link>
      </Table.Cell>
      <Table.Cell>{formatDate(askedAt)}</Table.Cell>
      <Table.Cell className="max-w-48 truncate">{by ?? "The person"}</Table.Cell>
      <Table.Cell className={clx(answer && "text-ui-fg-base")}>{stateOf(line)}</Table.Cell>
      <Table.Cell className={clx("tabular-nums", answer?.isClose && "text-ui-tag-orange-text")}>
        {answer?.day ?? "–"}
      </Table.Cell>
      <Table.Cell className="text-right">
        {state === "waiting" && (
          <Only can="customers.erase">
            <Button
              size="small"
              variant="secondary"
              isLoading={change.isPending}
              onClick={() => change.mutate({ does: "stop" })}
            >
              Stop
            </Button>
          </Only>
        )}
        {line.has_copy && <TakeCopy id={id} />}
      </Table.Cell>
    </Table.Row>
  );
}

function TakeCopy({ id }: { id: string }): ReactNode {
  const copy = useDownload(`/admin/erasures/${id}/copy`);
  const canTake = useCan("customers.sealed");

  return (
    canTake && (
      <Tooltip content="Take the Sealed Copy. Only the offline key opens it.">
        <IconButton
          size="small"
          variant="transparent"
          isLoading={copy.isPending}
          aria-label="Take the Sealed Copy"
          onClick={() => copy.mutate()}
        >
          <ArrowDownTray />
        </IconButton>
      </Tooltip>
    )
  );
}
