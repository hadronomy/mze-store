import { toast } from "@medusajs/ui";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ProvinceCode } from "@mze-store/territory/spain";
import type { CheckoutStatusResponse } from "../../api/admin/checkout/status/types";
import { problemsOf } from "../../checkout/settings";
import type {
  CheckoutSettings,
  CheckoutSettingsResponse,
  Rate,
  Zone,
} from "../../checkout/settings";
import { changesBetween } from "./checkout-changes";
import type { Change } from "./changes";
import { sdk } from "./client";
import { moneyIn } from "./format";
import type { Money } from "./format";

const PATH = "/admin/checkout";

const checkoutSettings = queryOptions({
  queryKey: ["checkout", "settings"],
  queryFn: ({ signal }) => sdk.client.fetch<CheckoutSettingsResponse>(PATH, { signal }),
});

export const checkoutStatus = queryOptions({
  queryKey: ["checkout", "status"],
  queryFn: ({ signal }) => sdk.client.fetch<CheckoutStatusResponse>(`${PATH}/status`, { signal }),
});

export interface CheckoutEditor {
  /** The settings that the changes start from. They stay the same while there are changes. */
  readonly base: CheckoutSettingsResponse;
  /** What the page shows, and what a save writes. */
  readonly settings: CheckoutSettings;
  readonly change: (next: (settings: CheckoutSettings) => CheckoutSettings) => void;
  readonly changes: ReadonlyArray<Change>;
  readonly problems: ReadonlyArray<string>;
  readonly discard: () => void;
  readonly save: () => void;
  readonly isSaving: boolean;
  readonly money: Money;
}

interface CheckoutState {
  /** Absent until the settings arrive. */
  readonly editor: CheckoutEditor | undefined;
  readonly error: Error | null;
}

interface Draft {
  readonly base: CheckoutSettingsResponse;
  readonly settings: CheckoutSettings;
}

const isPauseOnly = ({ base, settings }: Draft) =>
  changesBetween(
    base.settings,
    { ...settings, pause: base.settings.pause },
    moneyIn(base.currency_code),
  ).length === 0;

/** Holds the changes of an Operator until they save all of them together. */
export function useCheckoutEditor(): CheckoutState {
  const client = useQueryClient();
  const { data, error } = useQuery(checkoutSettings);
  const [draft, setDraft] = useState<Draft>();
  const save = useMutation({
    mutationFn: (changed: Draft) => {
      const { base, settings } = changed;
      // To pause needs less than to change a price, so it goes its own way.
      return isPauseOnly(changed)
        ? sdk.client.fetch<CheckoutSettingsResponse>(`${PATH}/pause`, {
            method: "POST",
            body: { pause: settings.pause },
          })
        : sdk.client.fetch<CheckoutSettingsResponse>(PATH, {
            method: "POST",
            body: { revision: base.revision, settings },
          });
    },
    onSuccess: (response) => {
      client.setQueryData(checkoutSettings.queryKey, response);
      setDraft(undefined);
      toast.success("Saved. Shoppers see it now.");
    },
    onError: ({ message }) => toast.error(message),
  });

  if (!data) {
    return { editor: undefined, error };
  }
  const current = draft ?? { base: data, settings: data.settings };
  const money = moneyIn(current.base.currency_code);
  const changes = changesBetween(current.base.settings, current.settings, money);

  return {
    error,
    editor: {
      ...current,
      money,
      changes,
      problems: problemsOf(current.settings, current.base.taxes),
      change: (next) =>
        setDraft((earlier) => {
          const from = earlier ?? { base: data, settings: data.settings };
          const settings = next(from.settings);

          // An Operator who types the old value back has nothing to save.
          return changesBetween(from.base.settings, settings, money).length > 0
            ? { ...from, settings }
            : undefined;
        }),
      discard: () => setDraft(undefined),
      save: () => save.mutate(current),
      isSaving: save.isPending,
    },
  };
}

/** Changes one zone, by its place in the list. */
export const withZone =
  (index: number, next: (zone: Zone) => Zone) =>
  (settings: CheckoutSettings): CheckoutSettings => ({
    ...settings,
    zones: settings.zones.map((zone, place) => (place === index ? next(zone) : zone)),
  });

/** Changes one price of a zone. Whoever writes a price confirms it, so it stops being an example. */
export const withRate = (index: number, place: number, part: Partial<Rate>) =>
  withZone(index, (zone) => ({
    ...zone,
    rates: zone.rates.map((rate, other) =>
      other === place ? { ...rate, ...part, is_example: false } : rate,
    ),
  }));

/** Takes some Provinces out of every zone, and puts them in one. */
export const withProvinces =
  (index: number, codes: ReadonlyArray<ProvinceCode>) =>
  (settings: CheckoutSettings): CheckoutSettings => ({
    ...settings,
    zones: settings.zones.map((zone, place) => {
      const others = zone.provinces.filter((code) => !codes.includes(code));

      return { ...zone, provinces: place === index ? [...others, ...codes].toSorted() : others };
    }),
  });
