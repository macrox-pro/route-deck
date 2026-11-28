/** Closed English labels for ProxyHealth wire tokens (tokens themselves are unchanged). */
const LABELS: Record<string, string> = {
    Unknown: "Unknown",
    Checking: "Checking…",
    Available: "Healthy",
    Unavailable: "Unreachable",
    AuthenticationFailed: "Auth failed",
    TCPAvailableUDPUnavailable: "TCP OK, UDP unavailable",
};

/** Locked user-facing tooltips for ProxyHealth wire tokens (RD-078). */
const DESCRIPTIONS: Record<string, string> = {
    Available: "This proxy can carry traffic.",
    Unavailable:
        "RouteDeck could not reach this proxy. Check that the VPN app is running and the host and port are correct.",
    AuthenticationFailed: "The proxy rejected the username or password.",
    Checking: "RouteDeck is checking whether this proxy can carry traffic.",
    TCPAvailableUDPUnavailable:
        "TCP works through this proxy, but UDP does not. Apps that need UDP may not be protected.",
    Unknown: "Proxy health is not known yet. Use Recheck health or wait for the next automatic check.",
};

export function proxyHealthLabel(health: string | undefined | null): string {
    if (!health) {
        return LABELS.Unknown;
    }
    return LABELS[health] ?? health;
}

/** User-facing explanation for a ProxyHealth wire token (hover title). */
export function proxyHealthDescription(health: string | undefined | null): string {
    if (!health) {
        return DESCRIPTIONS.Unknown;
    }
    return DESCRIPTIONS[health] ?? DESCRIPTIONS.Unknown;
}
