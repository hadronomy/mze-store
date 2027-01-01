import { createFileRoute } from "@tanstack/react-router";
import z from "zod";

import SignInForm from "~/components/sign-in-form";
import { getSignInButtons } from "~/functions/get-sign-in-buttons";

export const Route = createFileRoute("/login")({
  validateSearch: z.object({
    provider: z.string().optional(),
    error: z.string().optional(),
  }),
  loader: () => getSignInButtons(),
  component: RouteComponent,
});

function RouteComponent() {
  const { provider, error } = Route.useSearch();

  return (
    <SignInForm
      buttons={Route.useLoaderData()}
      joining={error === "sign_in_code_needed" ? provider : undefined}
    />
  );
}
