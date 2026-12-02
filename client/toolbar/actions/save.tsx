import { t } from "../../i18n";
import { useStudio } from "../../state/studio-context";
import { Button } from "../../ui/controls";
import type { ToolbarAction } from "../registry";

function SaveControl() {
  const { draft, actions } = useStudio();
  return (
    <Button
      variant={draft.dirty ? "primary" : "toolbar"}
      label={t("toolbar.save")}
      disabled={Boolean(actions.busy) || !draft.dirty}
      onPress={actions.save}
    />
  );
}

export const saveAction: ToolbarAction = {
  id: "save",
  slot: "right",
  order: 40,
  Component: SaveControl,
  compactInline: true,
  visible: (studio) => studio.session.state.active.kind === "design",
};
