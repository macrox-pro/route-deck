import { useEffect, useState } from "react";
import { loadAppIcon } from "@/utils/load-app-icon";
import { cx } from "@/utils/cx";

export function ProxyListIcon({
    installedPath,
    kind,
    size = "md",
}: {
    installedPath?: string;
    kind: string;
    /** md = list rows (32px); sm = compact Select triggers/items (20px). */
    size?: "sm" | "md";
}) {
    const [src, setSrc] = useState<string | null>(null);
    useEffect(() => {
        if (!installedPath) {
            setSrc(null);
            return;
        }
        let cancelled = false;
        void loadAppIcon(installedPath).then((next) => {
            if (!cancelled) {
                setSrc(next);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [installedPath]);

    const kindLabel = kind.toLowerCase() === "http" ? "HTTP" : "SOCKS5";
    const box = size === "sm" ? "size-5 text-[8px]" : "size-8 text-[10px]";
    const img = size === "sm" ? "size-5" : "size-8";

    return (
        <div
            data-icon
            className={cx(
                "flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-secondary font-semibold text-tertiary ring-1 ring-secondary",
                box,
            )}
        >
            {src ? <img src={src} alt="" className={img} /> : <span>{kindLabel === "HTTP" ? "HTTP" : "S5"}</span>}
        </div>
    );
}
