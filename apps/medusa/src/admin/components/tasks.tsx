import { Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { Section } from "./section";

export interface Task {
  readonly title: string;
  readonly why: string;
  readonly action?: ReactNode;
}

/** What only a person can do, with the button that starts it. It shows nothing when there is nothing to do. */
export const Tasks = ({ title, tasks }: { title: string; tasks: ReadonlyArray<Task> }): ReactNode =>
  tasks.length === 0 ? null : (
    <Section title={title}>
      <ul className="divide-y">
        {tasks.map(({ title: task, why, action }) => (
          <li
            key={task}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-4 md:flex-nowrap"
          >
            <div className="flex min-w-0 gap-3">
              <span
                aria-hidden
                className="bg-ui-tag-orange-icon mt-[5px] size-2.5 shrink-0 rounded-[3px]"
              />
              <div>
                <Text size="small" weight="plus">
                  {task}
                </Text>
                <Text size="small" className="text-ui-fg-subtle text-pretty">
                  {why}
                </Text>
              </div>
            </div>
            {action && <div className="shrink-0 max-md:pl-[22px]">{action}</div>}
          </li>
        ))}
      </ul>
    </Section>
  );
