// `mze dev` loads this into the Storefront before anything else. Google publishes the
// addresses of its sign-in in one document, so the document of the stand-in brings
// the browser and the server to it. A deployment never loads this file.
const real = "https://accounts.google.com/";
const { fetch } = globalThis;

globalThis.fetch = (input, options) => {
  const url = String(input.url ?? input);

  return url.startsWith(real)
    ? fetch(new URL(url.slice(real.length), process.env.GOOGLE_STAND_IN), options)
    : fetch(input, options);
};
