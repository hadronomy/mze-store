import { toast } from "@medusajs/ui";
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { OdooResponse, OrdersStatus } from "../../api/admin/odoo/types";
import type { CatalogImports } from "./catalog";
import { sdk } from "./client";
import { formatDistance, formatSince } from "./format";

const PATH = "/admin/odoo";

/** An import that ends can change everything here, so its version is a part of the key. */
const connection = (version: CatalogImports["version"]) =>
  queryOptions({
    queryKey: ["odoo", version],
    queryFn: ({ signal }) => sdk.client.fetch<OdooResponse>(PATH, { signal }),
    // “2 minutes ago” must stay true on an open page.
    refetchInterval: 30 * 1000,
    placeholderData: keepPreviousData,
  });

export const useOdoo = (version: CatalogImports["version"]) => useQuery(connection(version));

/** Switches Automatic for the whole shop. */
export function useSwitchAutomatic() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (automatic: boolean) =>
      sdk.client.fetch<OdooResponse>(PATH, { method: "POST", body: { automatic } }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["odoo"] }),
        // Automatic starts with a check.
        client.invalidateQueries({ queryKey: ["catalog", "latest"] }),
      ]),
    onError: (error) => toast.error(error.message),
  });
}

/** Changes how many pieces stay for the till. The shop sells by the new number when this ends. */
export function useKeepBack() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (pieces: number) =>
      sdk.client.fetch<OdooResponse>(`${PATH}/stock`, {
        method: "POST",
        body: { keep_back: pieces },
      }),
    onSuccess: async ({ stock }) => {
      await client.invalidateQueries({ queryKey: ["odoo"] });
      toast.success(
        stock.reason === null
          ? "Saved. The web sells by the new number now."
          : "Saved. The web sells by the new number when Odoo answers.",
      );
    },
    onError: (error) => toast.error(error.message),
  });
}

export const isFollowing = ({ status }: OdooResponse): boolean =>
  status.state !== "off" && status.state !== "not connected";

/** One check can be lost in a restart of the server. Three in a row are a problem. */
const MOST_LOST_CHECKS = 3;

interface Answer {
  readonly tone: "good" | "bad" | "quiet";
  readonly title: string;
  readonly text: string;
}

/** Does the shop agree with Odoo? The answer in one sentence, and what to know about it. */
export function answerOf(
  { status, next_check_at, is_checking, day }: OdooResponse,
  isChecking = is_checking,
): Answer {
  const next = next_check_at === null ? "soon" : formatDistance(next_check_at);
  switch (status.state) {
    case "not connected":
      return {
        tone: "quiet",
        title: "Odoo is not connected",
        text: "The server needs an ODOO_API_KEY. The shop keeps what it has.",
      };
    case "unknown":
      return {
        tone: "quiet",
        title: "Not checked yet",
        text: isChecking ? "The first check runs now…" : `The first check is ${next}.`,
      };
    case "off": {
      const who = status.operator ?? "somebody";
      const since = formatSince(status.since);
      return {
        tone: "quiet",
        title: "Automatic is off",
        text: status.is_undo
          ? `${since}, because ${who} undid an import. Correct Odoo first: the next check brings the same change again.`
          : `${since}, by ${who}. The Catalog stays as it is. The stock still comes from Odoo.`,
      };
    }
    case "answered":
      if (
        Date.parse(day.until) - Date.parse(status.checked_at) >
        (MOST_LOST_CHECKS + 1) * day.check_every_ms
      ) {
        return {
          tone: "bad",
          title: "Medusa does not check Odoo",
          text: `The latest check was ${formatDistance(status.checked_at)}. Somebody must look at the log of the server.`,
        };
      }

      return {
        tone: "good",
        title: "The shop agrees with Odoo",
        text: `Checked ${formatDistance(status.checked_at)}. ${isChecking ? "Checking again now…" : `The next check is ${next}.`}`,
      };
    case "silent":
      return {
        tone: "bad",
        title: "Odoo does not answer",
        text: `${formatSince(status.since)}. The shop sells on with what it knows, and tries again ${isChecking ? "now…" : `${next}.`}`,
      };
    case "stuck":
      return {
        tone: "bad",
        title: "The shop cannot follow Odoo",
        text: `${formatSince(status.since)}. The shop sells on with what it knows.`,
      };
  }
}

const REFUSED = {
  order: "Order",
  parcel: "a Parcel of Order",
  cancellation: "the cancellation of Order",
  refund: "the refund of Order",
} as const satisfies Record<OrdersStatus["problems"][number]["kind"], string>;

/** What is wrong between an Order and Odoo, in one line. */
export function orderProblemOf({
  what,
  kind,
  count,
  order_number: number,
}: Omit<OrdersStatus["problems"][number], "order_id">): string {
  switch (what) {
    case "refused": {
      return `Odoo refused ${REFUSED[kind]} ${number}`;
    }
    case "late": {
      return count === 1
        ? `Order ${number} still waits for Odoo`
        : `${count} Orders still wait for Odoo`;
    }
    case "undelivered": {
      return count === 1
        ? `The Invoice of Order ${number} did not reach the Shopper`
        : `${count} Invoices did not reach their Shoppers`;
    }
  }
}
