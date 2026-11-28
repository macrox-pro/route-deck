import { InlineAlert } from "@/components/application/page-layout/inline-alert";
import { capabilityHintCopy } from "@/components/application/capability-hint/capability-hint-copy";

export type CapabilityHintView = {
    id?: string | null;
    attrs?: { [key: string]: string | undefined } | null;
};

function hintKey(hint: CapabilityHintView, index: number): string {
    const attrs = hint.attrs ?? {};
    return `${hint.id ?? "unknown"}:${attrs.proxy_id ?? ""}:${attrs.profile_id ?? ""}:${index}`;
}

/**
 * Renders Go-derived capability hints. Copy comes from closed IDs only — no routing rules in TS.
 */
export function CapabilityHints({
    hints,
    className,
}: {
    hints: CapabilityHintView[] | null | undefined;
    className?: string;
}) {
    if (!hints || hints.length === 0) {
        return null;
    }
    const rendered = hints
        .map((hint, index) => {
            const copy = capabilityHintCopy(hint.id);
            if (!copy) {
                return null;
            }
            return (
                <InlineAlert key={hintKey(hint, index)} tone={copy.tone} title={copy.title} className={className}>
                    {copy.body}
                </InlineAlert>
            );
        })
        .filter(Boolean);
    if (rendered.length === 0) {
        return null;
    }
    return <div className="flex flex-col gap-3">{rendered}</div>;
}
