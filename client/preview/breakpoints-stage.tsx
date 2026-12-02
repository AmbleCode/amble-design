import { useMemo } from "react";
import { t } from "../i18n";
import { BREAKPOINTS } from "./breakpoints";
import { ColumnsStage, type StageColumn } from "./columns-stage";

/**
 * The design at desktop, tablet and mobile widths in one row. Each column is a real frame running
 * the design's own script, so media queries resolve against that column's width.
 */
export function BreakpointsStage({ html, title }: { html: string; title: string }) {
  const columns = useMemo<StageColumn[]>(
    () =>
      BREAKPOINTS.map((breakpoint) => {
        const label = t(`breakpoints.${breakpoint.id}`);
        return {
          key: breakpoint.id,
          label,
          title: t("breakpoints.frame", { title, label }),
          html,
          width: breakpoint.width,
          height: breakpoint.height,
        };
      }),
    [html, title],
  );
  return <ColumnsStage columns={columns} label={t("breakpoints.toolbar")} />;
}
