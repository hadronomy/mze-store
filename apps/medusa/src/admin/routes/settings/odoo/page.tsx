import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Container, Heading, Label, Switch, Text, clx } from "@medusajs/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { OverviewResponse } from "../../../../api/admin/catalog/types";
import type { OdooResponse } from "../../../../api/admin/odoo/types";
import { PRESS } from "../../../components/catalog/motion";
import { DayGraph } from "../../../components/odoo/day-graph";
import { Tasks } from "../../../components/tasks";
import type { Task } from "../../../components/tasks";
import { overview, useCatalogImports } from "../../../lib/catalog";
import { formatMoment, plural } from "../../../lib/format";
import { answerOf, isFollowing, useOdoo, useSwitchAutomatic } from "../../../lib/odoo";

const LABEL = "Odoo";
export const config = defineRouteConfig({ label: "Odoo" });
export const handle = { breadcrumb: () => LABEL };

const TONE = {
  good: "bg-ui-tag-green-icon",
  bad: "bg-ui-tag-red-icon",
  quiet: "bg-ui-tag-neutral-icon",
} as const;

/** Says if the shop agrees with Odoo, and what an Operator must do when it does not. */
function OdooPage(): ReactNode {
  const imports = useCatalogImports();
  const { data, error } = useOdoo(imports.version);
  const { data: waiting } = useQuery(overview(imports.version, {}));
  const automatic = useSwitchAutomatic();

  if (!data) {
    return (
      <Container className="px-6 py-4">
        <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
          {error?.message ?? "Loading…"}
        </Text>
      </Container>
    );
  }
  const { tone, title, text } = answerOf(data, imports.isBusy || data.is_checking);
  const tasks = tasksOf(data, waiting);
  const isConnected = data.status.state !== "not connected";

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4">
          <div className="flex min-w-0 gap-3">
            <span
              aria-hidden
              className={clx("mt-[9px] size-2.5 shrink-0 rounded-[3px]", TONE[tone])}
            />
            <div className="min-w-0" aria-live="polite">
              <Heading>{title}</Heading>
              <Text size="small" className="text-ui-fg-subtle text-pretty tabular-nums">
                {text}
              </Text>
            </div>
          </div>
          {isConnected && (
            <div className="flex items-center gap-4 max-md:pl-[22px]">
              <div className="flex items-center gap-2">
                <Label htmlFor="automatic" size="small" className="text-ui-fg-subtle">
                  Automatic
                </Label>
                <Switch
                  id="automatic"
                  checked={automatic.isPending ? automatic.variables : isFollowing(data)}
                  disabled={automatic.isPending}
                  onCheckedChange={(isOn) => automatic.mutate(isOn)}
                />
              </div>
              <Button
                size="small"
                variant="secondary"
                className={PRESS}
                isLoading={imports.isBusy}
                onClick={imports.start}
              >
                {tone === "bad" ? "Try now" : "Check now"}
              </Button>
            </div>
          )}
        </div>
        <div className="px-6 pb-4 pt-1">
          <DayGraph day={data.day} />
        </div>
      </Container>

      <Tasks
        title={tasks.length === 1 ? "1 thing needs you" : `${tasks.length} things need you`}
        tasks={tasks}
      />

      <Container className="p-0">
        <div className={clx(FLOW, "text-ui-fg-subtle min-h-11 max-md:hidden")}>
          <Text size="small">What</Text>
          <Text size="small">How</Text>
          <Text size="small">Latest</Text>
        </div>
        <div className={clx(FLOW, "min-h-14 py-3 md:border-t")}>
          <Text size="small" weight="plus">
            <Link to="/catalog" className="hover:text-ui-fg-interactive">
              Catalog
            </Link>
          </Text>
          <Text size="small" className="text-ui-fg-subtle">
            From Odoo, {isFollowing(data) ? "every 5 minutes" : "when you ask"}
          </Text>
          <Text size="small" className="tabular-nums">
            {data.latest_change
              ? `${formatMoment(data.latest_change.at)}, ${plural(data.latest_change.product_count, "Product")} changed`
              : "Nothing changed yet"}
          </Text>
        </div>
      </Container>
    </div>
  );
}

const FLOW = "grid items-center gap-x-6 px-6 md:grid-cols-[9rem_14rem_minmax(0,1fr)]";

const OPEN_CATALOG = (
  <Button size="small" variant="secondary" className={PRESS} asChild>
    <Link to="/catalog">Open in Catalog</Link>
  </Button>
);

/** What Medusa cannot do alone. */
const tasksOf = (
  { status }: OdooResponse,
  waiting: OverviewResponse | undefined,
): ReadonlyArray<Task> => [
  ...(status.state === "stuck"
    ? [
        {
          title: status.reason,
          why: "This does not pass with no help. Correct it, then press “Try now”.",
        },
      ]
    : []),
  ...(waiting ? catalogTasksOf(waiting) : []),
];

const catalogTasksOf = ({
  waiting_count: prices,
  leaving_count: leaving,
  drafts,
  problems,
}: OverviewResponse): ReadonlyArray<Task> =>
  [
    {
      count: prices,
      title: `${plural(prices, "price waits", "prices wait")} for you`,
      why: "They are new, or they changed a lot. The shop keeps the old ones until you approve.",
    },
    {
      count: leaving,
      title: `${plural(leaving, "Product waits", "Products wait")} to leave the shop`,
      why: "Odoo does not sell them any more. So many at once can be a mistake, so Shoppers can still buy them.",
    },
    {
      count: problems.length,
      title: `${plural(problems.length, "Product")} to correct in Odoo`,
      why: "The shop keeps the last good version.",
    },
    {
      count: drafts.complete_count,
      title: `${plural(drafts.complete_count, "draft is", "drafts are")} complete`,
      why: "They have a text, an image and a price. Publish them when you want.",
    },
  ].flatMap(({ count, title, why }) => (count === 0 ? [] : { title, why, action: OPEN_CATALOG }));

export default OdooPage;
