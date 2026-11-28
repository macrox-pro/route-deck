/**
 * English capability-hint copy keyed by closed Go hint IDs (RD-081).
 * Go sends IDs + machine attrs only; this map owns user-visible strings for future i18n.
 */

export const CAPABILITY_HINT_IDS = [
    "proxy_unreachable",
    "proxy_auth_failed",
    "udp_limited",
    "http_udp",
    "direct_udp",
    "degraded_generic",
] as const;

export type CapabilityHintID = (typeof CAPABILITY_HINT_IDS)[number];

type HintCopy = {
    tone: "warning" | "info";
    title: string;
    body: string;
};

const COPY: Record<CapabilityHintID, HintCopy> = {
    proxy_unreachable: {
        tone: "warning",
        title: "Proxy unreachable",
        body: "A profile routes apps through a proxy RouteDeck cannot reach. Traffic will not fall back to Direct — start the VPN app or fix host and port.",
    },
    proxy_auth_failed: {
        tone: "warning",
        title: "Proxy authentication failed",
        body: "The proxy rejected the username or password. Update credentials in Proxies; RouteDeck will not rewrite rules to Direct.",
    },
    udp_limited: {
        tone: "warning",
        title: "UDP not available on this proxy",
        body: "TCP works, but SOCKS5 UDP associate failed. Apps that need UDP (or DNS via the tunnel) may hang or stay unprotected for UDP.",
    },
    http_udp: {
        tone: "warning",
        title: "HTTP proxy cannot carry UDP",
        body: "This profile asks for UDP through an HTTP CONNECT proxy. UDP is not protected on that path (blocked or direct per profile settings).",
    },
    direct_udp: {
        tone: "info",
        title: "Direct UDP accepted",
        body: "This profile allows UDP to go Direct. That UDP path is not protection.",
    },
    degraded_generic: {
        tone: "warning",
        title: "Protection is Degraded",
        body: "At least one protected app has a coverage gap. Check proxy health and profile protocol settings.",
    },
};

export function isCapabilityHintID(id: string | undefined | null): id is CapabilityHintID {
    return !!id && (CAPABILITY_HINT_IDS as readonly string[]).includes(id);
}

export function capabilityHintCopy(id: string | undefined | null): HintCopy | null {
    if (!isCapabilityHintID(id)) {
        return null;
    }
    return COPY[id];
}
