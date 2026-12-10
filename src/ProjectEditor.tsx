import { useState } from "react";
import { drStages, drStatuses, projectCode, validateProject } from "./project";
import type { Assignee, DRStage, DRStatus, Project } from "./types";

export default function ProjectEditor({
  project,
  assignees,
  busy,
  onSave,
  onClose,
}: {
  project: Project;
  assignees: Assignee[];
  busy: boolean;
  onSave(project: Project): Promise<void>;
  onClose(): void;
}) {
  const [draft, setDraft] = useState(project);
  const [gate, setGate] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Project>(key: K, value: Project[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const advancing =
    !!project.dr_stage && !!draft.dr_stage && draft.dr_stage > project.dr_stage;
  return (
    <form
      className="project-editor"
      aria-label={`編輯專案 ${project.name || "新專案"}`}
      onSubmit={async (e) => {
        e.preventDefault();
        const saved = {
          ...draft,
          name: draft.name.trim(),
          gate_approved_at:
            advancing && gate
              ? new Date().toISOString()
              : project.gate_approved_at,
        };
        const message = validateProject(saved, project);
        if (message) {
          setError(message);
          return;
        }
        try {
          await onSave(saved);
          onClose();
        } catch (e) {
          setError((e as Error).message);
        }
      }}
    >
      <fieldset disabled={busy}>
        <div className="project-editor-fields">
          <label>
            專案名稱
            <input
              autoFocus
              required
              value={draft.name}
              onChange={(e) => set("name", e.target.value)}
            />
          </label>
          <div className="form-grid">
            <label>
              DR 階段
              <select
                aria-label="DR 階段"
                value={draft.dr_stage || ""}
                onChange={(e) => {
                  set(
                    "dr_stage",
                    e.target.value ? (Number(e.target.value) as DRStage) : null,
                  );
                  setGate(false);
                }}
              >
                <option value="">未設定</option>
                {Object.entries(drStages).map(([n, label]) => (
                  <option
                    key={n}
                    value={n}
                    disabled={!!project.dr_stage && +n < project.dr_stage}
                  >
                    DR{n} {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              專案健康狀態
              <select
                aria-label="專案健康狀態"
                value={draft.dr_status || ""}
                onChange={(e) =>
                  set(
                    "dr_status",
                    e.target.value
                      ? (Number(e.target.value) as DRStatus)
                      : null,
                  )
                }
              >
                <option value="">未設定</option>
                {Object.entries(drStatuses).map(([n, s]) => (
                  <option key={n} value={n}>
                    {s.symbol} {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              專案負責人
              <select
                aria-label="專案負責人"
                value={draft.owner_assignee_id || ""}
                onChange={(e) =>
                  set("owner_assignee_id", e.target.value || null)
                }
              >
                <option value="">未指派</option>
                {assignees
                  .filter(
                    (a) => !a.archived || a.id === draft.owner_assignee_id,
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              目標日期
              <input
                type="date"
                value={draft.target_date || ""}
                onChange={(e) => set("target_date", e.target.value || null)}
              />
            </label>
          </div>
          <div
            className="dr-code"
            style={{
              color: draft.dr_status
                ? drStatuses[draft.dr_status].color
                : undefined,
            }}
          >
            {draft.dr_status ? drStatuses[draft.dr_status].symbol : ""}{" "}
            {projectCode(draft)}
          </div>
          {advancing && (
            <label className="gate-confirm">
              <input
                type="checkbox"
                checked={gate}
                onChange={(e) => setGate(e.target.checked)}
              />
              確認已通過前一階段 Gate
            </label>
          )}
          <label>
            目前成果
            <textarea
              rows={2}
              value={draft.current_result}
              onChange={(e) => set("current_result", e.target.value)}
            />
          </label>
          <label>
            下一步行動
            <textarea
              rows={2}
              value={draft.next_action}
              onChange={(e) => set("next_action", e.target.value)}
            />
          </label>
          {draft.dr_status === 3 && (
            <div className="decision-fields">
              <label>
                候選方案
                <textarea
                  rows={2}
                  value={draft.candidate_solutions}
                  onChange={(e) => set("candidate_solutions", e.target.value)}
                />
              </label>
              <label>
                決策日期
                <input
                  type="date"
                  value={draft.decision_date || ""}
                  onChange={(e) => set("decision_date", e.target.value || null)}
                />
              </label>
            </div>
          )}
          <label>
            識別色
            <input
              aria-label="識別色"
              type="color"
              value={draft.color}
              onChange={(e) => set("color", e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        <footer className="inline-editor-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button className="primary" type="submit">
            {busy ? "儲存中…" : "儲存專案"}
          </button>
        </footer>
      </fieldset>
    </form>
  );
}
