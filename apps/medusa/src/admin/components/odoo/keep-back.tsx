import { Button, Container, Input, Label, Text } from "@medusajs/ui";
import { useState } from "react";
import type { ReactNode } from "react";
import { useKeepBack } from "../../lib/odoo";
import { PRESS } from "../catalog/motion";

const MOST_DIGITS = 2;

/** The pieces of each Variant that the web leaves to the people who stand in the shop. */
export function KeepBack({ pieces }: { pieces: number }): ReactNode {
  const [typed, setTyped] = useState<string | null>(null);
  const save = useKeepBack();
  const wanted = typed === null || typed === "" ? pieces : Number(typed);
  const isChanged = wanted !== pieces;

  return (
    <Container className="p-0">
      <form
        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (isChanged) {
            save.mutate(wanted, { onSuccess: () => setTyped(null) });
          }
        }}
      >
        <div className="min-w-0">
          <Label htmlFor="keep-back" size="small" weight="plus">
            Pieces that stay for the till
          </Label>
          <Text size="small" className="text-ui-fg-subtle text-pretty">
            {meaningOf(wanted)}
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Input
            id="keep-back"
            size="small"
            autoComplete="off"
            inputMode="numeric"
            className="w-14 text-center tabular-nums"
            value={typed ?? pieces}
            onChange={({ target }) =>
              setTyped(target.value.replaceAll(/\D/gu, "").slice(0, MOST_DIGITS))
            }
            onBlur={() => typed === "" && setTyped(null)}
          />
          <Button
            type="submit"
            size="small"
            variant="secondary"
            className={PRESS}
            disabled={!isChanged}
            isLoading={save.isPending}
          >
            Save
          </Button>
        </div>
      </form>
    </Container>
  );
}

const meaningOf = (pieces: number): string => {
  if (pieces === 0) {
    return "The web sells every piece, also the one that somebody carries to the till right now.";
  }

  return pieces === 1
    ? "The web never sells the last piece of a Variant. Somebody can carry it to the till right now."
    : `The web never sells the last ${pieces} pieces of a Variant. Somebody can carry one to the till right now.`;
};
