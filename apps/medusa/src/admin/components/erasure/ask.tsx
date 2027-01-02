import { Button, clx, Input, Label, Prompt, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import type { PersonalDataResponse } from "../../../erasure/types";
import type { useErasure } from "../../lib/erasure";
import { goesOf, staysOf, whenOf } from "../../lib/erasure-words";
import { formatDate } from "../../lib/format";

interface AskErasureProps {
  /** Who the page is about. Without a name, the email says it. */
  readonly person: string;
  readonly email: string;
  readonly data: PersonalDataResponse;
  readonly change: ReturnType<typeof useErasure>;
  readonly onClose: () => void;
}

const LOOKS_COMPLETE = /@[^@\s]+\.[a-z]{2,}$/u;

/**
 * Asks who wants to be forgotten before it starts.
 *
 * The Operator types the email of whoever wrote or called, and not a word that stands in the
 * dialog. So they compare the request with the page, and the wrong tab does not get through.
 */
export function AskErasure({ person, email, data, change, onClose }: AskErasureProps): ReactNode {
  const [typed, setTyped] = useState("");
  const [isLeft, setIsLeft] = useState(false);
  const field = useId();
  const says = useId();
  const asks = typed.trim().toLowerCase();
  const isPerson = asks === email.toLowerCase();
  // Halfway through an email, nobody is wrong yet.
  const isOther =
    !isPerson &&
    asks !== "" &&
    (isLeft || (LOOKS_COMPLETE.test(asks) && !email.toLowerCase().startsWith(asks)));
  const failure = change.error?.message;
  const day = formatDate(data.would_go_at);

  return (
    <Prompt open onOpenChange={(isOpen) => !isOpen && !change.isPending && onClose()}>
      <Prompt.Content className="max-w-[min(440px,calc(100vw-32px))]">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (isPerson && !change.isPending) {
              change.mutate({ does: "ask", email: asks }, { onSuccess: onClose });
            }
          }}
        >
          <Prompt.Header>
            <Prompt.Title className="truncate">Forget {person}?</Prompt.Title>
            <Prompt.Description className="txt-small">
              Only when they asked for it. They get a letter now.
            </Prompt.Description>
          </Prompt.Header>
          <dl className="border-ui-border-base txt-small mt-5 grid grid-cols-[56px_1fr] gap-x-3 gap-y-2 border-y px-6 py-4">
            {[
              { name: "Goes", value: goesOf(data) },
              { name: "Stays", value: staysOf(data) },
              { name: "When", value: whenOf(data) },
            ].map(({ name, value }) => (
              <div key={name} className="contents">
                <dt className="text-ui-fg-muted">{name}</dt>
                <dd className="text-ui-fg-base text-pretty">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2 px-6 pt-4">
            <Label size="small" weight="plus" htmlFor={field}>
              Email of the person who asked
            </Label>
            <Input
              id={field}
              size="small"
              type="text"
              inputMode="email"
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              translate="no"
              value={typed}
              aria-invalid={isOther}
              aria-describedby={says}
              onBlur={() => setIsLeft(true)}
              onChange={(event) => {
                setTyped(event.target.value);
                setIsLeft(false);
                change.reset();
              }}
            />
            <Text
              id={says}
              size="small"
              aria-live="polite"
              className={clx(
                "min-h-10 text-pretty",
                isOther || failure ? "text-ui-fg-error" : "text-ui-fg-subtle",
              )}
            >
              {failure ??
                (isPerson
                  ? `It is the same person. They can stop it until ${day}.`
                  : isOther
                    ? "That is another person. Find the right Customer first."
                    : "Take it from their message or their call, and not from this page.")}
            </Text>
          </div>
          <Prompt.Footer className="pt-3">
            <Prompt.Cancel disabled={change.isPending}>Cancel</Prompt.Cancel>
            <Button
              size="small"
              variant="danger"
              type="submit"
              disabled={!isPerson}
              isLoading={change.isPending}
            >
              Erase on {day}
            </Button>
          </Prompt.Footer>
        </form>
      </Prompt.Content>
    </Prompt>
  );
}
