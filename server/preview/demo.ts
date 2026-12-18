/** Demo pack inputs come from the generated bundle; a checkout without it says so. */
export interface DemoInputsCore {
  demoInputs(id: string): { path: string; content: string }[] | null;
}

export function loadDemoInputs(): DemoInputsCore | null {
  try {
    return (require("../codesign/generated/core.cjs") as { demoInputs: DemoInputsCore }).demoInputs;
  } catch {
    return null;
  }
}
