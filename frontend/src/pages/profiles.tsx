import { useCallback, useEffect, useState } from "react";
import { Events } from "@wailsio/runtime";
import { Bookmark, Copy01, Edit01, Shield01, Trash01 } from "@untitledui/icons";
import { CapabilityHints } from "@/components/application/capability-hint/capability-hints";
import { InlineAlert } from "@/components/application/page-layout/inline-alert";
import { ListPanel, ListRow } from "@/components/application/page-layout/list-panel";
import { PageHeader } from "@/components/application/page-layout/page-header";
import { PageShell } from "@/components/application/page-layout/page-shell";
import { ScreenState } from "@/components/application/page-layout/screen-state";
import { ProfileListMeta } from "@/components/application/profile-list-meta/profile-list-meta";
import { Button } from "@/components/base/buttons/button";
import { Tooltip } from "@/components/base/tooltip/tooltip";
import { useSnapshot } from "@/hooks/use-snapshot";
import {
    ApplicationsService,
    EditorDialogsService,
    ProfilesService,
    SettingsService,
} from "@bindings/github.com/macrox-pro/route-deck/internal/adapter/inbound/wails";
import type {
    ApplicationDTO,
    ProcessIdentityDTO,
    ProfileDTO,
} from "@bindings/github.com/macrox-pro/route-deck/internal/adapter/inbound/wails";

const LIST_REFRESH_EVENTS = ["catalog.changed", "proxy.health.changed", "protection.state.changed"] as const;

export function ProfilesPage() {
    const { data: snapshot } = useSnapshot();
    const [profiles, setProfiles] = useState<ProfileDTO[]>([]);
    const [processes, setProcesses] = useState<ProcessIdentityDTO[]>([]);
    const [applications, setApplications] = useState<ApplicationDTO[]>([]);
    const [desiredID, setDesiredID] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busyID, setBusyID] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    const reload = useCallback(async () => {
        setError(null);
        try {
            const [profileRows, processRows, settings, apps] = await Promise.all([
                ProfilesService.List(),
                ApplicationsService.ListProcessIdentities(),
                SettingsService.Get(),
                ApplicationsService.List(),
            ]);
            setProfiles(profileRows);
            setProcesses(processRows);
            setApplications(apps ?? []);
            setDesiredID(settings.desiredSet ? settings.desiredId : "");
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void reload();
    }, [reload]);

    useEffect(() => {
        const unsubs = LIST_REFRESH_EVENTS.map((name) =>
            Events.On(name, () => {
                void reload();
            }),
        );
        return () => {
            for (const unsub of unsubs) {
                unsub();
            }
        };
    }, [reload]);

    const withBusy = async (id: string, fn: () => Promise<unknown>) => {
        setBusyID(id);
        setError(null);
        try {
            await fn();
            await reload();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusyID(null);
        }
    };

    return (
        <PageShell>
            <PageHeader
                title="Profiles"
                description="Decide which apps use a proxy, go direct, or are blocked."
                actions={
                    !loading && profiles.length > 0 ? (
                        <Button color="primary" size="md" onClick={() => void EditorDialogsService.OpenProfile("")}>
                            New profile
                        </Button>
                    ) : undefined
                }
            />

            {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}

            {loading && profiles.length === 0 ? (
                <ScreenState state="loading" title="Loading profiles…" />
            ) : profiles.length === 0 ? (
                <ScreenState
                    state="empty"
                    icon={Shield01}
                    title="No profiles yet"
                    description="Create one, set it as Desired, then Apply on the Dashboard."
                    actions={
                        <>
                            <Button color="primary" size="md" onClick={() => void EditorDialogsService.OpenProfile("")}>
                                New profile
                            </Button>
                            {applications.length === 0 ? (
                                <Button color="secondary" size="md" href="/applications">
                                    Add applications
                                </Button>
                            ) : null}
                        </>
                    }
                />
            ) : (
                <ListPanel>
                    {profiles.map((profile) => {
                        const isDesired = desiredID === profile.id;
                        const isApplied = !!snapshot?.appliedConfirmed && snapshot.appliedId === profile.id;
                        const rowBusy = busyID === profile.id;
                        return (
                            <div key={profile.id} className="flex flex-col gap-2">
                                <ListRow
                                    title={
                                        <ProfileListMeta
                                            name={profile.name}
                                            policies={profile.policies ?? []}
                                            processes={processes}
                                            applications={applications}
                                            isDesired={isDesired}
                                            isApplied={isApplied}
                                        />
                                    }
                                    actions={
                                        <Tooltip title={isDesired ? "Desired" : "Set desired"}>
                                            <Button
                                                color="tertiary"
                                                size="sm"
                                                iconLeading={Bookmark}
                                                aria-label={isDesired ? "Desired" : "Set desired"}
                                                isLoading={rowBusy}
                                                isDisabled={isDesired || busyID !== null}
                                                onClick={() => void withBusy(profile.id, () => ProfilesService.SetDesired(profile.id))}
                                            />
                                        </Tooltip>
                                    }
                                    menu={[
                                        {
                                            id: "edit",
                                            label: "Edit",
                                            icon: Edit01,
                                            isDisabled: busyID !== null,
                                            onAction: () => void EditorDialogsService.OpenProfile(profile.id),
                                        },
                                        {
                                            id: "duplicate",
                                            label: "Duplicate",
                                            icon: Copy01,
                                            isDisabled: busyID !== null,
                                            onAction: () =>
                                                void withBusy(profile.id, () => ProfilesService.Copy(profile.id, `${profile.name} copy`)),
                                        },
                                        {
                                            id: "delete",
                                            label: "Delete",
                                            icon: Trash01,
                                            destructive: true,
                                            isDisabled: busyID !== null,
                                            onAction: () => void withBusy(profile.id, () => ProfilesService.Delete(profile.id)),
                                        },
                                    ]}
                                />
                                <CapabilityHints hints={profile.hints} className="mx-3 mb-2" />
                            </div>
                        );
                    })}
                </ListPanel>
            )}
        </PageShell>
    );
}
