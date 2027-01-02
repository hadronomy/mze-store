import { Button } from "@mze-store/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import z from "zod";

import { authClient } from "~/lib/auth-client";

/** The two letters about a new email for an Account each open this page with their own link. */
export const Route = createFileRoute("/correo")({
  validateSearch: z.object({ confirm: z.string().optional(), stop: z.string().optional() }),
  component: RouteComponent,
});

const Answer = z.object({ due_at: z.coerce.date() });
const GONE = 410;

const when = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Atlantic/Canary",
});

const WORDS = {
  confirm: {
    title: "Confirma tu correo",
    lead: "Así sabemos que lees este correo. Después entrarás en tu cuenta con él.",
    action: "Confirmar este correo",
    done: (due: Date) =>
      `Ya está confirmado. Desde el ${when.format(due)} (hora de Canarias) entras con este correo. Mientras tanto puedes comprar sin entrar en tu cuenta.`,
  },
  stop: {
    title: "Cambio de correo",
    lead: "Nos pidieron en la tienda usar otro correo en tu cuenta. Si no fuiste tú, puedes pararlo aquí.",
    action: "Parar el cambio",
    done: () => "El cambio ya no se hará. Tu cuenta se queda como está.",
  },
} as const;

function RouteComponent() {
  const { confirm, stop } = Route.useSearch();
  const words = WORDS[stop === undefined ? "confirm" : "stop"];
  // The link alone decides nothing, because a mail scanner opens every link too.
  const answer = useMutation({
    mutationFn: async () => {
      const { data, error } = await authClient.$fetch("/move/answer", {
        method: "POST",
        body: { token: stop ?? confirm ?? "" },
      });

      return error?.status === GONE ? null : Answer.parse(data);
    },
  });

  return (
    <div className="mx-auto mt-10 w-full max-w-md space-y-6 p-6">
      <h1 className="text-center text-3xl font-bold">{words.title}</h1>
      <p role="status">
        {answer.data === undefined
          ? answer.isError
            ? "No ha funcionado. Inténtalo de nuevo."
            : words.lead
          : answer.data === null
            ? "Este enlace ya no vale. Escríbenos y te ayudamos."
            : words.done(answer.data.due_at)}
      </p>
      {answer.data === undefined && (
        <Button className="w-full" disabled={answer.isPending} onClick={() => answer.mutate()}>
          {words.action}
        </Button>
      )}
    </div>
  );
}
