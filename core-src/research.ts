// Upstream's research records: saved sources, the evidence drawn from them, which slide uses
// which, and the sources file made from that. Searching the web is the agent's own job here.
export { RESEARCH_SLIDES_SCRIPT } from "../upstream/packages/exporters/src/research-slides";
export {
  buildSourcesMarkdown,
  linkSlide,
  loadResearchStore,
  recordEvidence,
  saveResearchStore,
  saveSources,
} from "../upstream/apps/desktop/src/main/web-research-store";
