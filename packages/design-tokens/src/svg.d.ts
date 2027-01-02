declare module "*.svg" {
  /** The text of the file. */
  const svg: string;
  export default svg;
}

declare module "*.svg?png=480" {
  /** The drawing as a PNG of that width, in base64. */
  const png: string;
  export default png;
}
