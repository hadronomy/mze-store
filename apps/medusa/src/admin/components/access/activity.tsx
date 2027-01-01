import { Button, Text } from "@medusajs/ui";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Event } from "../../../access/types";
import { ACCESS, activity, useAccessChange } from "../../lib/access";
import type { About, AccessEditor } from "../../lib/access";
import { wordsOf } from "../../lib/activity";
import { sdk } from "../../lib/client";
import { formatMoment } from "../../lib/format";
import { PRESS, STALE } from "../catalog/motion";
import { Segments } from "../segments";

const ABOUT = [
  { value: "everything", label: "Everything" },
  { value: "access", label: "Access" },
  { value: "money", label: "Money" },
] as const satisfies ReadonlyArray<{ value: About; label: string }>;

/** Who did what in the admin, the newest first. */
export function Activity({ editor: { access, changes } }: { editor: AccessEditor }): ReactNode {
  const [about, setAbout] = useState<About>("everything");
  const { data, error, isPlaceholderData, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery({ ...activity(about), placeholderData: keepPreviousData });
  const events = data?.pages.flatMap((page) => page.events) ?? [];
  const undo = useAccessChange(
    () => sdk.client.fetch(`${ACCESS}/undo`, { method: "POST", body: { version: access.version } }),
    () => "The version before is back.",
  );

  return (
    <>
      <div className="border-b px-6 py-3">
        <Segments label="Show" value={about} segments={ABOUT} onChange={setAbout} />
      </div>
      {events.length === 0 ? (
        <Text
          size="small"
          className={`px-6 py-4 ${error ? "text-ui-fg-error" : "text-ui-fg-subtle"}`}
        >
          {error?.message ?? (data ? "Nothing happened yet." : "Loading…")}
        </Text>
      ) : (
        <ul aria-busy={isPlaceholderData} className={`divide-y ${STALE}`}>
          {events.map((event) => (
            <Line
              key={event.id}
              event={event}
              action={
                event.can_undo && (
                  <Button
                    size="small"
                    variant="secondary"
                    className={PRESS}
                    disabled={changes.length > 0}
                    title={changes.length > 0 ? "Save or discard your changes first." : undefined}
                    isLoading={undo.isPending}
                    onClick={() => undo.mutate()}
                  >
                    Undo
                  </Button>
                )
              }
            />
          ))}
        </ul>
      )}
      {hasNextPage && (
        <div className="flex justify-center border-t px-6 py-3">
          <Button
            size="small"
            variant="transparent"
            isLoading={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            Show more
          </Button>
        </div>
      )}
    </>
  );
}

const Line = ({ event, action }: { event: Event; action: ReactNode }): ReactNode => (
  <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-6 py-3 @xl:grid-cols-[9rem_minmax(0,1fr)_auto]">
    <Text size="small" className="text-ui-fg-subtle tabular-nums max-@xl:col-span-2" asChild>
      <time dateTime={event.at}>{formatMoment(event.at)}</time>
    </Text>
    <Text size="small" className="min-w-0 text-pretty break-words">
      <span className="txt-small-plus">{event.who.name}</span> {wordsOf(event)}
      {event.subject && (
        <>
          {": "}
          <Link
            to={event.subject.to}
            className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
          >
            {event.subject.label}
          </Link>
        </>
      )}
    </Text>
    {action}
  </li>
);
