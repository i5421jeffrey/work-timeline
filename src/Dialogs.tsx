import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Trash2, X } from "lucide-react";
import { priorities, statuses } from "./types";
import type { Assignee, Project, Snapshot, Task } from "./types";
import { newProject, projectCode, drStatuses } from "./project";
import { childrenOf, taskProgress } from "./tasks";
import { Avatar, AvatarSettings, OwnerPicker } from "./Owner";
import ProjectEditor from "./ProjectEditor";

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose(): void;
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
      className="dialog"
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
  onSave(task: Task): Promise<void>;
  onDelete(task: Task): Promise<void>;
}) {
  const [draft, setDraft] = useState({
    title: task.title,
    description: task.description,
    assignee_id: task.assignee_id,
    status: task.status,
    priority: task.priority,
  });
  const [error, setError] = useState(""),
    [deleting, setDeleting] = useState(false);
  const children = childrenOf(data.tasks, task.id),
    progress = taskProgress(task, data.tasks);
  const incomplete = children.some((t) => t.status !== "completed");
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
        onSubmit={async (e) => {
          e.preventDefault();
          if (!draft.title.trim()) {
            setError("請填寫工作名稱");
            return;
          }
          try {
            await onSave({ ...task, ...draft, title: draft.title.trim() });
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <fieldset disabled={busy}>
          <div className="editor-content">
            <label>
              工作名稱
              <input
                autoFocus
                required
                value={draft.title}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, title: e.target.value }))
                }
              />
            </label>
            <label>
              工作內容
              <textarea
                rows={2}
                value={draft.description}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, description: e.target.value }))
                }
              />
            </label>
            <div className="owner-field">
              <span>OWNER</span>
              <OwnerPicker
                owners={data.assignees}
                value={draft.assignee_id}
                disabled={busy}
                showName
                onChange={(id) => setDraft((d) => ({ ...d, assignee_id: id }))}
              />
            </div>
            <div className="form-grid">
              <label>
                工作狀態
                <select
                  aria-label="工作狀態"
                  value={draft.status}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      status: e.target.value as Task["status"],
                    }))
                  }
                >
                  {Object.entries(statuses).map(([key, s]) => (
                    <option
                      key={key}
                      value={key}
                      disabled={key === "completed" && incomplete}
                    >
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
                    setDraft((d) => ({
                      ...d,
                      priority: e.target.value as Task["priority"],
                    }))
                  }
                >
                  {Object.entries(priorities).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="progress-readonly">
              <span>完成進度</span>
              <output aria-label="完成進度">{progress}%</output>
              {children.length > 0 && (
                <small>
                  {children.filter((t) => t.status === "completed").length}/
                  {children.length} 子任務完成
                </small>
              )}
            </div>
            {children.length > 0 &&
              !incomplete &&
              task.status !== "completed" && (
                <p className="ready-to-close">
                  子任務已全數完成，可將主工作標記完成。
                </p>
              )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {deleting && (
              <div className="delete-confirm">
                永久刪除這項工作
                {children.length ? `及 ${children.length} 個子任務` : ""}？
                <div>
                  <button type="button" onClick={() => setDeleting(false)}>
                    取消刪除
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
          <footer className="inline-editor-actions">
            <button
              type="button"
              className="icon-button danger"
              aria-label="刪除工作"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={14} />
            </button>
            <div className="spacer" />
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="primary">
              {busy ? "儲存中…" : "儲存工作"}
            </button>
          </footer>
        </fieldset>
      </form>
    </section>
  );
}
function newOwner(): Assignee {
  return {
    id: crypto.randomUUID(),
    name: "",
    kind: "colleague",
    archived: false,
    avatar: "person",
    avatar_color: "#525252",
  };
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
  const [projectDraft, setProjectDraft] = useState<Project | null>(null);
  const [owner, setOwner] = useState<Assignee>(newOwner),
    [error, setError] = useState("");
  const projects = kind === "projects";
  return (
    <Dialog
      title={projects ? "專案管理" : "OWNER 管理"}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="manager-body">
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
            className="owner-manager-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!owner.name.trim()) return;
              try {
                await onSave({ ...owner, name: owner.name.trim() });
                setOwner(newOwner());
                setError("");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <fieldset disabled={busy}>
              <div className="owner-manager-name">
                <Avatar owner={owner} />
                <label>
                  OWNER 名稱
                  <input
                    required
                    value={owner.name}
                    onChange={(e) =>
                      setOwner((o) => ({ ...o, name: e.target.value }))
                    }
                  />
                </label>
                <label>
                  類型
                  <select
                    aria-label="OWNER 類型"
                    value={owner.kind}
                    onChange={(e) =>
                      setOwner((o) => ({
                        ...o,
                        kind: e.target.value as Assignee["kind"],
                      }))
                    }
                  >
                    <option value="self">自己</option>
                    <option value="colleague">同事</option>
                    <option value="vendor">廠商</option>
                  </select>
                </label>
              </div>
              <AvatarSettings owner={owner} onChange={setOwner} />
              <div className="owner-manager-actions">
                <button type="button" onClick={() => setOwner(newOwner())}>
                  重設
                </button>
                <button className="primary" type="submit">
                  {data.assignees.some((o) => o.id === owner.id)
                    ? "更新 OWNER"
                    : "新增 OWNER"}
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="manager-list">
          {data[kind].map((item) => (
            <div key={item.id}>
              {"avatar" in item && <Avatar owner={item} />}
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
                  "color" in item ? setProjectDraft(item) : setOwner(item);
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
