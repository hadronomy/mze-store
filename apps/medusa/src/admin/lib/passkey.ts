import { z } from "@medusajs/framework/zod";
import { useEffect, useState } from "react";
import { Shop } from "../../access/shop";
import type { AbilityId } from "../../access/shop";

const Stale = z.object({
  type: z.literal("proof_needed"),
  ability: z.string().transform((name) => Shop.ids.find((id) => id === name)),
});

/** A request that waits until the Operator uses their passkey again. */
export interface Waiting {
  readonly ability: AbilityId;
  /** Takes true when the passkey was used, and false when the Operator changed their mind. */
  readonly answer: (isProved: boolean) => void;
}

/**
 * Stops each request that the server sends back for a new passkey proof, and sends
 * it again after the proof. It works on `fetch` itself because most of these
 * requests come from the pages of Medusa, which know nothing about a proof. Their
 * button only stays busy a little longer.
 */
export function usePasskeyRequests(): Waiting | undefined {
  const [waiting, setWaiting] = useState<Waiting>();

  useEffect(() => {
    const send = window.fetch;
    let asked: Promise<boolean> | undefined;
    // Two requests at the same time need one proof.
    const ask = (ability: AbilityId) => {
      asked ??= new Promise<boolean>((answer) => {
        setWaiting({ ability, answer });
      }).finally(() => {
        asked = undefined;
        setWaiting(undefined);
      });
      return asked;
    };

    window.fetch = async (input, init) => {
      const response = await send(input, init);
      if (response.status !== 403) {
        return response;
      }
      const refusal = Stale.safeParse(
        await response
          .clone()
          .json()
          .catch(() => undefined),
      ).data;
      return refusal?.ability && (await ask(refusal.ability)) ? send(input, init) : response;
    };
    return () => {
      window.fetch = send;
    };
  }, []);

  return waiting;
}
