import type { FC, ReactNode, Ref, RefAttributes } from "react";
import { isValidElement } from "react";
import { ChevronDown } from "@untitledui/icons";
import type { SelectProps as AriaSelectProps } from "react-aria-components";
import { Button as AriaButton, ListBox as AriaListBox, Select as AriaSelect, SelectValue as AriaSelectValue } from "react-aria-components";
import { Avatar } from "@/components/base/avatar/avatar";
import { HintText } from "@/components/base/input/hint-text";
import { Label } from "@/components/base/input/label";
import { cx } from "@/utils/cx";
import { isReactComponent } from "@/utils/is-react-component";
import { ComboBox } from "./combobox";
import { Popover } from "./popover";
import { SelectItem } from "./select-item";
import { type CommonProps, SelectContext, type SelectItemType, sizes } from "./select-shared";

export { SelectContext, sizes, type CommonProps, type SelectItemType } from "./select-shared";

export interface SelectProps extends Omit<AriaSelectProps<SelectItemType>, "children" | "items">, RefAttributes<HTMLDivElement>, CommonProps {
    /** The options to render in the dropdown. When `children` is a function it is called once per item to render it. */
    items?: SelectItemType[];
    /** Additional classes merged onto the dropdown popover. */
    popoverClassName?: string;
    /** Leading icon shown in the trigger, used as a fallback when the selected item has no icon of its own. Accepts a component reference or a rendered element. */
    icon?: FC | ReactNode;
    /** When false, supporting text is list-only and omitted from the closed trigger (default true). */
    showSupportingTextInTrigger?: boolean;
    /** The dropdown contents: either `Select.Item` elements, or a render function called with each entry of `items`. */
    children: ReactNode | ((item: SelectItemType) => ReactNode);
}

interface SelectValueProps {
    /** Whether the dropdown is open, which keeps the trigger in its focused ring style. */
    isOpen: boolean;
    /** Controls the trigger's padding, text size, and icon size. */
    size: "sm" | "md" | "lg";
    /** Whether the trigger is focused, which draws the brand focus ring. */
    isFocused: boolean;
    /** Whether the trigger is dimmed and rejects pointer interaction. */
    isDisabled: boolean;
    /** Whether the select is invalid, which draws the error ring in place of the default and focus rings. */
    isInvalid: boolean;
    /** Text shown in the trigger while no item is selected. */
    placeholder?: string;
    /** Ref to the trigger button element. */
    ref?: Ref<HTMLButtonElement>;
    /** Leading icon shown in the trigger when the selected item has no icon of its own. */
    icon?: FC | ReactNode;
    /** When false, omit supporting text from the closed trigger. */
    showSupportingTextInTrigger?: boolean;
}

const SelectValue = ({
    isOpen,
    isFocused,
    isDisabled,
    isInvalid,
    size,
    placeholder,
    icon,
    showSupportingTextInTrigger = true,
    ref,
}: SelectValueProps) => {
    return (
        <AriaButton
            ref={ref}
            className={cx(
                "relative flex w-full min-w-0 cursor-pointer items-center rounded-lg bg-primary shadow-xs ring-1 ring-primary outline-hidden transition duration-100 ease-linear ring-inset",
                (isFocused || isOpen) && "ring-2 ring-brand",
                isDisabled && "cursor-not-allowed opacity-50",
                isInvalid && "ring-error_subtle",
                isInvalid && (isFocused || isOpen) && "ring-2 ring-error",
            )}
        >
            <AriaSelectValue<SelectItemType>
                className={(state) =>
                    cx(
                        "flex h-max w-full min-w-0 items-center justify-start text-left align-middle",

                        sizes[size].root,

                        // With icon
                        (state.selectedItems[0]?.icon || state.selectedItems[0]?.avatarUrl || icon) && sizes[size].withIcon,

                        // Icon styles
                        "*:data-icon:shrink-0 *:data-icon:text-fg-quaternary",
                    )
                }
            >
                {(state) => {
                    const selectedItem = state.selectedItems[0];
                    const Icon = selectedItem?.icon || icon;

                    return (
                        <>
                            {selectedItem?.avatarUrl ? (
                                <Avatar size="xs" src={selectedItem.avatarUrl} alt={selectedItem.label} className={cx(size === "sm" && "size-5")} />
                            ) : isReactComponent(Icon) ? (
                                <Icon data-icon aria-hidden="true" />
                            ) : isValidElement(Icon) ? (
                                Icon
                            ) : null}

                            {selectedItem ? (
                                <section className={cx("flex min-w-0 flex-1 flex-col justify-center", sizes[size].textContainer)}>
                                    <p className={cx("truncate font-medium text-primary", sizes[size].text)}>{selectedItem?.label}</p>
                                    {showSupportingTextInTrigger && selectedItem?.supportingText ? (
                                        <p className={cx("truncate text-tertiary", sizes[size].text)}>{selectedItem.supportingText}</p>
                                    ) : null}
                                </section>
                            ) : (
                                <p className={cx("min-w-0 flex-1 truncate text-placeholder", sizes[size].text)}>{placeholder}</p>
                            )}

                            <ChevronDown
                                aria-hidden="true"
                                className={cx("ml-auto shrink-0 text-fg-quaternary", size === "lg" ? "size-5" : "size-4 stroke-[2.25px]")}
                            />
                        </>
                    );
                }}
            </AriaSelectValue>
        </AriaButton>
    );
};

const Select = ({
    placeholder = "Select",
    icon,
    size = "md",
    children,
    items,
    label,
    hint,
    tooltip,
    hideRequiredIndicator,
    showSupportingTextInTrigger = true,
    popoverClassName,
    className,
    ...rest
}: SelectProps) => {
    return (
        <SelectContext.Provider value={{ size }}>
            <AriaSelect {...rest} className={(state) => cx("flex flex-col gap-1.5", typeof className === "function" ? className(state) : className)}>
                {(state) => (
                    <>
                        {label && (
                            <Label isRequired={hideRequiredIndicator ? false : state.isRequired} isInvalid={state.isInvalid} tooltip={tooltip}>
                                {label}
                            </Label>
                        )}

                        <SelectValue
                            {...state}
                            {...{ size, placeholder }}
                            icon={icon}
                            showSupportingTextInTrigger={showSupportingTextInTrigger}
                        />

                        <Popover size={size} className={popoverClassName}>
                            <AriaListBox items={items} className="size-full outline-hidden">
                                {children}
                            </AriaListBox>
                        </Popover>

                        {hint && (
                            <HintText isInvalid={state.isInvalid} className={cx(size === "sm" && "text-xs")}>
                                {hint}
                            </HintText>
                        )}
                    </>
                )}
            </AriaSelect>
        </SelectContext.Provider>
    );
};

const _Select = Select as typeof Select & {
    ComboBox: typeof ComboBox;
    Item: typeof SelectItem;
};
_Select.ComboBox = ComboBox;
_Select.Item = SelectItem;

export { _Select as Select };
