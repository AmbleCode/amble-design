// Screens Amble owns itself: providers, settings, updates, permissions and reporting.
export const Settings = () => (
  <div className="h-full overflow-auto p-[var(--space-8)]">
    <h2 className="text-[var(--text-lg)] font-semibold">Settings are in Amble</h2>
    <p className="mt-[var(--space-2)] text-[var(--text-sm)] text-[var(--color-text-secondary)]">
      Choose providers, models, language and permissions in Amble&apos;s Settings. Amble Design uses
      the agent you pick in the chat panel.
    </p>
  </div>
);
export const UpdateBanner = () => null;
export const PermissionDialog = () => null;
export const ReportEventDialog = () => null;
export const ModelSwitcher = () => null;
export const LanguageToggle = () => null;
// Light and dark follow Amble's theme.
export const ThemeToggle = () => null;
export const useUpdateWiring = () => {};
