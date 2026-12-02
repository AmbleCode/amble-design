import { useCallback, useEffect } from "react";
import { Text, View } from "react-native";
import { Icon } from "@amble/plugin/client/react-native";
import { IconButton } from "../ui/controls";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";

/** How long a notice stays up before it dismisses itself (upstream Toast: 4 seconds). */
export const TOAST_MS = 4000;

/** Notices as a bottom-centre toast, like Open CoDesign's Toast. Errors stay inline. */
export function Toast() {
  const { styles, theme, actions } = useStudio();
  const { notice, setNotice } = actions;
  const dismiss = useCallback(() => setNotice(null), [setNotice]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(dismiss, TOAST_MS);
    return () => clearTimeout(timer);
  }, [notice, dismiss]);

  if (!notice) return null;
  return (
    <View pointerEvents="box-none" style={styles.toastLayer}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.toast}>
        <Icon name="CircleCheck" size={16} color={theme.colors.statusSuccess} />
        <Text style={styles.toastText}>{notice}</Text>
        <IconButton
          icon="X"
          accessibilityLabel={t("toast.dismiss")}
          onPress={dismiss}
          tone="toolbar"
        />
      </View>
    </View>
  );
}
