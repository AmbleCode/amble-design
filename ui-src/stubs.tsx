import { FilePlus2, Wrench } from "lucide-react";
import { AskModal } from "../upstream/apps/desktop/src/renderer/src/components/AskModal";
import { IconButton } from "../upstream/packages/ui/src/components/IconButton";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";

// Providers, models, updates and permissions belong to Amble, so none of them appear here.
export { Settings } from "./settings";
export { ReportEventDialog } from "./error-details";
export const UpdateBanner = () => null;
// Upstream shows an agent's questions in its chat column; here they float over the design. This
// takes the place of upstream's permission dialog, which is mounted for every view.
export const PermissionDialog = () => (
  <div className="amble-design-ask">
    <AskModal />
  </div>
);
export const ModelSwitcher = () => null;
export const LanguageToggle = () => null;
// Light and dark follow Amble's theme, so its place in the title bar opens Amble's design tools:
// history, variants, design systems, checks, decks, more exports and the New design options.
export function ThemeToggle() {
  const designId = useCodesignStore((state) =>
    state.view === "workspace" ? state.currentDesignId : null,
  );
  return (
    <IconButton
      label={designId ? "Design tools" : "New from template"}
      size="md"
      onClick={() => __amble.openTools(designId, designId === null)}
    >
      {designId ? (
        <Wrench className="h-[18px] w-[18px]" />
      ) : (
        <FilePlus2 className="h-[18px] w-[18px]" />
      )}
    </IconButton>
  );
}
export const useUpdateWiring = () => {};
