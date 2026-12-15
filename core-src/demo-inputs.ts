/** The input files upstream ships with its demo packs, bundled as text. */
import { DEMO_INPUTS } from "../upstream/packages/templates/src/demo-inputs";
import commonDesign from "../upstream/apps/desktop/resources/demo-inputs/common-ground/DESIGN.md?raw";
import commonLogo from "../upstream/apps/desktop/resources/demo-inputs/common-ground/logo.svg?raw";
import commonPoster from "../upstream/apps/desktop/resources/demo-inputs/common-ground/poster.svg?raw";
import commonBrief from "../upstream/apps/desktop/resources/demo-inputs/common-ground/product-brief.md?raw";
import commonSchedule from "../upstream/apps/desktop/resources/demo-inputs/common-ground/schedule.csv?raw";
import daymarkDesign from "../upstream/apps/desktop/resources/demo-inputs/daymark/DESIGN.md?raw";
import daymarkLogo from "../upstream/apps/desktop/resources/demo-inputs/daymark/logo.svg?raw";
import daymarkBrief from "../upstream/apps/desktop/resources/demo-inputs/daymark/product-brief.md?raw";
import daymarkProjects from "../upstream/apps/desktop/resources/demo-inputs/daymark/projects.json?raw";
import daymarkTasks from "../upstream/apps/desktop/resources/demo-inputs/daymark/tasks.json?raw";
import trailBrief from "../upstream/apps/desktop/resources/demo-inputs/trailhead/product-brief.md?raw";
import trailSketch from "../upstream/apps/desktop/resources/demo-inputs/trailhead/sketch-reference.svg?raw";
import trailTrips from "../upstream/apps/desktop/resources/demo-inputs/trailhead/trips.json?raw";

const CONTENT: Record<string, Record<string, string>> = {
  "common-ground": {
    "DESIGN.md": commonDesign,
    "logo.svg": commonLogo,
    "poster.svg": commonPoster,
    "product-brief.md": commonBrief,
    "schedule.csv": commonSchedule,
  },
  daymark: {
    "DESIGN.md": daymarkDesign,
    "logo.svg": daymarkLogo,
    "product-brief.md": daymarkBrief,
    "projects.json": daymarkProjects,
    "tasks.json": daymarkTasks,
  },
  trailhead: {
    "product-brief.md": trailBrief,
    "sketch-reference.svg": trailSketch,
    "trips.json": trailTrips,
  },
};

/** Every file the pack's allowlist names, or an error if a pin change moved one. */
export function demoInputs(id: string): { path: string; content: string }[] | null {
  if (!Object.hasOwn(DEMO_INPUTS, id)) return null;
  return DEMO_INPUTS[id as keyof typeof DEMO_INPUTS].files.map((path) => {
    const content = CONTENT[id]?.[path];
    if (!content) throw new Error(`Demo input ${id}/${path} is not bundled`);
    return { path, content };
  });
}
