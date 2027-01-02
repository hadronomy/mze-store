import { ComputerDesktop, Phone } from "@medusajs/icons";
import { Button, Text } from "@medusajs/ui";
import type { ReactNode } from "react";
import type { Device } from "../../../api/admin/customers/[id]/account/types";
import type { useHelp } from "../../lib/account";
import { formatDateInside } from "../../lib/format";
import { Only } from "../only";
import { Group } from "./group";
import { Line } from "./line";

interface DevicesProps {
  readonly devices: ReadonlyArray<Device>;
  readonly help: ReturnType<typeof useHelp>;
}

const nameOf = ({ browser, system }: Device) =>
  browser && system ? `${browser} on ${system}` : (browser ?? system ?? "An unknown browser");

/** Where the Account is open at this moment, the last used first. */
export const Devices = ({ devices, help }: DevicesProps): ReactNode => (
  <Group title="Open on">
    {devices.length === 0 && (
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        No device. The next visit needs a way in.
      </Text>
    )}
    {devices.map((device) => (
      <Line
        key={device.id}
        icon={device.is_phone ? <Phone /> : <ComputerDesktop />}
        name={nameOf(device)}
        detail={`Used ${formatDateInside(device.used_at)}`}
        action={
          <Only can="customers.devices">
            <Button
              size="small"
              variant="transparent"
              className="text-ui-fg-subtle -mr-2"
              aria-label={`Close ${nameOf(device)}`}
              disabled={help.isPending}
              onClick={() =>
                help.mutate({
                  path: `devices/${device.id}`,
                  done: `${nameOf(device)} is closed.`,
                })
              }
            >
              Close
            </Button>
          </Only>
        }
      />
    ))}
  </Group>
);
