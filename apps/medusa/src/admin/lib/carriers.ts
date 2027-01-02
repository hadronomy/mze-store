import { toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { Account } from "@mze-store/carriers";
import { useState } from "react";
import type { SaveAccount } from "../../api/admin/carriers/accounts/[id]/schema";
import type { ChooseCarrier } from "../../api/admin/carriers/rules/[zone]/schema";
import type {
  Answer,
  CarrierAccountsResponse,
  CarrierRulesResponse,
  ChosenService,
  KnownAccount,
  SaveAccountResponse,
} from "../../carriers/types";
import { titleOf } from "../../parcels/known";
import type { CarrierId, Known } from "../../parcels/known";
import { sdk } from "./client";

const PATH = "/admin/carriers/accounts";
const RULES = "/admin/carriers/rules";

export type Declared = (typeof Known.list)[number];

export const carrierAccounts = queryOptions({
  queryKey: ["carrier-accounts"],
  queryFn: ({ signal }) => sdk.client.fetch<CarrierAccountsResponse>(PATH, { signal }),
});

export const carrierRules = queryOptions({
  queryKey: ["carrier-rules"],
  queryFn: ({ signal }) => sdk.client.fetch<CarrierRulesResponse>(RULES, { signal }),
});

/** Saves at once, because a choice is one press and the old one is one press away. */
export function useChooseCarrier({ id, name }: CarrierRulesResponse["zones"][number]) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (choice: ChosenService | null) =>
      sdk.client.fetch<CarrierRulesResponse>(`${RULES}/${id}`, {
        method: "POST",
        body: { choice } satisfies ChooseCarrier,
      }),
    onSuccess: (rules, choice) => {
      client.setQueryData(carrierRules.queryKey, rules);
      toast.success(
        choice ? `Medusa proposes it for ${name} now.` : `Medusa proposes nobody for ${name} now.`,
      );
    },
    onError: ({ message }) => toast.error(message),
  });
}

/** Asks the Carrier, and saves when it says yes. What it says comes back, also when that is a no. */
function useSave(id: CarrierId) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (body: SaveAccount) =>
      sdk.client.fetch<SaveAccountResponse>(`${PATH}/${id}`, { method: "POST", body }),
    onSuccess: ({ answer: _, ...known }) => {
      client.setQueryData(carrierAccounts.queryKey, known);
    },
    onError: ({ message }) => toast.error(message),
  });
}

export function useStop(id: CarrierId) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () =>
      sdk.client.fetch<CarrierAccountsResponse>(`${PATH}/${id}`, { method: "DELETE" }),
    onSuccess: (known) => {
      client.setQueryData(carrierAccounts.queryKey, known);
      toast.success(`The shop does not use the account with ${titleOf(id)} any more.`);
    },
    onError: ({ message }) => toast.error(message),
  });
}

const without = <Value>(set: ReadonlySet<Value>, value: Value): ReadonlySet<Value> =>
  new Set([...set].filter((each) => each !== value));

/** What an Operator types about one Carrier, from the first letter to the answer of the company. */
export function useAccountDraft(
  { id, account: declared, services: offered }: Declared,
  account: KnownAccount | undefined,
) {
  const [typed, setTyped] = useState<Account.Given>(account?.fields ?? {});
  /** The saved secrets that the Operator types again. */
  const [replaced, setReplaced] = useState<ReadonlySet<string>>(new Set());
  const [services, setServices] = useState<ReadonlySet<string>>(new Set(account?.services));
  const [isTried, setIsTried] = useState(false);
  const save = useSave(id);

  const fields = Object.entries<Account.Field>(declared);
  const isKept = (name: string, { isSecret }: Account.Field) =>
    isSecret && account !== undefined && !replaced.has(name);
  const mistakes = Account.mistakes(
    Object.fromEntries(fields.filter(([name, field]) => !isKept(name, field))),
    typed,
  );
  const answer: Answer | undefined = save.data?.answer;
  const refused = answer?._tag === "Refused" ? answer.about : [];

  /** An answer is about the old texts, so it goes with the first change. */
  const change = () => {
    if (!save.isIdle) {
      save.reset();
    }
  };

  return {
    fields: fields.map(([name, field]) => ({
      name,
      title: field.title,
      isSecret: field.isSecret,
      isKept: isKept(name, field),
      value: typed[name] ?? "",
      mistake: isTried ? mistakes[name] : undefined,
      isRefused: refused.includes(name),
      write: (value: string) => {
        change();
        setTyped({ ...typed, [name]: value });
      },
      replace: () => {
        change();
        setTyped({ ...typed, [name]: "" });
        setReplaced(new Set([...replaced, name]));
      },
      /** Only for a secret that has an old value. */
      keep:
        account && field.isSecret
          ? () => {
              change();
              setReplaced(without(replaced, name));
            }
          : undefined,
    })),
    services: offered.map((service) => ({
      ...service,
      isOn: services.has(service.code),
      turn: (isOn: boolean) => {
        change();
        setServices(isOn ? new Set([...services, service.code]) : without(services, service.code));
      },
    })),
    hasMistake: isTried && Object.keys(mistakes).length > 0,
    needsService: isTried && services.size === 0,
    answer,
    isAsking: save.isPending,
    hasChanged:
      replaced.size > 0 ||
      services.size !== (account?.services.length ?? 0) ||
      account?.services.some((code) => !services.has(code)) ||
      fields.some(
        ([name, { isSecret }]) =>
          (typed[name] ?? "") !== (isSecret ? "" : (account?.fields[name] ?? "")),
      ),
    save: () => {
      setIsTried(true);
      if (Object.keys(mistakes).length > 0 || services.size === 0 || save.isPending) {
        return;
      }
      save.mutate(
        {
          fields: Object.fromEntries(
            fields.flatMap(([name, field]) =>
              isKept(name, field) ? [] : [[name, typed[name] ?? ""]],
            ),
          ),
          services: [...services],
        },
        {
          onSuccess: ({ answer: { _tag }, accounts }) => {
            if (_tag === "Accepted") {
              // The secrets are closed from now on, so nothing of them stays in the page.
              setTyped(accounts.find((known) => known.id === id)?.fields ?? {});
              setReplaced(new Set());
              setIsTried(false);
            }
          },
        },
      );
    },
  };
}

export type AccountDraft = ReturnType<typeof useAccountDraft>;
