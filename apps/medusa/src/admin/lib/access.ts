import { toast } from "@medusajs/ui";
import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { Policy } from "@mze-store/access";
import { Shop } from "../../access/shop";
import type { AbilityId } from "../../access/shop";
import type { AccessResponse, ActivityResponse, ProgramAccess } from "../../access/types";
import type { Change } from "./changes";
import { sdk } from "./client";
import { plural } from "./format";

export const ACCESS = "/admin/access";

const accessPage = queryOptions({
  queryKey: ["access", "page"],
  queryFn: ({ signal }) => sdk.client.fetch<AccessResponse>(ACCESS, { signal }),
});

export type About = "everything" | "access" | "money";
const PAGE = 30;

export const activity = (about: About) =>
  infiniteQueryOptions({
    queryKey: ["access", "activity", about],
    queryFn: ({ signal, pageParam }) =>
      sdk.client.fetch<ActivityResponse>(`${ACCESS}/activity`, {
        signal,
        query: { about, offset: pageParam, limit: PAGE },
      }),
    initialPageParam: 0,
    getNextPageParam: ({ count }, pages) =>
      pages.length * PAGE < count ? pages.length * PAGE : undefined,
  });

/** Sends one change of the access, and shows what the server answers. */
export function useAccessChange<Input>(
  run: (input: Input) => Promise<AccessResponse>,
  said: (input: Input) => string,
) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: run,
    onSuccess: (access, input) => {
      client.setQueryData(accessPage.queryKey, access);
      // The change can be about the person who makes it, and then their menu changes too.
      void client.invalidateQueries({ queryKey: ["access", "me"] });
      void client.invalidateQueries({ queryKey: ["access", "activity"] });
      toast.success(said(input));
    },
    onError: ({ message }) => toast.error(message),
  });
}

/** What the groups and the Programs can do. A Program is here by its ID, because two can have one name. */
interface Held {
  readonly groups: Policy.Policy<AbilityId>;
  readonly programs: Policy.Policy<AbilityId>;
}

const heldIn = ({ groups, programs }: AccessResponse): Held => ({
  groups: Object.fromEntries(groups.map(({ name, abilities }) => [name, abilities])),
  programs: Object.fromEntries(programs.map(({ id, abilities }) => [id, abilities])),
});

interface Draft {
  /** The version that the Operator sees. The server refuses a save on an old one. */
  readonly version: number;
  readonly before: Held;
  readonly held: Held;
}

const YEAR = 365 * 86_400_000;

/** A key always has an end. One that has none, or that ended, gets another year with its next change. */
export const endOf = ({ until }: ProgramAccess): string =>
  until !== null && Date.parse(until) > Date.now()
    ? until
    : new Date(Date.now() + YEAR).toISOString();

export type Kind = keyof Held;

export interface AccessEditor {
  readonly access: AccessResponse;
  readonly before: Held;
  readonly held: Held;
  /** Gives an Ability with all that it needs, or takes it away with all that needs it. */
  readonly toggle: (kind: Kind, holder: string, ability: AbilityId) => void;
  readonly changes: ReadonlyArray<Change>;
  readonly problems: ReadonlyArray<string>;
  readonly discard: () => void;
  readonly save: () => void;
  readonly isSaving: boolean;
}

interface AccessState {
  /** Absent until the access arrives. */
  readonly editor: AccessEditor | undefined;
  readonly error: Error | null;
}

/** Holds the changes of an Operator until they save all of them together. */
export function useAccessEditor(): AccessState {
  const client = useQueryClient();
  const { data: access, error } = useQuery(accessPage);
  const [draft, setDraft] = useState<Draft>();
  const save = useAccessChange(
    async ({ version, before, held }: Draft) => {
      if (Policy.diff(before.groups, held.groups).length > 0) {
        const saved = await sdk.client.fetch<AccessResponse>(ACCESS, {
          method: "POST",
          body: { version, groups: held.groups },
        });
        // The groups are safe now, also when a Program after them fails.
        client.setQueryData(accessPage.queryKey, saved);
        setDraft({
          version: saved.version,
          before: { ...before, groups: heldIn(saved).groups },
          held,
        });
      }
      const changed = new Set(
        Policy.diff(before.programs, held.programs).map(({ group: id }) => id),
      );
      await Promise.all(
        (access?.programs ?? []).flatMap((program) =>
          changed.has(program.id)
            ? [
                sdk.client.fetch(`${ACCESS}/programs/${program.id}`, {
                  method: "POST",
                  body: { abilities: held.programs[program.id], until: endOf(program) },
                }),
              ]
            : [],
        ),
      );
      const fresh = await sdk.client.fetch<AccessResponse>(ACCESS);
      setDraft(undefined);
      return fresh;
    },
    () => "Saved. It is true from now on.",
  );

  if (!access) {
    return { editor: undefined, error };
  }
  const now = heldIn(access);
  const current = draft ?? { version: access.version, before: now, held: now };

  return {
    error,
    editor: {
      access,
      before: current.before,
      held: current.held,
      changes: changesOf(access, current),
      problems: problemsOf(access, current),
      toggle: (kind, holder, ability) => {
        const role = current.held[kind][holder] ?? [];
        const next = role.includes(ability)
          ? Shop.without(role, ability)
          : Shop.role([...role, ability]);
        const held = { ...current.held, [kind]: { ...current.held[kind], [holder]: next } };
        const isBack =
          Policy.diff(current.before.groups, held.groups).length +
            Policy.diff(current.before.programs, held.programs).length ===
          0;
        setDraft(isBack ? undefined : { ...current, held });
      },
      discard: () => setDraft(undefined),
      save: () => save.mutate(current),
      isSaving: save.isPending,
    },
  };
}

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** “See Orders” and “Prepare and hand over”. */
export const titles = (ids: ReadonlyArray<AbilityId>): string =>
  list.format(ids.map((id) => `“${Shop.get(id).title}”`));

const inWords = (what: string, { gives, takes }: Policy.Change<AbilityId>, whom = "") => [
  ...(gives.length > 0 ? [{ what, after: `can also ${titles(gives)}${whom}` }] : []),
  ...(takes.length > 0 ? [{ what, after: `can no longer ${titles(takes)}${whom}` }] : []),
];

const changesOf = (
  { groups, programs }: AccessResponse,
  { before, held }: Draft,
): ReadonlyArray<Change> => [
  ...Policy.diff(before.groups, held.groups).flatMap((change) => {
    const people = groups.find(({ name }) => name === change.group)?.people.length ?? 0;
    return inWords(change.group, change, ` · ${plural(people, "person", "people")}`);
  }),
  ...Policy.diff(before.programs, held.programs).flatMap((change) =>
    inWords(programs.find(({ id }) => id === change.group)?.name ?? "A key", change),
  ),
];

const problemsOf = ({ programs }: AccessResponse, { before, held }: Draft): ReadonlyArray<string> =>
  Policy.diff(before.programs, held.programs).flatMap(({ group }) =>
    held.programs[group]?.length === 0
      ? [
          `“${programs.find(({ id }) => id === group)?.name}” could do nothing. Choose something, or end the key.`,
        ]
      : [],
  );
