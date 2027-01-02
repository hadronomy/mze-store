import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Container, Heading, Tabs, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Activity } from "../../../components/access/activity";
import { Groups } from "../../../components/access/groups";
import { Programs } from "../../../components/access/programs";
import { LeaveGuard, SaveBar } from "../../../components/save-bar";
import { useAccessEditor } from "../../../lib/access";

const LABEL = "Access";
export const config = defineRouteConfig({ label: "Access" });
export const handle = { breadcrumb: () => LABEL };

const GROUPS = "groups";

/** Who can do what in the shop: the people by their groups, the programs by their keys, and what they did. */
function AccessPage(): ReactNode {
  const { editor, error } = useAccessEditor();
  const [search, setSearch] = useSearchParams();

  if (!editor) {
    return (
      <Container className="px-6 py-4">
        <Text size="small" className={error ? "text-ui-fg-error" : "text-ui-fg-subtle"}>
          {error?.message ?? "Loading…"}
        </Text>
      </Container>
    );
  }

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="@container overflow-clip p-0">
        <Tabs
          value={search.get("tab") ?? GROUPS}
          onValueChange={(tab) => setSearch(tab === GROUPS ? {} : { tab }, { replace: true })}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b px-6 py-4">
            <div>
              <Heading>{LABEL}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                Who can do what in the shop.
              </Text>
            </div>
            <Tabs.List>
              <Tabs.Trigger value={GROUPS}>Groups</Tabs.Trigger>
              <Tabs.Trigger value="programs">Programs</Tabs.Trigger>
              <Tabs.Trigger value="activity">Activity</Tabs.Trigger>
            </Tabs.List>
          </div>
          <Tabs.Content value={GROUPS}>
            <Groups editor={editor} />
          </Tabs.Content>
          <Tabs.Content value="programs">
            <Programs editor={editor} />
          </Tabs.Content>
          <Tabs.Content value="activity">
            <Activity editor={editor} />
          </Tabs.Content>
        </Tabs>
      </Container>
      {editor.changes.length > 0 && <SaveBar editor={editor} />}
      <LeaveGuard hasChanges={editor.changes.length > 0} />
    </div>
  );
}

export default AccessPage;
