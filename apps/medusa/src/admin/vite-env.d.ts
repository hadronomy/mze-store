/** Vite gives the address of a picture. Its own types for this live in a package that only Medusa has. */
declare module "*.svg" {
  const address: string;
  export default address;
}

declare module "*.png" {
  const address: string;
  export default address;
}

/** A style sheet has no value. Vite puts it in the page. */
declare module "*.css";
