import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Check, Trash2, X } from "lucide-react";
import { dateLabel, inputDate, validateTask, completeTask } from "./time";
import { priorities, statuses } from "./types";
import type { Assignee, Project, Snapshot, Task } from "./types";
import { newProject, projectCode, drStatuses } from "./project";
import ProjectEditor from "./ProjectEditor";

export function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose(): void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "wide" : ""}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="dialog-header">
        <h2>{title}</h2>
        <button className="icon-button" aria-label="關閉" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function TaskEditor({
  task,
  data,
  busy,
  onClose,
  onSave,
  onDelete,
}: {
  task: Task;
  data: Snapshot;
  busy: boolean;
  onClose(): void;
  onSave(task: Task, update: string): Promise<void>;
  onDelete(task: Task): Promise<void>;
}) {
  const [draft, setDraft] = useState(task),
    [update, setUpdate] = useState(""),
    [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    setDraft((d) => ({
      ...d,
      planned_start: task.planned_start,
      planned_end: task.planned_end,
    }));
  }, [task.planned_start, task.planned_end]);
  const exists = data.tasks.some((t) => t.id === task.id);
  const set = <K extends keyof Task>(key: K, value: Task[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  async function save() {
    const normalized =
      draft.status === "completed" ? completeTask(draft) : draft;
    const message = validateTask(normalized);
    if (message) {
      setError(message);
      return;
    }
    try {
      await onSave(normalized, update.trim());
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const dateField = (
    label: string,
    key: "planned_start" | "planned_end" | "actual_start" | "actual_end",
    required = false,
  ) => (
    <label className="schedule-field">
      {label}
      <input
        type="datetime-local"
        required={required}
        value={inputDate(draft[key])}
        onChange={(e) => {
          const value = e.target.value;
          set(
            key,
            value ? new Date(value).toISOString() : required ? "" : null,
          );
        }}
      />
    </label>
  );
  return (
    <section
      className="inline-task-editor"
      aria-label={`編輯工作 ${task.title}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy}>
          <div className="editor-content">
            <label className="title-input-label">
              工作名稱
              <input
                className="title-input"
                autoFocus
                required
                value={draft.title}
                placeholder="需要執行或追蹤的工作…"
                onChange={(e) => set("title", e.target.value)}
              />
            </label>
            <details className="inline-more">
              <summary>工作內容</summary>
              <label>
                工作內容
                <textarea
                  rows={3}
                  value={draft.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="補充工作目標與執行內容"
                />
              </label>
            </details>
            <div className="form-grid">
              <label>
                所屬專案
                <select
                  aria-label="所屬專案"
                  value={draft.project_id || ""}
                  onChange={(e) => set("project_id", e.target.value || null)}
                >
                  <option value="">未分類</option>
                  {data.projects
                    .filter((p) => !p.archived || p.id === draft.project_id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.archived ? "（已封存）" : ""}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                負責人
                <select
                  aria-label="負責人"
                  value={draft.assignee_id || ""}
                  onChange={(e) => set("assignee_id", e.target.value || null)}
                >
                  <option value="">未指派</option>
                  {data.assignees
                    .filter((a) => !a.archived || a.id === draft.assignee_id)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.archived ? "（已停用）" : ""}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                工作狀態
                <select
                  aria-label="工作狀態"
                  value={draft.status}
                  onChange={(e) =>
                    set("status", e.target.value as Task["status"])
                  }
                >
                  {Object.entries(statuses).map(([key, s]) => (
                    <option key={key} value={key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                優先級
                <select
                  aria-label="優先級"
                  value={draft.priority}
                  onChange={(e) =>
                    set("priority", e.target.value as Task["priority"])
                  }
                >
                  {Object.entries(priorities).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {dateField("預計開始", "planned_start", true)}
              {dateField("預計完成", "planned_end", true)}
              {dateField("實際開始", "actual_start")}
              {dateField("實際完成", "actual_end")}
              <label>
                預估工時（小時）
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={draft.estimated_hours}
                  onChange={(e) =>
                    set("estimated_hours", Number(e.target.value))
                  }
                />
              </label>
              <label>
                完成百分比
                <input
                  type="number"
                  min="0"
                  max="100"
                  required
                  value={draft.progress}
                  onChange={(e) => set("progress", Number(e.target.value))}
                />
              </label>
            </div>
            <label>
              最新進度說明
              <textarea
                rows={2}
                value={draft.latest_update}
                onChange={(e) => set("latest_update", e.target.value)}
                placeholder="目前執行到哪裡？"
              />
            </label>
            <label>
              備註
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => set("notes", e.target.value)}
              />
            </label>
            <label>
              新增進度紀錄
              <textarea
                rows={2}
                value={update}
                onChange={(e) => setUpdate(e.target.value)}
                placeholder="儲存後新增至歷程，不會覆蓋舊紀錄"
              />
            </label>
            {exists && (
              <section className="history">
                <h3>
                  更新歷程 <small>最後更新 {dateLabel(task.updated_at)}</small>
                </h3>
                {data.updates
                  .filter((u) => u.task_id === task.id)
                  .map((u) => (
                    <article key={u.id}>
                      <time>{dateLabel(u.created_at)}</time>
                      <p>{u.body}</p>
                    </article>
                  ))}
                {!data.updates.some((u) => u.task_id === task.id) && (
                  <p className="muted">尚無進度紀錄</p>
                )}
              </section>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {confirmDelete && (
              <div className="delete-confirm">
                確定永久刪除這項工作及其進度紀錄？
                <div>
                  <button type="button" onClick={() => setConfirmDelete(false)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      void onDelete(task).catch((e) => setError(e.message))
                    }
                  >
                    確認刪除
                  </button>
                </div>
              </div>
            )}
          </div>
          <footer className="dialog-footer">
            {exists && (
              <button
                type="button"
                className="icon-button danger"
                aria-label="刪除工作"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={16} />
              </button>
            )}
            <div className="spacer" />
            <button type="button" onClick={onClose}>
              取消
            </button>
            {draft.status !== "completed" && (
              <button
                type="button"
                onClick={() => setDraft(completeTask(draft))}
              >
                <Check size={14} />
                標記完成
              </button>
            )}
            <button className="primary" type="submit">
              {busy ? "儲存中…" : "儲存工作"}
            </button>
          </footer>
        </fieldset>
      </form>
    </section>
  );
}

export function Manager({
  kind,
  data,
  busy,
  onClose,
  onSave,
}: {
  kind: "projects" | "assignees";
  data: Snapshot;
  busy: boolean;
  onClose(): void;
  onSave(item: Project | Assignee): Promise<void>;
}) {
  const [name, setName] = useState("");
  const [projectDraft, setProjectDraft] = useState<Project | null>(null);
  const [personKind, setPersonKind] = useState<Assignee["kind"]>("colleague");
  const [error, setError] = useState(""),
    [editing, setEditing] = useState<string | null>(null);
  const projects = kind === "projects",
    items = data[kind];
  return (
    <Dialog
      title={projects ? "專案管理" : "負責人管理"}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="manager-body">
        <p className="muted">
          {projects
            ? "封存專案保留所有既有工作。"
            : "負責人不需要登入帳號。停用後仍保留既有關聯。"}
        </p>
        {projects ? (
          <>
            <button
              className="primary"
              disabled={busy}
              onClick={() => setProjectDraft(newProject())}
            >
              新增專案
            </button>
            {projectDraft && (
              <ProjectEditor
                key={projectDraft.id}
                project={projectDraft}
                assignees={data.assignees}
                busy={busy}
                onSave={onSave}
                onClose={() => setProjectDraft(null)}
              />
            )}
          </>
        ) : (
          <form
            className="manager-form"
            onSubmit={(e) => {
              e.preventDefault();
              const old = items.find((i) => i.id === editing);
              const base = {
                id: editing || crypto.randomUUID(),
                name: name.trim(),
                archived: old?.archived || false,
              };
              if (!base.name) return;
              void onSave({ ...base, kind: personKind })
                .then(() => {
                  setName("");
                  setEditing(null);
                  setError("");
                })
                .catch((e) => setError(e.message));
            }}
          >
            <label>
              名稱
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={projects ? "專案名稱" : "負責人名稱"}
              />
            </label>
            {
              <label>
                類型
                <select
                  value={personKind}
                  onChange={(e) =>
                    setPersonKind(e.target.value as Assignee["kind"])
                  }
                >
                  <option value="self">自己</option>
                  <option value="colleague">同事</option>
                  <option value="vendor">廠商</option>
                </select>
              </label>
            }
            <button disabled={busy} className="primary" type="submit">
              {editing ? "更新" : "新增"}
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setName("");
                }}
              >
                取消編輯
              </button>
            )}
          </form>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="manager-list">
          {items.map((item) => (
            <div key={item.id}>
              <span className={item.archived ? "muted" : ""}>
                {"color" in item && (
                  <i
                    className="status-dot"
                    style={{ background: item.color }}
                  />
                )}
                {item.name}
                {"dr_stage" in item && (
                  <small
                    className="project-code"
                    style={{
                      color: item.dr_status
                        ? drStatuses[item.dr_status].color
                        : undefined,
                    }}
                  >
                    {item.dr_status ? drStatuses[item.dr_status].symbol : ""}{" "}
                    {projectCode(item)}
                  </small>
                )}
                {item.archived ? (projects ? "（已封存）" : "（已停用）") : ""}
              </span>
              <button
                disabled={busy}
                onClick={() => {
                  if ("color" in item) setProjectDraft(item);
                  else {
                    setEditing(item.id);
                    setName(item.name);
                    setPersonKind(item.kind);
                  }
                }}
              >
                編輯
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  void onSave({ ...item, archived: !item.archived }).catch(
                    (e) => setError(e.message),
                  )
                }
              >
                {item.archived ? "恢復" : projects ? "封存" : "停用"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
