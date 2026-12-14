import { FilePlus2, Wrench } from "lucide-react";
import { IconButton } from "../upstream/packages/ui/src/components/IconButton";
import { useCodesignStore } from "../upstream/apps/desktop/src/renderer/src/store";

// Screens Amble owns itself: providers, settings, updates, permissions and reporting.
export const Settings = () => (
  <div className="h-full overflow-auto p-[var(--space-8)]">
    <h2 className="text-[var(--text-lg)] font-semibold">Settings are in Amble</h2>
    <p className="mt-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
      Choose providers, models, language and permissions in Amble&apos;s Settings. Use your Amble
      workspace conversation to ask for design edits.
    </p>
  </div>
);
export const UpdateBanner = () => null;
export const PermissionDialog = () => null;
export const ReportEventDialog = () => null;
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
