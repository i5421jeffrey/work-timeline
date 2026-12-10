import { describe, expect, it } from "vitest";
import {
  newProject,
  projectCode,
  validateProject,
  drStages,
  drStatuses,
} from "./project";
import type { DRStage, DRStatus } from "./types";
import { createDemoStore } from "./store";

describe("DR guideline: stage is maturity, status is health", () => {
  it("supports all 28 DRx-y codes independently", () => {
    for (const stage of Object.keys(drStages))
      for (const health of Object.keys(drStatuses)) {
        const project = {
          ...newProject(),
          name: "專案",
          dr_stage: +stage as DRStage,
          dr_status: +health as DRStatus,
        };
        expect(validateProject(project)).toBeNull();
        expect(projectCode(project)).toBe(`DR${stage}-${health}`);
      }
    expect(drStatuses[1].symbol).toBe("◎");
    expect(drStatuses[2].symbol).toBe("○");
    expect(drStatuses[3].symbol).toBe("△");
    expect(drStatuses[4].symbol).toBe("×");
  });
  it("does not fabricate classification, rejects half codes and backwards stages", () => {
    const project = { ...newProject(), name: "專案" };
    expect(projectCode(project)).toBe("未設定");
    expect(validateProject({ ...project, dr_stage: 3 })).toBeTruthy();
    const previous = {
      ...project,
      dr_stage: 4 as const,
      dr_status: 2 as const,
    };
    expect(validateProject({ ...previous, dr_stage: 3 }, previous)).toMatch(
      /不可倒退/,
    );
    expect(validateProject({ ...previous, dr_status: 4 }, previous)).toBeNull();
    expect(validateProject({ ...previous, dr_stage: 5 }, previous)).toMatch(
      /Gate/,
    );
    expect(
      validateProject(
        {
          ...previous,
          dr_stage: 5,
          gate_approved_at: new Date().toISOString(),
        },
        previous,
      ),
    ).toBeNull();
  });
  it("preserves other project fields and rejects backwards demo edits", async () => {
    const store = createDemoStore(),
      data = await store.load();
    const project = data.projects.find((p) => p.dr_stage === 4)!;
    await store.saveProject({
      ...project,
      dr_status: 3,
      candidate_solutions: "方案 A / 方案 B",
      decision_date: "2026-12-20",
    });
    expect(
      (await store.load()).projects.find((p) => p.id === project.id)
        ?.candidate_solutions,
    ).toBe("方案 A / 方案 B");
    await expect(
      store.saveProject({ ...project, dr_stage: 2 }),
    ).rejects.toThrow(/不可倒退/);
  });
});
