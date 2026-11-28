/**
 * Whether a catalog proxy can carry UDP for Protocol scope choices.
 * HTTP never has UDP. SOCKS5 needs health Available (UDP ASSOCIATE success).
 * Direct UDP limitation is unrelated and stays independent.
 */
export function proxyAllowsUDP(kind: string | undefined | null, health: string | undefined | null): boolean {
    if ((kind ?? "").toLowerCase() === "http") {
        return false;
    }
    return health === "Available";
}

/** Coerce Protocol scope to a value allowed by proxy UDP capability. */
export function coerceProtocolScope(scope: string | undefined | null, allowsUDP: boolean): string {
    const current = scope || "BOTH";
    if (allowsUDP) {
        return current;
    }
    if (current === "UDP" || current === "BOTH") {
        return "TCP";
    }
    return current;
}
