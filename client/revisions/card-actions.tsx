import { View } from "react-native";
import type { DesignArtifact } from "../../shared/design";
import { t } from "../i18n";
import { useStudio } from "../state/studio-context";
import { IconButton } from "../ui/controls";
import { useArtifactOps } from "./artifact-ops";

/** Duplicate and reorder controls for one gallery card, as icon buttons with tooltips on web. */
export function CardActions({ artifact }: { artifact: DesignArtifact }) {
  const { styles, actions } = useStudio();
  const ops = useArtifactOps();
  const busy = ops.pending || Boolean(actions.busy);
  return (
    <View style={styles.row}>
      <IconButton
        icon="Copy"
        accessibilityLabel={t("ops.duplicateTitle", { title: artifact.title })}
        disabled={busy}
        onPress={() => ops.duplicate(artifact.id, false)}
      />
      <IconButton
        icon="ArrowLeft"
        accessibilityLabel={t("ops.earlierTitle", { title: artifact.title })}
        disabled={busy || !ops.canMove(artifact.id, -1)}
        onPress={() => ops.move(artifact.id, -1)}
      />
      <IconButton
        icon="ArrowRight"
        accessibilityLabel={t("ops.laterTitle", { title: artifact.title })}
        disabled={busy || !ops.canMove(artifact.id, 1)}
        onPress={() => ops.move(artifact.id, 1)}
      />
    </View>
  );
}
