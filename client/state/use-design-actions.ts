import { useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@amble/plugin/client";
import { copyText } from "@amble/plugin/client/react-native";
import { useCallback, useMemo, useState, type MutableRefObject } from "react";
import {
  createDesignArtifact,
  deleteDesignArtifact,
  importDesignMarkup,
  redoDesignEdit,
  renameDesignArtifact,
  undoDesignEdit,
  updateDesignArtifact,
} from "../../shared/actions";
import type { DesignState } from "../../shared/design";
import { getWorkspaceDesignSystem, setWorkspaceDesignSystem } from "../../shared/actions/stream-d";
import {
  buildKitArchive,
  kitBundlePaths,
  kitDesignTitle,
  kitReferenceBrief,
} from "../../shared/kit-export";
import { buildAgentBrief, buildCreatePlan, type CreateChoice } from "../create/create-model";
import { downloadBytes, exportBrowser } from "../export/browser";
import { exportFileName } from "../export/export-model";
import { useHandoff } from "../chat/handoff";
import { t } from "../i18n";
import type { DesignData } from "./use-design-data";
import type { DraftApi } from "./use-draft";
import type { SessionApi } from "./session";

/** What "Export kit" does with the selected kit: make a design, copy it, or save a ZIP. */
export type KitExportTarget = "design" | "copy" | "archive";

export interface DesignActions {
  busy: string | null;
  error: string | null;
  notice: string | null;
  setNotice(message: string | null): void;
  save(): void;
  undo(): void;
  redo(): void;
  create(choice: CreateChoice): void;
  rename(title: string): void;
  remove(): void;
  importMarkup(markup: string, onDone: () => void): void;
  viewKit(systemId: string, kitPath?: string): void;
  exportKit(systemId: string, kitPath: string, target: KitExportTarget): void;
  useInWorkspace(systemId: string, locale?: string | null): void;
  copyKitReference(systemId: string, kitPath: string): void;
  copyBrief(choice: CreateChoice): void;
}

interface Deps {
  data: DesignData;
  draft: DraftApi;
  session: SessionApi;
  busyRef: MutableRefObject<boolean>;
}

/** Write side of the studio. Every call runs through `run`, which owns busy and error state. */
export function useDesignActions({ data, draft, session, busyRef }: Deps): DesignActions {
  const handoff = useHandoff();
  const queryClient = useQueryClient();
  const create = useRpc(createDesignArtifact);
  const update = useRpc(updateDesignArtifact);
  const rename = useRpc(renameDesignArtifact);
  const remove = useRpc(deleteDesignArtifact);
  const importMarkup = useRpc(importDesignMarkup);
  const undo = useRpc(undoDesignEdit);
  const redo = useRpc(redoDesignEdit);
  const getBaton = useRpc(getWorkspaceDesignSystem);
  const setBaton = useRpc(setWorkspaceDesignSystem);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { scope, snapshot, document, queryKey, documentKey } = data;
  const activeId = session.activeDesignId;

  const run = useCallback(
    async (label: string, action: () => Promise<unknown>) => {
      busyRef.current = true;
      setBusy(label);
      setError(null);
      setNotice(null);
      try {
        await action();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    },
    [busyRef],
  );

  /** Take a mutation's result as the new truth. `open` also gives the design a tab. */
  const adopt = useCallback(
    (state: DesignState, open: boolean) => {
      queryClient.setQueryData(queryKey, state.snapshot);
      if (!state.document) return;
      const id = state.document.artifact.id;
      queryClient.setQueryData(documentKey(id), state.document);
      draft.resetTo(id, state.document.html);
      if (open) session.openDesign(id);
    },
    [documentKey, draft, queryClient, queryKey, session],
  );

  return useMemo<DesignActions>(
    () => ({
      busy,
      error,
      notice,
      setNotice,
      save() {
        if (!document || !snapshot) return;
        void run(t("busy.saving"), async () => {
          const state = await update({
            ...scope,
            artifactId: document.artifact.id,
            html: draft.value,
            expectedRevision: snapshot.revision,
          });
          adopt(state, false);
          session.setMode("preview");
          setNotice(
            t("notice.saved", { revision: state.document?.artifact.revision ?? "" }).trim(),
          );
        });
      },
      undo() {
        if (!snapshot) return;
        void run(t("busy.undoing"), async () =>
          adopt(
            await undo({ ...scope, artifactId: activeId, expectedRevision: snapshot.revision }),
            false,
          ),
        );
      },
      redo() {
        if (!snapshot) return;
        void run(t("busy.redoing"), async () =>
          adopt(
            await redo({ ...scope, artifactId: activeId, expectedRevision: snapshot.revision }),
            false,
          ),
        );
      },
      create(choice) {
        // busyRef flips synchronously, so a second press before the next render cannot submit twice.
        if (!snapshot || busyRef.current) return;
        void run(t("busy.creating"), async () => {
          const plan = await buildCreatePlan(choice, async (kind, id, path) =>
            data.getPreset({ ...scope, kind, id, path }),
          );
          const state = await create({
            ...scope,
            title: plan.title,
            kind: plan.kind,
            html: plan.html,
            expectedRevision: snapshot.revision,
          });
          adopt(state, true);
          session.setCreateOpen(false);
        });
      },
      rename(title) {
        const next = title.trim();
        if (!document || !snapshot || !next || next === document.artifact.title) return;
        void run(t("busy.renaming"), async () =>
          adopt(
            await rename({
              ...scope,
              artifactId: document.artifact.id,
              title: next,
              expectedRevision: snapshot.revision,
            }),
            false,
          ),
        );
      },
      remove() {
        if (!document || !snapshot) return;
        const id = document.artifact.id;
        void run(t("busy.deleting"), async () => {
          const state = await remove({
            ...scope,
            artifactId: id,
            expectedRevision: snapshot.revision,
          });
          queryClient.setQueryData(queryKey, state.snapshot);
          queryClient.removeQueries({ queryKey: documentKey(id), exact: true });
          session.closeDesign(id);
        });
      },
      importMarkup(markup, onDone) {
        if (!snapshot || !markup.trim()) return;
        void run(t("busy.importing"), async () => {
          const result = await importMarkup({
            ...scope,
            markup,
            artifactId: null,
            expectedRevision: snapshot.revision,
          });
          adopt(result.state, true);
          onDone();
          setNotice(t("notice.imported", { count: result.imported.length }));
        });
      },
      viewKit(systemId, kitPath) {
        const system = data.systems.find((preset) => preset.id === systemId);
        void run(t("busy.loadingKit"), async () => {
          const paths = kitPath ? [kitPath] : ["system/kit.html", "components.html"];
          let file: { content: string } | null = null;
          let filePath = paths[0];
          for (const path of paths) {
            try {
              const loaded = await data.getPreset({ ...scope, kind: "system", id: systemId, path });
              if (loaded.file) {
                file = loaded.file;
                filePath = path;
                break;
              }
            } catch (cause) {
              const missingFile =
                cause instanceof Error &&
                cause.message.includes("LYRE_DESIGN_PRESET_FILE_NOT_FOUND");
              if (!missingFile) throw cause;
            }
          }
          if (!file) throw new Error(t("create.error.noKit"));
          session.openKit({
            id: systemId,
            name: system?.name ?? systemId,
            path: filePath,
            html: file.content,
          });
        });
      },
      exportKit(systemId, kitPath, target) {
        const system = data.systems.find((preset) => preset.id === systemId);
        const title = kitDesignTitle(system?.name ?? systemId, kitPath);
        void run(t("busy.exportingKit"), async () => {
          const loaded = await data.getPreset({
            ...scope,
            kind: "system",
            id: systemId,
            path: kitPath,
          });
          if (!loaded.file) throw new Error(t("create.error.noKit"));
          const html = loaded.file.content;

          if (target === "copy") {
            await copyText(html);
            setNotice(t("system.kit.copied"));
            return;
          }

          if (target === "design") {
            if (!snapshot) return;
            const state = await create({
              ...scope,
              title,
              kind: "ui-kit",
              html,
              expectedRevision: snapshot.revision,
            });
            adopt(state, true);
            setNotice(t("system.kit.savedAsDesign", { title }));
            return;
          }

          const browser = exportBrowser();
          if (!browser) {
            setNotice(t("system.kit.downloadUnavailable"));
            return;
          }
          const overview = await data.getPreset({ ...scope, kind: "system", id: systemId });
          const paths = kitBundlePaths(overview.preset.files, kitPath);
          const files: { path: string; content: string }[] = [];
          for (const path of paths) {
            if (path === kitPath) {
              files.push({ path, content: html });
              continue;
            }
            const file =
              path === overview.file?.path
                ? overview.file
                : (await data.getPreset({ ...scope, kind: "system", id: systemId, path })).file;
            if (file) files.push({ path, content: file.content });
          }
          const archive = buildKitArchive({
            title,
            systemId,
            license: system?.license ?? "",
            kitPath,
            files,
          });
          const name = exportFileName(title, "zip");
          downloadBytes(browser, archive.bytes, "application/zip", name);
          setNotice(t("system.kit.downloadedArchive", { name, count: archive.files.length }));
        });
      },
      useInWorkspace(systemId, locale) {
        const system = data.systems.find((preset) => preset.id === systemId);
        const systemName = system?.name ?? systemId;
        void run(t("busy.settingSystem"), async () => {
          const loaded = await data.getPreset({
            ...scope,
            kind: "system",
            id: systemId,
            ...(locale ? { path: `DESIGN-${locale}.md` } : {}),
          });
          if (!loaded.file) throw new Error(t("create.error.noEntry"));
          const current = await getBaton(scope);
          await setBaton({
            ...scope,
            content: loaded.file.content,
            expectedRevision: current.revision,
            source: { kind: "preset", presetId: systemId, ...(locale ? { locale } : {}) },
          });
          await queryClient.invalidateQueries({ queryKey: ["amble-design-baton"] });
          setNotice(t("system.baton.saved", { name: systemName }));
        });
      },
      copyKitReference(systemId, kitPath) {
        const system = data.systems.find((preset) => preset.id === systemId);
        const brief = kitReferenceBrief({
          systemId,
          systemName: system?.name ?? systemId,
          kitPath,
        });
        void copyText(brief)
          .then(() => setNotice(t("system.kit.referenceCopied")))
          .catch(() => setNotice(t("notice.copyUnavailable")));
      },
      copyBrief(choice) {
        const brief = buildAgentBrief(choice, data.systems, data.templates);
        void handoff(brief)
          .then((how) => setNotice(t(how === "sent" ? "chat.sent" : "notice.briefCopied")))
          .catch(() => setNotice(t("notice.copyUnavailable")));
      },
    }),
    [
      activeId,
      adopt,
      busy,
      busyRef,
      create,
      data,
      document,
      documentKey,
      draft.value,
      error,
      getBaton,
      handoff,
      importMarkup,
      notice,
      queryClient,
      queryKey,
      redo,
      remove,
      rename,
      run,
      scope,
      session,
      setBaton,
      snapshot,
      undo,
      update,
    ],
  );
}
