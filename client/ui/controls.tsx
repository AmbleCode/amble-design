import { useContext, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Icon } from "@amble/plugin/client/react-native";
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { t } from "../i18n";
import type { StudioStyles } from "./styles";
import { CONTROL, SPACE } from "./tokens";
import { ViewportMenuContext, menuMaxHeight } from "./menu-surface";
import { useFocusVisible } from "./focus-visible";
import { useUi } from "./ui-context";

const SELECTED = { selected: true } as const;
const NOT_SELECTED = { selected: false } as const;
const GLYPH_ICONS: Record<string, string> = {
  "\u270e": "Pencil",
  "\u25a5": "Columns3",
  "\u25ad": "Monitor",
  "\u2913": "Download",
  "\u2193": "Download",
};

interface InteractionState {
  pressed: boolean;
  hovered?: boolean;
  focused?: boolean;
}

/** React Native Web supplies hover/focus; native keeps its own press feedback. */
function useInteraction() {
  const { styles, platform, compact, touch } = useUi();
  const { focusVisible, focusProps } = useFocusVisible();
  const style =
    (base: StyleProp<ViewStyle>, disabled = false, primary = false, selected = false) =>
    ({ pressed, hovered, focused }: InteractionState): StyleProp<ViewStyle> => [
      base,
      compact || touch ? styles.compactTarget : null,
      !disabled && platform === "web" && hovered
        ? primary
          ? styles.primaryHover
          : selected
            ? styles.selectionHover
            : styles.controlHover
        : null,
      !disabled && pressed
        ? primary
          ? styles.primaryPressed
          : selected
            ? styles.selectionPressed
            : styles.controlPressed
        : null,
      !disabled && platform === "web" && focused && focusVisible ? styles.focusRing : null,
      disabled ? styles.disabled : null,
    ];
  return Object.assign(style, { focusProps });
}

function buttonStyle(styles: StudioStyles, variant: "default" | "primary" | "ghost" | "toolbar") {
  if (variant === "primary") return styles.primary;
  if (variant === "ghost") return styles.ghost;
  if (variant === "toolbar") return styles.toolbarButton;
  return styles.button;
}

function buttonTextStyle(
  styles: StudioStyles,
  variant: "default" | "primary" | "ghost" | "toolbar",
  pressed: boolean,
) {
  if (variant === "primary") return styles.primaryText;
  if (variant === "ghost") return styles.ghostText;
  if (variant !== "toolbar") return styles.buttonText;
  return pressed ? styles.toolbarTextPressed : styles.toolbarText;
}

/** Existing labels and toolbar selection semantics are shared by every presentation. */
export function Button({
  label,
  onPress,
  disabled,
  variant = "default",
  accessibilityLabel,
  glyph,
  pressed,
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  variant?: "default" | "primary" | "ghost" | "toolbar";
  accessibilityLabel?: string;
  glyph?: string;
  pressed?: boolean;
}) {
  const { styles } = useUi();
  const interaction = useInteraction();
  const toolbar = variant === "toolbar";
  const textStyle = buttonTextStyle(styles, variant, Boolean(pressed));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={toolbar ? (pressed ? SELECTED : NOT_SELECTED) : undefined}
      disabled={disabled}
      onPress={onPress}
      {...interaction.focusProps}
      style={interaction(
        [buttonStyle(styles, variant), toolbar && pressed ? styles.toolbarPressed : null],
        disabled,
        variant === "primary",
        toolbar && Boolean(pressed),
      )}
    >
      {glyph && GLYPH_ICONS[glyph] ? (
        <Icon
          name={GLYPH_ICONS[glyph]}
          size={14}
          color={toolbar && pressed ? textStyle.color : styles.toolbarText.color}
        />
      ) : glyph ? (
        <Text style={textStyle}>{glyph}</Text>
      ) : null}
      <Text style={textStyle}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress(): void;
}) {
  const { styles } = useUi();
  const interaction = useInteraction();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      {...interaction.focusProps}
      style={interaction([styles.chip, active ? styles.chipActive : null])}
    >
      <Text style={active ? styles.chipTextActive : styles.chipText}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<Value extends string>({
  value,
  options,
  onChange,
}: {
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange(value: Value): void;
}) {
  const { styles } = useUi();
  const interaction = useInteraction();
  return (
    <View style={styles.segmented}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            {...interaction.focusProps}
            style={interaction([styles.segment, active ? styles.segmentActive : null])}
          >
            <Text style={active ? [styles.buttonText, styles.selectedText] : styles.notice}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field(props: TextInputProps) {
  const { styles, theme, platform, compact, touch } = useUi();
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  return (
    <TextInput
      placeholderTextColor={theme.colors.foregroundMuted}
      {...props}
      onPointerEnter={(event) => {
        if (platform === "web") setHovered(true);
        props.onPointerEnter?.(event);
      }}
      onPointerLeave={(event) => {
        if (platform === "web") setHovered(false);
        props.onPointerLeave?.(event);
      }}
      onFocus={(event) => {
        setFocused(true);
        props.onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        props.onBlur?.(event);
      }}
      style={[
        styles.field,
        compact || touch ? styles.compactTarget : null,
        hovered && platform === "web" && props.editable !== false ? styles.controlHover : null,
        props.style,
        props.editable === false ? styles.disabled : null,
        focused && platform === "web" ? styles.focusRing : null,
      ]}
    />
  );
}

export interface MenuEntry {
  id: string;
  label: string;
  hint?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress(): void;
}

/** The oversized dismissal backdrop retains the existing toolbar stacking contract. */
export function Menu({
  label,
  entries,
  align = "left",
  disabled,
  glyph,
  tone = "default",
}: {
  label: string;
  entries: readonly MenuEntry[];
  align?: "left" | "right";
  disabled?: boolean;
  glyph?: string;
  tone?: "default" | "toolbar";
}) {
  const { styles } = useUi();
  const interaction = useInteraction();
  const [open, setOpen] = useState(false);
  const viewportMenus = useContext(ViewportMenuContext);
  const { platform } = useUi();
  const anchor = useRef<View | null>(null);
  const [bounds, setBounds] = useState<{ left: number; right: number; bottom: number } | null>(
    null,
  );
  const fixed = viewportMenus && platform === "web" && bounds !== null;
  const { height: windowHeight } = useWindowDimensions();
  // The popover scrolls inside this height so a long menu never runs past the window.
  const maxHeight = menuMaxHeight(windowHeight, bounds?.bottom ?? null);
  const viewportWidth = (globalThis as unknown as { innerWidth?: number }).innerWidth ?? 1280;
  const popover = useRef<View | null>(null);
  // An ancestor with a transform or filter becomes the containing block for `position: fixed`,
  // which shifts the menu away from its button. Measure where it landed and shift it back.
  const [shift, setShift] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    if (!open || !fixed || !bounds) {
      setShift((current) => (current.x === 0 && current.y === 0 ? current : { x: 0, y: 0 }));
      return;
    }
    const node = popover.current as unknown as {
      getBoundingClientRect?(): { left: number; right: number; top: number };
    } | null;
    const rect = node?.getBoundingClientRect?.();
    if (!rect) return;
    const wantedX = align === "right" ? bounds.right - (rect.right - rect.left) : bounds.left;
    setShift((current) => {
      const x = Math.round(current.x + wantedX - rect.left);
      const y = Math.round(current.y + bounds.bottom - rect.top);
      return Math.abs(x - current.x) < 1 && Math.abs(y - current.y) < 1 ? current : { x, y };
    });
  }, [open, fixed, bounds, align]);
  const position = fixed
    ? ({
        position: "fixed",
        top: bounds.bottom + shift.y,
        ...(align === "right"
          ? { right: Math.max(8, viewportWidth - bounds.right) - shift.x }
          : { left: bounds.left + shift.x }),
        maxWidth: viewportWidth - 16,
      } as unknown as ViewStyle)
    : align === "right"
      ? { right: 0 }
      : { left: 0 };
  return (
    <View ref={anchor} style={{ position: "relative", zIndex: open ? 30 : 1 }}>
      {open ? (
        <Pressable
          accessibilityLabel={t("common.closeMenu")}
          onPress={() => setOpen(false)}
          style={
            fixed
              ? ({
                  position: "fixed",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                } as unknown as ViewStyle)
              : { position: "absolute", top: -4000, left: -4000, right: -4000, bottom: -4000 }
          }
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        disabled={disabled}
        onPress={() => {
          const node = anchor.current as unknown as {
            getBoundingClientRect?(): { left: number; right: number; bottom: number };
          } | null;
          setBounds(platform === "web" ? (node?.getBoundingClientRect?.() ?? null) : null);
          setOpen((value) => !value);
        }}
        {...interaction.focusProps}
        style={interaction(tone === "toolbar" ? styles.toolbarButton : styles.button, disabled)}
      >
        {glyph && GLYPH_ICONS[glyph] ? (
          <Icon name={GLYPH_ICONS[glyph]} size={14} color={styles.toolbarText.color} />
        ) : glyph ? (
          <Text style={tone === "toolbar" ? styles.toolbarText : styles.buttonText}>{glyph}</Text>
        ) : null}
        <Text style={tone === "toolbar" ? styles.toolbarText : styles.buttonText}>{label}</Text>
        <Text style={styles.notice}>{"\u25be"}</Text>
      </Pressable>
      {open ? (
        <View ref={popover} style={[styles.popover, position]}>
          <ScrollView
            accessibilityRole="menu"
            keyboardShouldPersistTaps="handled"
            style={{ maxHeight: maxHeight - SPACE.sm * 2 - 2 }}
            contentContainerStyle={{ gap: 2 }}
          >
            {entries.map((entry) => (
              <Pressable
                key={entry.id}
                accessibilityRole="menuitem"
                accessibilityLabel={entry.label}
                accessibilityState={{ selected: entry.selected, disabled: entry.disabled }}
                disabled={entry.disabled}
                onPress={() => {
                  setOpen(false);
                  entry.onPress();
                }}
                {...interaction.focusProps}
                style={interaction(
                  [styles.menuItem, entry.selected ? styles.menuItemActive : null],
                  entry.disabled,
                )}
              >
                <Text style={[styles.buttonText, entry.selected ? styles.selectedText : null]}>
                  {entry.selected ? "\u2713 " : ""}
                  {entry.label}
                </Text>
                {entry.hint ? <Text style={styles.caption}>{entry.hint}</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** A full hitbox around a host icon; size controls glyph size, not the minimum hit target. */
export function IconButton({
  icon,
  accessibilityLabel,
  label,
  selected,
  disabled,
  onPress,
  tone = "default",
  size = 16,
}: {
  icon: NonNullable<ComponentProps<typeof Icon>["name"]>;
  accessibilityLabel: string;
  label?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress(): void;
  tone?: "default" | "toolbar" | "danger";
  size?: number;
}) {
  const { styles, theme, compact, platform } = useUi();
  const interaction = useInteraction();
  const color =
    tone === "danger"
      ? theme.colors.statusDanger
      : selected
        ? theme.colors.accent
        : tone === "toolbar"
          ? theme.colors.foregroundMuted
          : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={
        selected === undefined
          ? { disabled: Boolean(disabled) }
          : { selected, disabled: Boolean(disabled) }
      }
      {...(platform === "web" ? { title: accessibilityLabel } : {})}
      disabled={disabled}
      onPress={onPress}
      {...interaction.focusProps}
      style={interaction(
        [
          tone === "toolbar" ? styles.toolbarButton : styles.ghost,
          { minWidth: CONTROL.sm },
          selected ? styles.toolbarPressed : null,
        ],
        disabled,
        false,
        Boolean(selected),
      )}
    >
      <Icon name={icon} size={size} color={color} />
      {label && !compact ? (
        <Text
          style={[
            styles.buttonText,
            styles.iconLabel,
            { color },
            selected ? styles.selectedText : null,
          ]}
        >
          {label}
        </Text>
      ) : null}
      {selected && tone !== "toolbar" ? (
        <View pointerEvents="none" style={styles.selectionBar} />
      ) : null}
    </Pressable>
  );
}

export function Divider({ vertical = false }: { vertical?: boolean }) {
  const { styles } = useUi();
  return <View pointerEvents="none" style={vertical ? styles.toolbarDivider : styles.divider} />;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  const { styles } = useUi();
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function PanelSection({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { styles } = useUi();
  return (
    <View style={styles.panelSection}>
      <View style={styles.panelSectionHeader}>
        <Text accessibilityRole="header" style={styles.eyebrow}>
          {title}
        </Text>
        {actions}
      </View>
      {children}
    </View>
  );
}

/** Trailing actions are siblings of the row press target, so they never nest buttons. */
export function ListRow({
  title,
  meta,
  selected,
  onPress,
  trailing,
  accessibilityLabel,
  leading,
}: {
  title: string;
  meta?: string;
  selected?: boolean;
  onPress?(): void;
  trailing?: ReactNode;
  accessibilityLabel?: string;
  leading?: ReactNode;
}) {
  const { styles, compact } = useUi();
  const interaction = useInteraction();
  const content = (
    <>
      {leading}
      <View style={styles.listRowContent}>
        <Text style={[styles.body, selected ? styles.selectedText : null]}>{title}</Text>
        {meta ? <Text style={styles.caption}>{meta}</Text> : null}
      </View>
    </>
  );
  return (
    <View style={[styles.listRow, selected ? styles.listRowSelected : null]}>
      {selected ? <View pointerEvents="none" style={styles.selectionBar} /> : null}
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? title}
          accessibilityState={{ selected: Boolean(selected) }}
          onPress={onPress}
          {...interaction.focusProps}
          style={interaction([
            styles.row,
            { flex: 1, minWidth: CONTROL.sm, minHeight: CONTROL.sm },
          ])}
        >
          {content}
        </Pressable>
      ) : (
        <View
          accessibilityLabel={accessibilityLabel}
          style={[
            styles.row,
            { flex: 1, minWidth: 0 },
            compact ? { minHeight: CONTROL.touch } : null,
          ]}
        >
          {content}
        </View>
      )}
      {trailing}
    </View>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const { styles } = useUi();
  return (
    <View style={styles.emptyState}>
      <Text style={[styles.title, styles.emptyStateText]}>{title}</Text>
      {body ? <Text style={[styles.body, styles.muted, styles.emptyStateText]}>{body}</Text> : null}
      {action}
    </View>
  );
}

/** Centered card over a dimmed backdrop. Render it as a direct child of the studio root. */
export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { styles, theme, compact, short } = useUi();
  const interaction = useInteraction();
  return (
    <View
      accessibilityViewIsModal
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 60,
        alignItems: "center",
        justifyContent: "center",
        padding: short ? 4 : compact ? 8 : 24,
      }}
    >
      <Pressable accessibilityLabel={t("common.close")} onPress={onClose} style={styles.scrim} />
      <View style={[styles.modalCard, short ? { maxHeight: "100%" } : null]}>
        <View style={[styles.modalHeader, short ? { paddingVertical: 0 } : null]}>
          <Text style={[styles.title, { flex: 1 }]}>{title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            onPress={onClose}
            {...interaction.focusProps}
            style={interaction(styles.closeButton)}
          >
            <Icon name="X" size={16} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
        <Divider />
        {children}
        {footer ? (
          <>
            <Divider />
            <View style={styles.modalFooter}>{footer}</View>
          </>
        ) : null}
      </View>
    </View>
  );
}
