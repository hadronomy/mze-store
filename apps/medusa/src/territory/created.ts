/** The one thing that a create workflow made. Medusa types the result as a list of any length. */
export function onlyCreated<Entity>(result: ReadonlyArray<Entity>, name: string): Entity {
  const [created] = result;
  if (created === undefined) {
    throw new Error(`The workflow finished, but it created no ${name}.`);
  }
  return created;
}
