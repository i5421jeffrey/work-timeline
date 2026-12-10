import type { DRStage, DRStatus, Project } from "./types";

// Source: DR1-DR7_專案階段與狀態編碼定義.pdf, pp. 2–5.
export const drStages: Record<DRStage, string> = {
  1: "可行性評估",
  2: "專案啟動",
  3: "雛型展示／離線資料測試",
  4: "可運作樣品／線上資料測試",
  5: "試運轉／小規模試行",
  6: "正式量產運行",
  7: "生命週期終止／退役",
};
export const drStatuses: Record<
  DRStatus,
  { symbol: string; label: string; color: string }
> = {
  1: { symbol: "◎", label: "順利進行", color: "#45dec4" },
  2: { symbol: "○", label: "執行中／待成果", color: "#52a8ff" },
  3: { symbol: "△", label: "方案待決", color: "#ffb224" },
  4: { symbol: "×", label: "無解法／無方向", color: "#ff6369" },
};
export function projectCode(project: Project) {
  return project.dr_stage && project.dr_status
    ? `DR${project.dr_stage}-${project.dr_status}`
    : "未設定";
}
export function newProject(): Project {
  return {
    id: crypto.randomUUID(),
    name: "",
    color: "#ededed",
    archived: false,
    dr_stage: null,
    dr_status: null,
    owner_assignee_id: null,
    current_result: "",
    next_action: "",
    target_date: null,
    candidate_solutions: "",
    decision_date: null,
    gate_approved_at: null,
  };
}
export function validateProject(
  project: Project,
  previous?: Project,
): string | null {
  if (!project.name.trim()) return "請填寫專案名稱";
  if (!/^#[0-9a-f]{6}$/i.test(project.color)) return "識別色格式錯誤";
  if ((project.dr_stage === null) !== (project.dr_status === null))
    return "請同時設定 DR 階段與健康狀態";
  if (project.dr_stage !== null && !Object.hasOwn(drStages, project.dr_stage))
    return "DR 階段須為 1～7";
  if (
    project.dr_status !== null &&
    !Object.hasOwn(drStatuses, project.dr_status)
  )
    return "專案狀態須為 1～4";
  if (
    previous?.dr_stage &&
    (!project.dr_stage || project.dr_stage < previous.dr_stage)
  )
    return "DR 階段不可倒退；健康狀態可在同一階段內調整";
  if (
    previous?.dr_stage &&
    project.dr_stage! > previous.dr_stage &&
    (!project.gate_approved_at ||
      project.gate_approved_at === previous.gate_approved_at)
  )
    return "推進 DR 階段前，請確認已通過階段 Gate";
  for (const value of [project.target_date, project.decision_date]) {
    if (
      value &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)))
    )
      return "請填寫有效日期";
  }
  return null;
}
