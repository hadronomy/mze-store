/** One line of the save bar. */
export interface Change {
  readonly what: string;
  readonly before?: string;
  readonly after: string;
}
