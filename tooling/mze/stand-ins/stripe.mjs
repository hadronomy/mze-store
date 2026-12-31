// `mze dev` loads this into Medusa before anything else. It sends the requests
// for Stripe to the local stand-in, because the Stripe provider of Medusa has no
// option for another host. Nothing else loads it, so a deployment always reaches
// the real Stripe.
import http from "node:http";
import https from "node:https";

const { hostname, port } = new URL(process.env.STRIPE_STAND_IN);
const { request } = https;

https.request = (options, ...rest) =>
  options.host === "api.stripe.com"
    ? http.request(Object.assign({}, options, { host: hostname, port, agent: undefined }), ...rest)
    : request(options, ...rest);
