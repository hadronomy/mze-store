import { Button } from "@mze-store/ui/components/button";
import { Input } from "@mze-store/ui/components/input";
import { Label } from "@mze-store/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import z from "zod";

import { authClient } from "~/lib/auth-client";

/** What a person can do about each refusal. Better Auth speaks English and to developers. */
const refusals = new Map([
  ["INVALID_OTP", "El código no es correcto."],
  ["OTP_EXPIRED", "El código ya no vale. Pide otro."],
  ["TOO_MANY_ATTEMPTS", "Demasiados intentos. Pide otro código."],
  ["CHALLENGE_NOT_FOUND", "Ha pasado mucho tiempo. Elige tu llave de acceso otra vez."],
  ["PASSKEY_NOT_FOUND", "Esta llave de acceso ya no vale aquí. Entra con un código."],
  [
    "EMAIL_WAITS",
    "Este correo espera un cambio de cuenta. Mientras tanto puedes comprar sin entrar.",
  ],
  ["TOO_MANY_CODES", "Ya te hemos enviado varios códigos. Espera una hora para pedir otro."],
]);

const explain = (error: { readonly code?: string | undefined; readonly status: number }) =>
  refusals.get(error.code ?? "") ??
  (error.status === 429
    ? "Demasiados intentos. Espera un minuto."
    : "No ha funcionado. Inténtalo de nuevo.");

interface StepProps {
  readonly label: string;
  readonly action: string;
  readonly schema: z.ZodType<string, string>;
  readonly input: Pick<
    React.ComponentProps<"input">,
    "autoComplete" | "inputMode" | "maxLength" | "type"
  >;
  readonly onDone: (value: string) => Promise<void>;
}

/** One question at a time: the mailbox, then the code. */
function Step({ label, action, schema, input, onDone }: StepProps) {
  const form = useForm({
    defaultValues: { value: "" },
    validators: { onSubmit: z.object({ value: schema }) },
    onSubmit: ({ value: { value } }) => onDone(value.trim()),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="value">
        {(field) => (
          <div className="space-y-2">
            <Label htmlFor={field.name}>{label}</Label>
            <Input
              {...input}
              id={field.name}
              name={field.name}
              autoFocus
              value={field.state.value}
              aria-invalid={field.state.meta.errors.length > 0}
              aria-describedby={`${field.name}-error`}
              onBlur={field.handleBlur}
              onChange={(event) => field.handleChange(event.target.value)}
            />
            <p id={`${field.name}-error`} role="alert" className="text-destructive">
              {field.state.meta.errors[0]?.message}
            </p>
          </div>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {action}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}

interface PageProps {
  readonly title: string;
  readonly children: React.ReactNode;
}

function Page({ title, children }: PageProps) {
  return (
    <div className="mx-auto mt-10 w-full max-w-md space-y-6 p-6">
      <h1 className="text-center text-3xl font-bold">{title}</h1>
      {children}
    </div>
  );
}

interface SignInFormProps {
  readonly buttons: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly isLastUsed: boolean;
  }>;
  /** The provider that this person came back from, and that waits for one Sign-in Code. */
  readonly joining: string | undefined;
}

/** Comes back to this page if the provider does not run the mailbox. */
const through = (provider: string) => ({
  provider,
  callbackURL: "/",
  errorCallbackURL: `/login?provider=${provider}`,
});

const openProvider = async (provider: string) => {
  const { error } = await authClient.signIn.social(through(provider));
  if (error) {
    toast.error(explain(error));
  }
};

/** The browser says this for a person who closed its window, or who left the page. */
const isChangeOfMind = (code: string | undefined) =>
  code === undefined || code === "AUTH_CANCELLED" || code.startsWith("ERROR_");

/**
 * Puts the passkeys of this device in the list that the browser opens under the email field.
 * A person without one sees no difference.
 */
function usePasskeyInField(onEnter: () => Promise<void>) {
  const offer = useEffectEvent(async function offerOnce(): Promise<void> {
    const { error } = await authClient.signIn.passkey({ autoFill: true });
    if (!error) {
      await onEnter();
      return;
    }
    const code = "code" in error ? error.code : undefined;
    if (isChangeOfMind(code)) {
      return;
    }
    toast.error(explain({ code, status: error.status }));
    // The browser gives each offer once, so a second try needs a new one.
    await offerOnce();
  });

  useEffect(() => {
    void offer();
  }, []);
}

interface OfferPasskeyProps {
  readonly onDone: () => Promise<void>;
}

/**
 * Asks once, after a code.
 *
 * A browser makes a passkey on its own only after a sign-in with a saved password, and an Account
 * has none.
 */
function OfferPasskey({ onDone }: OfferPasskeyProps) {
  const save = async () => {
    const { error } = await authClient.passkey.addPasskey();
    if (error) {
      toast.error("No se ha guardado. Puedes intentarlo otra vez.");
      return;
    }
    await onDone();
  };

  return (
    <div className="space-y-4">
      <p>
        Ya estás dentro. La próxima vez puedes entrar sin código, con tu huella, tu cara o el PIN de
        este dispositivo.
      </p>
      <Button className="w-full" onClick={() => void save()}>
        Guardar una llave de acceso
      </Button>
      <Button variant="link" onClick={() => void onDone()}>
        Ahora no
      </Button>
    </div>
  );
}

const canSavePasskey = async () =>
  "PublicKeyCredential" in globalThis &&
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();

export default function SignInForm({ buttons, joining }: SignInFormProps) {
  const navigate = useNavigate({ from: "/login" });
  const [email, setEmail] = useState<string>();
  const [isIn, setIsIn] = useState(false);
  const leave = () => navigate({ to: "/" });

  usePasskeyInField(leave);

  const askForCode = async (to: string) => {
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: to, type: "sign-in" });
    if (error) {
      toast.error(explain(error));
      return;
    }
    setEmail(to);
  };

  const enter = async (otp: string) => {
    const { error } = await authClient.signIn.emailOtp({ email: email ?? "", otp });
    if (error) {
      toast.error(explain(error));
      return;
    }
    // The person just proved the mailbox, so the provider can join now.
    if (joining !== undefined && !(await authClient.linkSocial(through(joining))).error) {
      return;
    }
    if (await canSavePasskey()) {
      setIsIn(true);
      return;
    }
    await leave();
  };

  const waiting = buttons.find(({ id }) => id === joining);

  if (isIn) {
    return (
      <Page title="Entra más rápido">
        <OfferPasskey onDone={leave} />
      </Page>
    );
  }

  return (
    <Page title="Entrar">
      {email === undefined ? (
        <>
          {waiting && (
            <p>
              Para entrar con {waiting.title}, comprueba tu correo con un código. Solo te lo pedimos
              esta vez.
            </p>
          )}
          <Step
            key="email"
            label="Correo electrónico"
            action="Enviarme un código"
            schema={z.string().trim().pipe(z.email("Escribe un correo electrónico"))}
            input={{ type: "email", autoComplete: "username webauthn" }}
            onDone={askForCode}
          />
          {!waiting &&
            buttons.map(({ id, title, isLastUsed }) => (
              <Button
                key={id}
                variant="outline"
                className="w-full"
                onClick={() => void openProvider(id)}
              >
                Continuar con {title}
                {isLastUsed && " (la última vez)"}
              </Button>
            ))}
        </>
      ) : (
        <>
          <p>Hemos enviado un código a {email}.</p>
          <Step
            key="code"
            label="Código"
            action="Entrar"
            schema={z
              .string()
              .trim()
              .regex(/^\d{6}$/, "Son seis cifras")}
            input={{ autoComplete: "one-time-code", inputMode: "numeric", maxLength: 6 }}
            onDone={enter}
          />
          <Button variant="link" onClick={() => setEmail(undefined)}>
            Cambiar el correo
          </Button>
        </>
      )}
    </Page>
  );
}
