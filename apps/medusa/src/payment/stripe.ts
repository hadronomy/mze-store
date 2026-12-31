export const STRIPE_MODULE_ID = "stripe";

/**
 * Lets the provider register in development without a Stripe account. The Region
 * seed refers to the provider, so leaving it out would break the seed. Stripe
 * rejects this key on the first payment call, and signs no webhook with this secret.
 */
export const WITHOUT_STRIPE_ACCOUNT = {
  apiKey: "sk_test_no_account",
  webhookSecret: "whsec_no_account",
};

export const STRIPE_PAYMENT_PROVIDER_ID = "pp_stripe_stripe";
export const SYSTEM_PAYMENT_PROVIDER_ID = "pp_system_default";
