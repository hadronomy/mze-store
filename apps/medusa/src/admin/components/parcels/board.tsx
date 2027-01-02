import { Container, Text } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ParcelsResponse } from "../../../parcels/types";
import { board } from "../../lib/parcels";
import { ParcelTabs } from "./tabs";

/** The frame of both pages of the Parcels. `now` is the moment of the answer, so a page agrees with itself. */
export function Board({
  children,
}: {
  children: (parcels: ParcelsResponse, now: number) => ReactNode;
}): ReactNode {
  const { data, error, dataUpdatedAt } = useQuery(board);

  return (
    <div className="flex flex-col gap-y-3">
      <ParcelTabs board={data} />
      {data ? (
        children(data, dataUpdatedAt)
      ) : (
        <Container className="px-6 py-4">
          <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
            {error?.message ?? "Loading…"}
          </Text>
        </Container>
      )}
    </div>
  );
}
