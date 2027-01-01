import { Button, Checkbox, Copy, FocusModal, Heading, Input, Label, Text } from "@medusajs/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Shop } from "../../../access/shop";
import type { AbilityId } from "../../../access/shop";
import type { NewProgramResponse } from "../../../access/types";
import { ACCESS } from "../../lib/access";
import { sdk } from "../../lib/client";
import { LastDay } from "./last-day";

const HALF_A_YEAR = 182 * 86_400_000;

/** Makes a key, and shows it one time. */
export function NewKey({
  isOpen,
  onClose,
  onMade,
}: {
  isOpen: boolean;
  onClose: () => void;
  onMade: (id: string) => void;
}): ReactNode {
  const [made, setMade] = useState<NewProgramResponse & { name: string }>();
  const close = () => {
    onClose();
    setMade(undefined);
  };

  return (
    <FocusModal open={isOpen} onOpenChange={(next) => !next && close()}>
      <FocusModal.Content>
        {made ? (
          <Made {...made} onClose={close} />
        ) : (
          <Form
            onMade={(answer) => {
              setMade(answer);
              onMade(answer.id);
            }}
          />
        )}
      </FocusModal.Content>
    </FocusModal>
  );
}

function Form({ onMade }: { onMade: (made: NewProgramResponse & { name: string }) => void }) {
  const client = useQueryClient();
  const id = useId();
  const [name, setName] = useState("");
  const [until, setUntil] = useState(() => new Date(Date.now() + HALF_A_YEAR));
  const [role, setRole] = useState<ReadonlyArray<AbilityId>>([]);
  const make = useMutation({
    mutationFn: () =>
      sdk.client.fetch<NewProgramResponse>(`${ACCESS}/programs`, {
        method: "POST",
        body: { name, abilities: role, until: until.toISOString() },
      }),
    onSuccess: (made) => {
      client.setQueryData(["access", "page"], made.access);
      onMade({ ...made, name });
    },
  });

  return (
    <form
      className="flex h-full flex-col overflow-hidden"
      onSubmit={(event) => {
        event.preventDefault();
        make.mutate();
      }}
    >
      <FocusModal.Header>
        <div className="flex items-center justify-end gap-x-2">
          <FocusModal.Close asChild>
            <Button size="small" variant="secondary">
              Cancel
            </Button>
          </FocusModal.Close>
          <Button
            size="small"
            type="submit"
            disabled={name.trim() === "" || role.length === 0}
            isLoading={make.isPending}
          >
            Make the key
          </Button>
        </div>
      </FocusModal.Header>
      <FocusModal.Body className="flex-1 overflow-auto">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-y-8 px-6 py-12">
          <div>
            <FocusModal.Title asChild>
              <Heading>New key</Heading>
            </FocusModal.Title>
            <FocusModal.Description className="txt-small text-ui-fg-subtle text-pretty">
              For a program that works with the shop. Give it only what it needs.
            </FocusModal.Description>
          </div>
          {make.error && (
            <Text size="small" role="alert" className="text-ui-fg-error">
              {make.error.message}
            </Text>
          )}
          <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <div className="flex flex-col gap-y-2">
              <Label size="small" weight="plus" htmlFor={`${id}-name`}>
                Program
              </Label>
              <Input
                id={`${id}-name`}
                size="small"
                autoFocus
                autoComplete="off"
                maxLength={60}
                placeholder="Label printer"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-y-2">
              <Label size="small" weight="plus">
                Last day
              </Label>
              <LastDay label="Last day" value={until} onChange={setUntil} />
            </div>
          </div>
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {Shop.areas.map(({ name: area, abilities }) => (
              <fieldset key={area} className="flex flex-col gap-y-2.5">
                <legend className="txt-compact-small-plus mb-3">{area}</legend>
                {abilities
                  .filter(({ canLend }) => canLend)
                  .map(({ id: ability, title }) => (
                    <div key={ability} className="flex items-center gap-x-2.5">
                      <Checkbox
                        id={`${id}-${ability}`}
                        checked={role.includes(ability)}
                        onCheckedChange={(isOn) =>
                          setRole(
                            isOn === true
                              ? Shop.role([...role, ability])
                              : Shop.without(role, ability),
                          )
                        }
                      />
                      <Label size="small" htmlFor={`${id}-${ability}`} className="cursor-pointer">
                        {title}
                      </Label>
                    </div>
                  ))}
              </fieldset>
            ))}
          </div>
        </div>
      </FocusModal.Body>
    </form>
  );
}

const Made = ({
  name,
  token,
  onClose,
}: {
  name: string;
  token: string;
  onClose: () => void;
}): ReactNode => (
  <>
    <FocusModal.Header>
      <div className="flex items-center justify-end">
        <Button size="small" onClick={onClose}>
          I saved it
        </Button>
      </div>
    </FocusModal.Header>
    <FocusModal.Body className="flex-1 overflow-auto">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-y-6 px-6 py-12">
        <div>
          <FocusModal.Title asChild>
            <Heading>The key of “{name}”</Heading>
          </FocusModal.Title>
          <FocusModal.Description className="txt-small text-ui-fg-subtle text-pretty">
            Copy it into the program now. Nobody can see it again.
          </FocusModal.Description>
        </div>
        <div className="bg-ui-bg-field shadow-borders-base flex items-center gap-x-3 rounded-lg py-3 pl-4 pr-3">
          <code className="txt-compact-small min-w-0 flex-1 select-all break-all font-mono">
            {token}
          </code>
          <Copy content={token} />
        </div>
      </div>
    </FocusModal.Body>
  </>
);
