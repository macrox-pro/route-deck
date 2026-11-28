import { Edit01, Key01, Trash01 } from "@untitledui/icons";
import { ListRow } from "@/components/application/page-layout/list-panel";
import { ProxyHealthBadge } from "@/components/application/proxy-health-badge/proxy-health-badge";
import { ProxyListIcon } from "@/components/application/proxy-list-icon/proxy-list-icon";
import { EditorDialogsService } from "@bindings/github.com/macrox-pro/route-deck/internal/adapter/inbound/wails";

export type ProxyListRowProps = {
    id: string;
    name: string;
    kind: string;
    host: string;
    port: number;
    health?: string | null;
    hasPassword: boolean;
    installedPath?: string;
    /** True while any proxy row action on the page is in flight. */
    actionsLocked: boolean;
    /** True while this row's mutation is in flight. */
    isBusy: boolean;
    onClearPassword: () => void;
    onDelete: () => void;
};

/** Shared proxy catalog row for Dashboard and Proxies (icon, meta, health, dots menu). */
export function ProxyListRow({
    id,
    name,
    kind,
    host,
    port,
    health,
    hasPassword,
    installedPath,
    actionsLocked,
    isBusy,
    onClearPassword,
    onDelete,
}: ProxyListRowProps) {
    const kindLabel = kind || "socks5";
    return (
        <ListRow
            leading={<ProxyListIcon installedPath={installedPath} kind={kindLabel} />}
            title={name || id}
            meta={
                <span className="font-mono text-xs">
                    {kindLabel}://{host}:{port}
                    {hasPassword ? " · password set" : " · no password"}
                </span>
            }
            status={<ProxyHealthBadge health={health} />}
            menu={[
                {
                    id: "edit",
                    label: "Edit",
                    icon: Edit01,
                    isDisabled: actionsLocked,
                    onAction: () => void EditorDialogsService.OpenProxy(id, ""),
                },
                ...(hasPassword
                    ? [
                          {
                              id: "clear-password",
                              label: "Clear password",
                              icon: Key01,
                              isDisabled: actionsLocked,
                              onAction: onClearPassword,
                          },
                      ]
                    : []),
                {
                    id: "delete",
                    label: "Delete",
                    icon: Trash01,
                    destructive: true,
                    isDisabled: actionsLocked || isBusy,
                    onAction: onDelete,
                },
            ]}
        />
    );
}
