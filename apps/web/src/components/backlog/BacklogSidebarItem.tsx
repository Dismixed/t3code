import { useAtomValue } from "@effect/atom-react";
import type { BacklogSummary } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ListTodoIcon } from "lucide-react";
import { useEffect } from "react";

import { getClientSettings } from "../../hooks/useSettings";
import { useEnvironmentQuery } from "../../state/query";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { hasDesktopNotifications } from "../../threadNotifications";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem } from "../ui/sidebar";
import { backlogEnvironment, backlogHostsAtom } from "./state";

// A reminder is announced once per app session, and only while it is fresh: one that fired
// while the app was closed shows on the page and the badge instead.
const announced = new Set<string>();
const ANNOUNCE_WINDOW_MS = 10 * 60 * 1000;

function announce(item: BacklogSummary, title: string, open: () => void) {
  if (announced.has(item.id)) return;
  announced.add(item.id);
  const firedAt = Date.parse(item.remindedAt ?? "");
  if (!(Date.now() - firedAt < ANNOUNCE_WINDOW_MS)) return;
  if (
    !hasDesktopNotifications(getClientSettings().notificationMode) ||
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  )
    return;
  try {
    const notification = new Notification(title, { body: item.title, silent: true });
    notification.addEventListener("click", () => {
      notification.close();
      window.focus();
      void window.desktopBridge?.revealWindow().catch(() => undefined);
      open();
    });
  } catch {
    // Some browsers expose Notification but reject desktop presentation.
  }
}

export function BacklogSidebarItem({ onNavigate }: { readonly onNavigate: () => void }) {
  const gt = useGT();
  const navigate = useNavigate();
  const hosts = useAtomValue(backlogHostsAtom);
  const primary = usePrimaryEnvironmentId();
  const environmentId =
    hosts.find((host) => host.environmentId === primary)?.environmentId ??
    hosts[0]?.environmentId ??
    null;
  const attention = useEnvironmentQuery(
    environmentId === null ? null : backlogEnvironment.reminders({ environmentId, input: {} }),
  ).data;
  const count = attention?.length ?? 0;
  const reminderTitle = gt`Task reminder`;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- shows desktop notifications, an external system
  useEffect(() => {
    for (const item of attention ?? []) {
      if (item.remindedAt === null) continue;
      announce(item, reminderTitle, () => {
        void navigate({ to: "/tasks", search: { task: item.id } });
      });
    }
  }, [attention, navigate, reminderTitle]);

  if (environmentId === null) return null;
  const label = count > 0 ? gt`Tasks, ${{ count }} need attention` : gt`Tasks`;
  return (
    <SidebarMenuItem className="shrink-0">
      <SharedTooltipTrigger
        render={
          <SidebarMenuButton
            aria-label={label}
            size="icon"
            onClick={() => {
              onNavigate();
              void navigate({ to: "/tasks", search: {} });
            }}
          >
            <ListTodoIcon />
            {count > 0 ? (
              <span
                aria-hidden
                className="absolute right-1 top-1 size-2 rounded-full bg-warning ring-2 ring-sidebar"
              />
            ) : null}
          </SidebarMenuButton>
        }
        label={label}
      />
    </SidebarMenuItem>
  );
}
