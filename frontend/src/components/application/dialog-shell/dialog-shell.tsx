import type { ReactNode } from "react";
import { cx } from "@/utils/cx";

export function DialogShell({
    children,
    footer,
    bodyClassName,
}: {
    children: ReactNode;
    footer: ReactNode;
    /** Optional override for the scroll body (default px-6 pt-6 pb-5 under native title bar). */
    bodyClassName?: string;
}) {
    return (
        <div className="flex h-dvh min-h-0 flex-col bg-primary text-primary">
            <div className={cx("min-h-0 flex-1 overflow-y-auto px-6 pt-6 pb-5", bodyClassName)}>{children}</div>
            {footer}
        </div>
    );
}
