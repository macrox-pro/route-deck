import { useCallback, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { Events } from "@wailsio/runtime";
import {
    ChevronDown,
    Copy01,
    Dataflow01,
    Dataflow03,
    Globe01,
    InfoCircle,
    MinusCircle,
    Route,
    Rss01,
    SlashCircle01,
} from "@untitledui/icons";
import { DialogFooter } from "@/components/application/dialog-shell/dialog-footer";
import { DialogShell } from "@/components/application/dialog-shell/dialog-shell";
import { LoadingIndicator } from "@/components/application/loading-indicator/loading-indicator";
import { ProxyListIcon } from "@/components/application/proxy-list-icon/proxy-list-icon";
import { Table } from "@/components/application/table/table";
import { Button } from "@/components/base/buttons/button";
import { Checkbox } from "@/components/base/checkbox/checkbox";
import { Input } from "@/components/base/input/input";
import { Select } from "@/components/base/select/select";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { useSnapshot } from "@/hooks/use-snapshot";
import { cx } from "@/utils/cx";
import { appBundlePath } from "@/utils/app-bundle-path";
import { loadAppIcon } from "@/utils/load-app-icon";
import { matchProxyGuide } from "@/utils/match-proxy-guide";
import { proxyHealthLabel } from "@/utils/proxy-health-label";
import { coerceProtocolScope, proxyAllowsUDP } from "@/utils/proxy-udp-capability";
import {
    ApplicationsService,
    EditorDialogsService,
    ProfilesService,
    ProxiesService,
    SetupGuidesService,
} from "@bindings/github.com/macrox-pro/route-deck/internal/adapter/inbound/wails";
import type {
    ApplicationDTO,
    GuideDTO,
    HelperGroupDTO,
    PolicyDTO,
    ProcessIdentityDTO,
    ProxyDTO,
} from "@bindings/github.com/macrox-pro/route-deck/internal/adapter/inbound/wails";

type ActionKind = "" | "proxy" | "direct" | "block";

type ProcessDraft = {
    action: ActionKind;
    proxyId: string;
    protocolScope: string;
    udpLimitation: string;
};

const NONE_DRAFT = (): ProcessDraft => ({
    action: "",
    proxyId: "",
    protocolScope: "BOTH",
    udpLimitation: "Absent",
});

const ACTION_ITEMS: { id: string; label: string; icon: FC }[] = [
    { id: "none", label: "None", icon: MinusCircle },
    { id: "proxy", label: "Proxy", icon: Route },
    { id: "direct", label: "Direct", icon: Globe01 },
    { id: "block", label: "Block", icon: SlashCircle01 },
];

const PROTOCOL_ITEMS: { id: string; label: string; icon: FC }[] = [
    { id: "TCP", label: "TCP", icon: Dataflow01 },
    { id: "UDP", label: "UDP", icon: Rss01 },
    { id: "BOTH", label: "TCP+UDP", icon: Dataflow03 },
];

/**
 * Fixed column widths (table-layout: fixed) so expand/collapse does not reflow.
 * Action / Proxy / Protocol use matching Selects; Apply is icon-only when helpers diverge.
 */
const COL_APP = "w-[30%]";
const COL_ACTION = "w-[15%]";
const COL_PROXY = "w-[22%]";
const COL_PROTOCOL = "w-[15%]";
const COL_UDP = "w-[10%]";
const COL_APPLY = "w-[8%]";
/** Overrides Table size=sm cell padding for a denser policy grid. */
const CELL_COMPACT = "px-2.5! py-1.5! align-middle";
const ROW_COMPACT = "h-auto! min-h-0";
/** Nested helper rows: inset + quiet fill so they read as children, not peer apps. */
const ROW_HELPER =
    "h-auto! min-h-0 bg-secondary [&>td]:bg-secondary hover:bg-secondary_hover hover:[&>td]:bg-secondary_hover";
/** Stable thead height so labels/icons do not reflow the header row. */
const HEAD_COMPACT = "h-9! max-h-9! py-0! px-2.5! align-middle";
/** Compact Select trigger — shared height/typography for Action, Proxy, Protocol. */
const SELECT_COMPACT =
    "w-full min-w-0 [&>button]:h-8 [&>button]:max-h-8 [&>button]:w-full [&>button]:items-center [&>button]:overflow-hidden [&>button>span]:min-w-0 [&>button>span]:py-0! [&>button>span]:pl-2! [&>button>span]:pr-1.5! [&>button>span]:gap-1.5 [&>button_p]:truncate [&>button_p]:text-xs!";
/** Proxy dropdown wider than the narrow table cell trigger. */
const PROXY_POPOVER = "min-w-72 w-max max-w-80";

function draftFromPolicy(policy: PolicyDTO | undefined): ProcessDraft {
    if (!policy) {
        return NONE_DRAFT();
    }
    const action = (policy.action || "") as ActionKind;
    if (action !== "proxy" && action !== "direct" && action !== "block") {
        return NONE_DRAFT();
    }
    return {
        action,
        proxyId: policy.proxyId || "",
        protocolScope: policy.protocolScope || "BOTH",
        udpLimitation: policy.udpLimitation || "Absent",
    };
}

function policiesFromDrafts(drafts: Record<string, ProcessDraft>): PolicyDTO[] {
    const out: PolicyDTO[] = [];
    for (const [processId, draft] of Object.entries(drafts)) {
        if (!processId || !draft.action) {
            continue;
        }
        out.push({
            processId,
            action: draft.action,
            proxyId: draft.action === "proxy" ? draft.proxyId : "",
            protocolScope: draft.action === "proxy" ? draft.protocolScope || "BOTH" : "",
            udpLimitation: draft.udpLimitation || "Absent",
        });
    }
    return out;
}

function draftsFromPolicies(policies: PolicyDTO[]): Record<string, ProcessDraft> {
    const drafts: Record<string, ProcessDraft> = {};
    for (const policy of policies ?? []) {
        if (!policy.processId || drafts[policy.processId]) {
            continue;
        }
        drafts[policy.processId] = draftFromPolicy(policy);
    }
    return drafts;
}

type AppRowState = {
    app: ApplicationDTO;
    main?: ProcessIdentityDTO;
    /** All catalog process ids for the app main bundle (for sibling clear). */
    mainProcessIds: string[];
    groups: HelperGroupDTO[];
    iconPath?: string;
};

function firstConfiguredDraft(
    drafts: Record<string, ProcessDraft>,
    processIds: string[],
): ProcessDraft | undefined {
    for (const processId of processIds) {
        const draft = drafts[processId];
        if (draft?.action) {
            return draft;
        }
    }
    return undefined;
}

/** Remap stored policies onto UI representatives so badges and controls match (ADR-0019). */
function normalizeDraftsToRows(
    raw: Record<string, ProcessDraft>,
    rows: AppRowState[],
): Record<string, ProcessDraft> {
    const normalized: Record<string, ProcessDraft> = {};

    for (const row of rows) {
        if (row.main) {
            const ids = row.mainProcessIds.length > 0 ? row.mainProcessIds : [row.main.id];
            const found = firstConfiguredDraft(raw, ids);
            if (found) {
                normalized[row.main.id] = { ...found };
            }
        }
        for (const group of row.groups) {
            const ids = group.processIds ?? [];
            const representative = ids[0];
            if (!representative) {
                continue;
            }
            const found = firstConfiguredDraft(raw, ids);
            if (found) {
                normalized[representative] = { ...found };
            }
        }
    }

    return normalized;
}

function clearSiblingDrafts(
    prev: Record<string, ProcessDraft>,
    processIds: string[],
    keepId: string,
    nextDraft: ProcessDraft | null,
): Record<string, ProcessDraft> {
    const out: Record<string, ProcessDraft> = { ...prev };
    for (const id of processIds) {
        delete out[id];
    }
    if (nextDraft?.action) {
        out[keepId] = nextDraft;
    }
    return out;
}

function actionSummary(draft: ProcessDraft, proxies: ProxyDTO[]): string {
    if (!draft.action) {
        return "None";
    }
    if (draft.action === "proxy") {
        const proxy = proxies.find((row) => row.id === draft.proxyId);
        return proxy ? `Proxy · ${proxy.name || proxy.id}` : "Proxy";
    }
    if (draft.action === "direct") {
        return "Direct";
    }
    if (draft.action === "block") {
        return "Block";
    }
    return draft.action;
}

/** Comparable policy snapshot so None vs Proxy-with-fields does not false-match. */
function draftSignature(draft: ProcessDraft): string {
    if (!draft.action) {
        return "none";
    }
    if (draft.action !== "proxy") {
        return draft.action;
    }
    return [
        "proxy",
        draft.proxyId || "",
        draft.protocolScope || "BOTH",
        draft.udpLimitation || "Absent",
    ].join("|");
}

function helpersDivergeFromMain(
    row: AppRowState,
    drafts: Record<string, ProcessDraft>,
    mainDraft: ProcessDraft,
): boolean {
    if (!row.main || row.groups.length === 0) {
        return false;
    }
    const mainSig = draftSignature(mainDraft);
    for (const group of row.groups) {
        const processId = group.processIds?.[0];
        if (!processId) {
            continue;
        }
        if (draftSignature(drafts[processId] ?? NONE_DRAFT()) !== mainSig) {
            return true;
        }
    }
    return false;
}

function draftWithCoercedProtocol(
    draft: ProcessDraft,
    proxies: ProxyDTO[],
    healthByID: Map<string, string>,
): ProcessDraft {
    if (draft.action !== "proxy") {
        return draft;
    }
    const proxy = proxies.find((row) => row.id === draft.proxyId);
    const allowsUDP = proxyAllowsUDP(proxy?.kind, healthByID.get(draft.proxyId));
    const protocolScope = coerceProtocolScope(draft.protocolScope, allowsUDP);
    if (protocolScope === (draft.protocolScope || "BOTH")) {
        return draft;
    }
    return { ...draft, protocolScope };
}

function coerceDraftsForProxyUDP(
    drafts: Record<string, ProcessDraft>,
    proxies: ProxyDTO[],
    healthByID: Map<string, string>,
): Record<string, ProcessDraft> {
    let changed = false;
    const next: Record<string, ProcessDraft> = { ...drafts };
    for (const [processId, draft] of Object.entries(drafts)) {
        const coerced = draftWithCoercedProtocol(draft, proxies, healthByID);
        if (coerced !== draft) {
            next[processId] = coerced;
            changed = true;
        }
    }
    return changed ? next : drafts;
}

function useAppIcon(path: string | undefined) {
    const [src, setSrc] = useState<string | null>(null);
    useEffect(() => {
        if (!path) {
            setSrc(null);
            return;
        }
        let cancelled = false;
        void loadAppIcon(path).then((next) => {
            if (!cancelled) {
                setSrc(next);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [path]);
    return src;
}

function AppIconSlot({ path, size = "md" }: { path: string | undefined; size?: "sm" | "md" }) {
    const icon = useAppIcon(path);
    const box = size === "sm" ? "size-5" : "size-6";
    return (
        <div
            className={cx(
                "flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary ring-1 ring-secondary",
                box,
            )}
        >
            {icon ? <img src={icon} alt="" className={box} /> : null}
        </div>
    );
}

function ReservedEmpty({ className }: { className: string }) {
    return (
        <div className={`flex items-center ${className}`}>
            <span className="text-tertiary">—</span>
        </div>
    );
}

function ActionCell({
    draft,
    onChange,
}: {
    draft: ProcessDraft;
    onChange: (patch: Partial<ProcessDraft>) => void;
}) {
    const selected = ACTION_ITEMS.find((item) => item.id === (draft.action || "none"));
    return (
        <div className="flex min-w-0 items-center">
            <Select
                className={SELECT_COMPACT}
                size="sm"
                aria-label="Action"
                icon={selected?.icon}
                selectedKey={draft.action || "none"}
                onSelectionChange={(key) => {
                    const value = key == null ? "none" : String(key);
                    onChange({ action: (value === "none" ? "" : value) as ActionKind });
                }}
                items={ACTION_ITEMS}
            >
                {(item) => {
                    const action = ACTION_ITEMS.find((row) => row.id === item.id);
                    return <Select.Item id={item.id} label={item.label} icon={action?.icon} />;
                }}
            </Select>
        </div>
    );
}

function ProxyCell({
    draft,
    proxies,
    guides,
    healthByID,
    onChange,
}: {
    draft: ProcessDraft;
    proxies: ProxyDTO[];
    guides: GuideDTO[];
    healthByID: Map<string, string>;
    onChange: (patch: Partial<ProcessDraft>) => void;
}) {
    if (draft.action !== "proxy") {
        return <ReservedEmpty className="w-full" />;
    }
    const selectedProxy = proxies.find((row) => row.id === draft.proxyId);
    const selectedMatch = selectedProxy
        ? matchProxyGuide(selectedProxy.host, selectedProxy.port, selectedProxy.kind, guides)
        : null;
    const selectedLabel = selectedProxy ? selectedProxy.name || selectedProxy.id : "";
    const triggerIcon: ReactNode = (
        <ProxyListIcon
            size="sm"
            installedPath={selectedMatch?.installedPath}
            kind={selectedMatch?.kindFallback || selectedProxy?.kind || "socks5"}
        />
    );
    const proxyItems = proxies.map((proxy) => ({
        id: proxy.id,
        label: proxy.name || proxy.id,
        supportingText: proxyHealthLabel(healthByID.get(proxy.id)),
    }));
    return (
        <div className="flex min-w-0 items-center gap-1.5">
            <Select
                className={SELECT_COMPACT}
                size="sm"
                aria-label={selectedLabel ? `Proxy ${selectedLabel}` : "Proxy"}
                placeholder="Select proxy…"
                icon={draft.proxyId ? triggerIcon : undefined}
                showSupportingTextInTrigger={false}
                popoverClassName={PROXY_POPOVER}
                selectedKey={draft.proxyId || null}
                onSelectionChange={(key) => onChange({ proxyId: key == null ? "" : String(key) })}
                items={proxyItems}
            >
                {(item) => {
                    const proxy = proxies.find((row) => row.id === item.id);
                    const match = matchProxyGuide(
                        proxy?.host || "127.0.0.1",
                        proxy?.port || 0,
                        proxy?.kind || "socks5",
                        guides,
                    );
                    return (
                        <Select.Item
                            id={item.id}
                            label={item.label}
                            supportingText={item.supportingText}
                            icon={
                                <ProxyListIcon
                                    size="sm"
                                    installedPath={match.installedPath}
                                    kind={match.kindFallback || proxy?.kind || "socks5"}
                                />
                            }
                        />
                    );
                }}
            </Select>
        </div>
    );
}

function ProtocolCell({
    draft,
    allowsUDP,
    onChange,
}: {
    draft: ProcessDraft;
    allowsUDP: boolean;
    onChange: (patch: Partial<ProcessDraft>) => void;
}) {
    if (draft.action !== "proxy") {
        return <ReservedEmpty className="w-full" />;
    }
    const selectedKey = coerceProtocolScope(draft.protocolScope, allowsUDP);
    const selected = PROTOCOL_ITEMS.find((item) => item.id === selectedKey);
    return (
        <div className="flex min-w-0 items-center">
            <Select
                className={SELECT_COMPACT}
                size="sm"
                aria-label="Protocol scope"
                icon={selected?.icon}
                selectedKey={selectedKey}
                onSelectionChange={(key) => {
                    const raw = key == null ? "BOTH" : String(key);
                    onChange({ protocolScope: coerceProtocolScope(raw, allowsUDP) });
                }}
                items={PROTOCOL_ITEMS}
            >
                {(item) => {
                    const protocol = PROTOCOL_ITEMS.find((row) => row.id === item.id);
                    return (
                        <Select.Item
                            id={item.id}
                            label={item.label}
                            icon={protocol?.icon}
                            isDisabled={!allowsUDP && item.id !== "TCP"}
                        />
                    );
                }}
            </Select>
        </div>
    );
}

function UdpLimitationCell({
    draft,
    onChange,
}: {
    draft: ProcessDraft;
    onChange: (patch: Partial<ProcessDraft>) => void;
}) {
    if (draft.action !== "proxy") {
        return <ReservedEmpty className="w-full justify-center" />;
    }
    return (
        <div className="flex items-center justify-center">
            <Tooltip title="When on, UDP for this app is written as Direct.">
                <Checkbox
                    size="sm"
                    aria-label="Direct UDP"
                    isSelected={draft.udpLimitation === "DirectUDP"}
                    onChange={(isSelected) => onChange({ udpLimitation: isSelected ? "DirectUDP" : "Absent" })}
                />
            </Tooltip>
        </div>
    );
}

function ApplyToHelpersCell({
    visible,
    onApply,
}: {
    visible: boolean;
    onApply?: () => void;
}) {
    return (
        <Table.Cell className={cx(CELL_COMPACT, COL_APPLY)}>
            <div className="flex items-center justify-center">
                {visible && onApply ? (
                    <Tooltip title="Apply to helpers">
                        <Button
                            color="tertiary"
                            size="xs"
                            aria-label="Apply to helpers"
                            iconLeading={Copy01}
                            onClick={onApply}
                        />
                    </Tooltip>
                ) : (
                    <span className="inline-flex size-7" aria-hidden />
                )}
            </div>
        </Table.Cell>
    );
}

function PolicyCells({
    draft,
    proxies,
    guides,
    healthByID,
    onChange,
    applyToHelpers,
}: {
    draft: ProcessDraft;
    proxies: ProxyDTO[];
    guides: GuideDTO[];
    healthByID: Map<string, string>;
    onChange: (patch: Partial<ProcessDraft>) => void;
    applyToHelpers?: { visible: boolean; onApply: () => void };
}) {
    const proxy = proxies.find((row) => row.id === draft.proxyId);
    const allowsUDP = proxyAllowsUDP(proxy?.kind, healthByID.get(draft.proxyId));
    return (
        <>
            <Table.Cell className={cx(CELL_COMPACT, COL_ACTION)}>
                <ActionCell draft={draft} onChange={onChange} />
            </Table.Cell>
            <Table.Cell className={cx(CELL_COMPACT, COL_PROXY)}>
                <ProxyCell
                    draft={draft}
                    proxies={proxies}
                    guides={guides}
                    healthByID={healthByID}
                    onChange={onChange}
                />
            </Table.Cell>
            <Table.Cell className={cx(CELL_COMPACT, COL_PROTOCOL)}>
                <ProtocolCell draft={draft} allowsUDP={allowsUDP} onChange={onChange} />
            </Table.Cell>
            <Table.Cell className={cx(CELL_COMPACT, COL_UDP)}>
                <UdpLimitationCell draft={draft} onChange={onChange} />
            </Table.Cell>
            <ApplyToHelpersCell visible={!!applyToHelpers?.visible} onApply={applyToHelpers?.onApply} />
        </>
    );
}

function EmptyPolicyCells() {
    return (
        <>
            <Table.Cell className={cx(CELL_COMPACT, COL_ACTION)}>
                <ReservedEmpty className="w-full" />
            </Table.Cell>
            <Table.Cell className={cx(CELL_COMPACT, COL_PROXY)}>
                <ReservedEmpty className="w-full" />
            </Table.Cell>
            <Table.Cell className={cx(CELL_COMPACT, COL_PROTOCOL)}>
                <ReservedEmpty className="w-full" />
            </Table.Cell>
            <Table.Cell className={cx(CELL_COMPACT, COL_UDP)}>
                <ReservedEmpty className="w-full" />
            </Table.Cell>
            <ApplyToHelpersCell visible={false} />
        </>
    );
}

export function ProfileEditorDialog() {
    const { id = "" } = useParams();
    const { data: snapshot } = useSnapshot();
    const [name, setName] = useState("");
    const [baselineName, setBaselineName] = useState("");
    const [drafts, setDrafts] = useState<Record<string, ProcessDraft>>({});
    const [baselineDrafts, setBaselineDrafts] = useState<Record<string, ProcessDraft>>({});
    const [proxies, setProxies] = useState<ProxyDTO[]>([]);
    const [guides, setGuides] = useState<GuideDTO[]>([]);
    const [rows, setRows] = useState<AppRowState[]>([]);
    const [search, setSearch] = useState("");
    const [configuredOnly, setConfiguredOnly] = useState(false);
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const nameRef = useRef<HTMLInputElement>(null);

    const healthByID = useMemo(() => {
        const map = new Map<string, string>();
        for (const proxy of snapshot?.proxies ?? []) {
            map.set(proxy.id, proxy.health);
        }
        return map;
    }, [snapshot?.proxies]);

    const dirty = useMemo(() => {
        if (name !== baselineName) {
            return true;
        }
        return JSON.stringify(drafts) !== JSON.stringify(baselineDrafts);
    }, [baselineDrafts, baselineName, drafts, name]);

    useEffect(() => {
        void EditorDialogsService.SetDirty("profile", dirty);
    }, [dirty]);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            setLoaded(false);
            setError(null);
            try {
                const [proxyRows, guideRows, applicationRows, processRows, profiles] = await Promise.all([
                    ProxiesService.List(),
                    SetupGuidesService.List(false),
                    ApplicationsService.List(),
                    ApplicationsService.ListProcessIdentities(),
                    id ? ProfilesService.List() : Promise.resolve([]),
                ]);
                if (cancelled) {
                    return;
                }
                setProxies(proxyRows);
                setGuides(guideRows);
                const groupResults = await Promise.all(
                    applicationRows.map(async (app) => {
                        try {
                            return await ApplicationsService.ListHelperGroups(app.id);
                        } catch {
                            return [] as HelperGroupDTO[];
                        }
                    }),
                );
                if (cancelled) {
                    return;
                }
                const nextRows: AppRowState[] = applicationRows.map((app, index) => {
                    const processes = processRows.filter((process) => process.applicationId === app.id);
                    const mains = processes.filter((process) => process.bundleId === app.bundleId);
                    const mainProcessIds = [...mains].map((p) => p.id).sort((a, b) => a.localeCompare(b));
                    const main = mains.length
                        ? [...mains].sort((a, b) => a.id.localeCompare(b.id))[0]
                        : undefined;
                    const groups = (groupResults[index] ?? []).filter((group) => group.bundleId !== app.bundleId);
                    return {
                        app,
                        main,
                        mainProcessIds,
                        groups,
                        iconPath: appBundlePath(main?.path) || appBundlePath(processes[0]?.path),
                    };
                });
                setRows(nextRows);
                if (id) {
                    const profile = profiles.find((row) => row.id === id);
                    if (!profile) {
                        setError("Profile not found.");
                        setLoaded(true);
                        return;
                    }
                    const rawDrafts = draftsFromPolicies(profile.policies ?? []);
                    const nextDrafts = normalizeDraftsToRows(rawDrafts, nextRows);
                    setName(profile.name);
                    setBaselineName(profile.name);
                    setDrafts(nextDrafts);
                    setBaselineDrafts(nextDrafts);
                    void EditorDialogsService.SetTitle(
                        "profile",
                        profile.name ? `Edit Profile — ${profile.name}` : "Edit Profile",
                    );
                } else {
                    setName("");
                    setBaselineName("");
                    setDrafts({});
                    setBaselineDrafts({});
                    void EditorDialogsService.SetTitle("profile", "New Profile");
                }
                setLoaded(true);
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : String(err));
                    setLoaded(true);
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [id]);

    useEffect(() => {
        if (loaded) {
            nameRef.current?.focus();
        }
    }, [loaded]);

    const configuredCount = useMemo(() => {
        let count = 0;
        for (const row of rows) {
            const mainDraft = row.main ? drafts[row.main.id] : undefined;
            const helperConfigured = row.groups.some((group) => {
                const processId = group.processIds?.[0];
                return processId ? !!drafts[processId]?.action : false;
            });
            if (mainDraft?.action || helperConfigured) {
                count += 1;
            }
        }
        return count;
    }, [drafts, rows]);

    const visibleRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return rows.filter((row) => {
            if (q) {
                const hay = `${row.app.displayName} ${row.app.bundleId}`.toLowerCase();
                if (!hay.includes(q)) {
                    return false;
                }
            }
            if (!configuredOnly) {
                return true;
            }
            const mainDraft = row.main ? drafts[row.main.id] : undefined;
            const helperConfigured = row.groups.some((group) => {
                const processId = group.processIds?.[0];
                return processId ? !!drafts[processId]?.action : false;
            });
            return !!(mainDraft?.action || helperConfigured);
        });
    }, [configuredOnly, drafts, rows, search]);

    const siblingIdsFor = (processId: string): string[] => {
        for (const row of rows) {
            if (row.main?.id === processId || row.mainProcessIds.includes(processId)) {
                return row.mainProcessIds.length > 0 ? row.mainProcessIds : [processId];
            }
            for (const group of row.groups) {
                const ids = group.processIds ?? [];
                if (ids.includes(processId)) {
                    return ids;
                }
            }
        }
        return [processId];
    };

    const onDraftChange = (processId: string, patch: Partial<ProcessDraft>) => {
        setDrafts((prev) => {
            const current = prev[processId] ?? NONE_DRAFT();
            const merged = { ...current, ...patch };
            const next = draftWithCoercedProtocol(merged, proxies, healthByID);
            const siblings = siblingIdsFor(processId);
            if (!next.action) {
                return clearSiblingDrafts(prev, siblings, processId, null);
            }
            return clearSiblingDrafts(prev, siblings, processId, next);
        });
    };

    // When proxy health/kind facts change, coerce Protocol on main and helpers.
    // Do not touch baseline: if the saved profile had UDP/BOTH and we force TCP, Save stays enabled.
    useEffect(() => {
        if (!loaded) {
            return;
        }
        setDrafts((prev) => coerceDraftsForProxyUDP(prev, proxies, healthByID));
    }, [healthByID, loaded, proxies]);

    const onApplyToHelpers = (row: AppRowState) => {
        if (!row.main || row.groups.length === 0) {
            return;
        }
        const source = draftWithCoercedProtocol(drafts[row.main.id] ?? NONE_DRAFT(), proxies, healthByID);
        setDrafts((prev) => {
            let next = { ...prev };
            for (const group of row.groups) {
                const ids = group.processIds ?? [];
                const processId = ids[0];
                if (!processId) {
                    continue;
                }
                if (!source.action) {
                    next = clearSiblingDrafts(next, ids, processId, null);
                    continue;
                }
                const applied = draftWithCoercedProtocol(
                    {
                        action: source.action,
                        proxyId: source.proxyId,
                        protocolScope: source.protocolScope,
                        udpLimitation: source.udpLimitation,
                    },
                    proxies,
                    healthByID,
                );
                next = clearSiblingDrafts(next, ids, processId, applied);
            }
            return next;
        });
    };

    const onCancel = useCallback(() => {
        void EditorDialogsService.RequestClose("profile");
    }, []);

    const onSave = useCallback(async (forQuit = false) => {
        if (!name.trim()) {
            const msg = "Profile name is required.";
            setError(msg);
            if (forQuit) {
                await EditorDialogsService.AckSaveForQuit("profile", msg);
            }
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await ProfilesService.Save({
                id,
                name: name.trim(),
                policies: policiesFromDrafts(drafts),
            });
            await EditorDialogsService.SetDirty("profile", false);
            if (forQuit) {
                await EditorDialogsService.AckSaveForQuit("profile", "");
            } else {
                await EditorDialogsService.Close("profile");
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            setError(msg);
            if (forQuit) {
                await EditorDialogsService.AckSaveForQuit("profile", msg);
            }
        } finally {
            setBusy(false);
        }
    }, [drafts, id, name]);

    useEffect(() => {
        return Events.On("editors.save_for_quit", () => {
            if (!dirty) {
                return;
            }
            void onSave(true);
        });
    }, [dirty, onSave]);

    const saveDisabled = !loaded || !name.trim() || !dirty || busy;

    return (
        <DialogShell
            bodyClassName="pt-0"
            footer={
                <DialogFooter
                    onCancel={onCancel}
                    onSave={() => void onSave()}
                    saveDisabled={saveDisabled}
                    saveLoading={busy}
                />
            }
        >
            {!loaded ? (
                <div className="flex min-h-64 items-center justify-center pt-6">
                    <LoadingIndicator label="Loading profile…" />
                </div>
            ) : (
            <div className="flex flex-col">
                {error && (
                    <div className="mx-0 mt-6 rounded-lg bg-error-primary px-4 py-3 text-sm text-error-primary ring-1 ring-error_subtle" role="alert">
                        {error}
                    </div>
                )}
                <div className="sticky top-0 z-20 -mx-6 flex flex-col gap-4 border-b border-secondary bg-primary px-6 pt-6 pb-4">
                    <Input
                        ref={nameRef}
                        label="Profile name"
                        value={name}
                        placeholder="Work"
                        onChange={setName}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                        <Input
                            className="min-w-48 flex-1"
                            aria-label="Search applications"
                            placeholder="Search applications"
                            value={search}
                            onChange={setSearch}
                        />
                        <Checkbox label="Configured only" isSelected={configuredOnly} onChange={setConfiguredOnly} />
                        <p className="text-sm text-tertiary">
                            {configuredCount} of {rows.length}
                        </p>
                    </div>
                </div>
                {rows.length === 0 ? (
                    <p className="pt-5 text-sm text-tertiary">
                        No applications yet. Add one on the Applications screen.
                    </p>
                ) : (
                    <div className="pt-5">
                    <div className="overflow-x-auto rounded-lg ring-1 ring-secondary">
                        <Table aria-label="Profile applications" size="sm" className="table-fixed w-full min-w-[820px]">
                            <Table.Header className="h-9!">
                                <Table.Head id="app" isRowHeader label="App" className={cx(COL_APP, HEAD_COMPACT)} />
                                <Table.Head id="action" label="Action" className={cx(COL_ACTION, HEAD_COMPACT)} />
                                <Table.Head id="proxy" label="Proxy" className={cx(COL_PROXY, HEAD_COMPACT)} />
                                <Table.Head id="protocol" label="Protocol" className={cx(COL_PROTOCOL, HEAD_COMPACT)} />
                                <Table.Head id="udp" label="Direct UDP" className={cx(COL_UDP, HEAD_COMPACT, "text-center")} />
                                <Table.Head id="apply" label=" " className={cx(COL_APPLY, HEAD_COMPACT)} />
                            </Table.Header>
                            <Table.Body>
                                {visibleRows.flatMap((row) => {
                                    const mainDraft = row.main ? (drafts[row.main.id] ?? NONE_DRAFT()) : NONE_DRAFT();
                                    const isOpen = !!expanded[row.app.id];
                                    const canApplyHelpers = helpersDivergeFromMain(row, drafts, mainDraft);
                                    const helperSummary =
                                        row.groups.length > 0
                                            ? `Helpers · ${row.groups.length} group${row.groups.length === 1 ? "" : "s"} · ${actionSummary(mainDraft, proxies)}`
                                            : null;
                                    const out = [
                                        <Table.Row key={row.app.id} id={row.app.id} className={ROW_COMPACT}>
                                            <Table.Cell className={cx(CELL_COMPACT, COL_APP)}>
                                                <div className="flex min-w-0 items-center gap-1.5">
                                                    {helperSummary ? (
                                                        <Tooltip title={helperSummary}>
                                                            <Button
                                                                color="tertiary"
                                                                size="xs"
                                                                aria-expanded={isOpen}
                                                                aria-label={isOpen ? `Collapse ${helperSummary}` : `Expand ${helperSummary}`}
                                                                iconLeading={
                                                                    <ChevronDown
                                                                        data-icon
                                                                        aria-hidden="true"
                                                                        className={cx(
                                                                            "size-3.5 stroke-[2.25px] transition duration-100 ease-linear",
                                                                            !isOpen && "-rotate-90",
                                                                        )}
                                                                    />
                                                                }
                                                                onClick={() =>
                                                                    setExpanded((prev) => ({
                                                                        ...prev,
                                                                        [row.app.id]: !prev[row.app.id],
                                                                    }))
                                                                }
                                                            />
                                                        </Tooltip>
                                                    ) : (
                                                        <span className="inline-flex size-7 shrink-0" aria-hidden />
                                                    )}
                                                    <AppIconSlot path={row.iconPath} />
                                                    <div className="flex min-w-0 flex-1 items-center gap-1">
                                                        <p className="min-w-0 truncate text-sm font-semibold text-primary">
                                                            {row.app.displayName}
                                                        </p>
                                                        <Tooltip
                                                            placement="right"
                                                            title={row.app.displayName}
                                                            description={
                                                                <span className="flex flex-col gap-0.5">
                                                                    {row.app.bundleId &&
                                                                    row.app.bundleId !== row.app.displayName ? (
                                                                        <span>{row.app.bundleId}</span>
                                                                    ) : null}
                                                                    {row.main ? (
                                                                        row.main.executableName &&
                                                                        row.main.executableName !== row.app.displayName &&
                                                                        row.main.executableName !== row.app.bundleId ? (
                                                                            <span>{row.main.executableName}</span>
                                                                        ) : null
                                                                    ) : (
                                                                        <span>No main process in catalog</span>
                                                                    )}
                                                                    {helperSummary ? <span>{helperSummary}</span> : null}
                                                                </span>
                                                            }
                                                        >
                                                            <Button
                                                                color="tertiary"
                                                                size="xs"
                                                                className="size-6 shrink-0 p-0"
                                                                aria-label={`App details for ${row.app.displayName}`}
                                                                iconLeading={InfoCircle}
                                                            />
                                                        </Tooltip>
                                                    </div>
                                                </div>
                                            </Table.Cell>
                                            {row.main ? (
                                                <PolicyCells
                                                    draft={mainDraft}
                                                    proxies={proxies}
                                                    guides={guides}
                                                    healthByID={healthByID}
                                                    onChange={(patch) => onDraftChange(row.main!.id, patch)}
                                                    applyToHelpers={{
                                                        visible: canApplyHelpers,
                                                        onApply: () => onApplyToHelpers(row),
                                                    }}
                                                />
                                            ) : (
                                                <EmptyPolicyCells />
                                            )}
                                        </Table.Row>,
                                    ];
                                    if (isOpen && row.groups.length > 0) {
                                        for (const group of row.groups) {
                                            const processId = group.processIds?.[0] || "";
                                            const draft = processId
                                                ? (drafts[processId] ?? NONE_DRAFT())
                                                : NONE_DRAFT();
                                            const count = group.executableNames?.length || 1;
                                            const helperName = group.displayName || group.bundleId;
                                            const helperExecs = [...new Set((group.executableNames ?? []).filter(Boolean))].filter(
                                                (name) => name !== helperName && name !== group.bundleId,
                                            );
                                            const helperDetailLines = [
                                                group.bundleId && group.bundleId !== helperName ? group.bundleId : null,
                                                count === 1 ? "1 process" : `${count} processes`,
                                                helperExecs.length > 0 ? helperExecs.join(", ") : null,
                                                group.isUpdater ? "Updater" : null,
                                                group.sameDeveloper ? "Same developer" : null,
                                            ].filter((line): line is string => !!line);
                                            out.push(
                                                <Table.Row
                                                    key={`${row.app.id}:${group.bundleId}`}
                                                    id={`${row.app.id}:${group.bundleId}`}
                                                    className={ROW_HELPER}
                                                >
                                                    <Table.Cell className={cx(CELL_COMPACT, COL_APP)}>
                                                        <div className="flex min-w-0 items-center gap-1.5 pl-9">
                                                            <AppIconSlot
                                                                size="sm"
                                                                path={appBundlePath(group.representative?.path)}
                                                            />
                                                            <p className="min-w-0 truncate text-xs font-medium text-primary">
                                                                {helperName}
                                                            </p>
                                                            <Tooltip
                                                                placement="right"
                                                                title={helperName}
                                                                description={
                                                                    helperDetailLines.length > 0 ? (
                                                                        <span className="flex flex-col gap-0.5">
                                                                            {helperDetailLines.map((line) => (
                                                                                <span key={line}>{line}</span>
                                                                            ))}
                                                                        </span>
                                                                    ) : undefined
                                                                }
                                                            >
                                                                <Button
                                                                    color="tertiary"
                                                                    size="xs"
                                                                    className="size-6 shrink-0 p-0"
                                                                    aria-label={`Helper details for ${helperName}`}
                                                                    iconLeading={InfoCircle}
                                                                />
                                                            </Tooltip>
                                                        </div>
                                                    </Table.Cell>
                                                    {processId ? (
                                                        <PolicyCells
                                                            draft={draft}
                                                            proxies={proxies}
                                                            guides={guides}
                                                            healthByID={healthByID}
                                                            onChange={(patch) => onDraftChange(processId, patch)}
                                                        />
                                                    ) : (
                                                        <>
                                                            <Table.Cell className={cx(CELL_COMPACT, COL_ACTION)}>
                                                                <p className="text-xs text-tertiary">Confirm helpers first</p>
                                                            </Table.Cell>
                                                            <Table.Cell className={cx(CELL_COMPACT, COL_PROXY)}>
                                                                <ReservedEmpty className="w-full" />
                                                            </Table.Cell>
                                                            <Table.Cell className={cx(CELL_COMPACT, COL_PROTOCOL)}>
                                                                <ReservedEmpty className="w-full" />
                                                            </Table.Cell>
                                                            <Table.Cell className={cx(CELL_COMPACT, COL_UDP)}>
                                                                <ReservedEmpty className="w-full" />
                                                            </Table.Cell>
                                                            <ApplyToHelpersCell visible={false} />
                                                        </>
                                                    )}
                                                </Table.Row>,
                                            );
                                        }
                                    }
                                    return out;
                                })}
                            </Table.Body>
                        </Table>
                    </div>
                    </div>
                )}
            </div>
            )}
        </DialogShell>
    );
}
