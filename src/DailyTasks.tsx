import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Zap } from "lucide-react";
import { format, isSameDay, startOfDay } from "date-fns";
import { TaskEditor } from "./Dialogs";
import { TaskPopover } from "./Gantt";
import { OwnerPicker } from "./Owner";
import TaskStatePicker from "./TaskStatePicker";
import { dailyDeadline, groupedDailyTasks } from "./daily";
import { childrenOf, taskProgress } from "./tasks";
import type { DailyUrgency, Snapshot, Task } from "./types";
import "./daily-tasks.css";

export default function DailyTasks({
  data,
  now,
  busy,
  focusToken,
  onCreate,
  onSave,
  onDelete,
}: {
  data: Snapshot;
  now: Date;
  busy: boolean;
  focusToken: number;
  onCreate(
    title: string,
    urgency: DailyUrgency,
    dueTime?: string,
    parent?: Task,
  ): Promise<Task | null>;
  onSave(task: Task): Promise<void>;
  onDelete(task: Task): Promise<void>;
}) {
  const [title, setTitle] = useState(""),
    [urgency, setUrgency] = useState<DailyUrgency>("today"),
    [time, setTime] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null),
    scroller = useRef<HTMLDivElement>(null),
    creating = useRef(false);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, [focusToken]);
  const groups = groupedDailyTasks(data.tasks, now),
    count = groups.reduce((total, group) => total + group.tasks.length, 0);
  const editing = data.tasks.find((task) => task.id === editingId);
  const taskRow = (task: Task, isChild = false) => {
    const children = childrenOf(data.tasks, task.id),
      done = task.status === "completed";
    const timestamp =
      done && task.completed_at ? task.completed_at : task.planned_end;
    const familyLate =
      !isChild &&
      dailyDeadline(task, data.tasks) < startOfDay(now).getTime() &&
      Date.parse(task.planned_end) >= startOfDay(now).getTime();
    const childEarlier =
      !isChild &&
      !done &&
      dailyDeadline(task, data.tasks) < Date.parse(task.planned_end);
    const project = data.projects.find((item) => item.id === task.project_id);
    return (
      <div
        className={`daily-row ${isChild ? "daily-child" : ""} ${done ? "is-done" : ""}`}
        data-task-id={task.id}
        data-parent-id={task.parent_id || ""}
        data-due-date={task.planned_end}
      >
        {isChild ? (
          <span className="daily-child-indent" aria-hidden="true" />
        ) : (
          <button
            type="button"
            className="icon-button daily-expand"
            aria-label={`${expanded.has(task.id) ? "收合" : "展開"}每日子任務 ${task.title}`}
            aria-expanded={expanded.has(task.id)}
            onClick={() =>
              setExpanded((previous) => {
                const next = new Set(previous);
                if (next.has(task.id)) next.delete(task.id);
                else next.add(task.id);
                return next;
              })
            }
          >
            {expanded.has(task.id) ? (
              <ChevronDown size={14} />
            ) : (
              <ChevronRight size={14} />
            )}
          </button>
        )}
        <TaskStatePicker task={task} data={data} busy={busy} onSave={onSave} />
        <div className="daily-task-copy">
          <button
            type="button"
            className="daily-title"
            title={task.title}
            aria-label={`編輯每日任務 ${task.title}`}
            onClick={() => setEditingId(task.id)}
          >
            {task.title}
          </button>
          {!isChild && (
            <div className="daily-task-meta">
              <span>
                {task.task_kind === "daily" ? "每日任務" : "專案工作"}
                {project ? ` · ${project.name}` : ""}
              </span>
              {task.daily_urgency === "immediate" && (
                <span className="daily-urgent">
                  <Zap size={10} />
                  立即處理
                </span>
              )}
              {task.assigned_by && <span>交辦：{task.assigned_by}</span>}
              {children.length > 0 && (
                <span>
                  {
                    children.filter((item) => item.status === "completed")
                      .length
                  }
                  /{children.length} · {taskProgress(task, data.tasks)}%
                </span>
              )}
              {familyLate && <span className="late">含逾期子任務</span>}
              {childEarlier && !familyLate && (
                <span>
                  子任務最早{" "}
                  {format(
                    new Date(dailyDeadline(task, data.tasks)),
                    "MM/dd HH:mm",
                  )}
                </span>
              )}
            </div>
          )}
        </div>
        <OwnerPicker
          owners={data.assignees}
          value={task.assignee_id}
          disabled={busy}
          labelPrefix="每日 OWNER"
          onChange={(id) => onSave({ ...task, assignee_id: id })}
        />
        <time
          className={`daily-due ${!done && Date.parse(task.planned_end) < now.getTime() ? "late" : ""}`}
          dateTime={timestamp}
          title={`${done ? "完成" : "期限"} ${format(new Date(timestamp), "yyyy-MM-dd HH:mm")}`}
        >
          {done ? "完成 " : ""}
          {isSameDay(new Date(timestamp), now)
            ? "今天"
            : format(new Date(timestamp), "MM/dd")}{" "}
          {format(new Date(timestamp), "HH:mm")}
        </time>
      </div>
    );
  };
  return (
    <section className="daily-view" aria-label="今日任務清單">
      <div className="daily-heading">
        <div>
          <h2>
            今日任務<span>{format(now, "MM/dd")}</span>
          </h2>
          <p>臨時交辦與今天到期的專案工作。逾期不會消失。</p>
        </div>
        <small>{count} 項工作</small>
      </div>
      <form
        className="daily-quick-add"
        onSubmit={async (event) => {
          event.preventDefault();
          if (creating.current || busy || !title.trim()) return;
          creating.current = true;
          try {
            const task = await onCreate(title, urgency, time);
            if (task) {
              setTitle("");
              setTime("");
              input.current?.focus({ preventScroll: true });
            }
          } finally {
            creating.current = false;
          }
        }}
      >
        <input
          ref={input}
          className="daily-quick-title"
          aria-label="每日任務名稱"
          placeholder="記下剛交辦的事…"
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={busy}
        />
        <select
          aria-label="每日任務急迫程度"
          value={urgency}
          onChange={(event) => setUrgency(event.target.value as DailyUrgency)}
          disabled={busy}
        >
          <option value="today">今日完成</option>
          <option value="immediate">立即處理</option>
        </select>
        <label className="daily-quick-time">
          幾點前
          <input
            aria-label="今日完成時間"
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            disabled={busy}
          />
        </label>
        <button className="primary" type="submit" disabled={busy}>
          <Plus size={14} />
          加入今日任務
        </button>
      </form>
      <div className="daily-scroll" ref={scroller}>
        {count === 0 && (
          <p className="daily-empty">
            今天沒有待辦事項。先記下一項臨時交辦吧。
          </p>
        )}
        {groups.map((group) => (
          <section
            className={`daily-group daily-group-${group.id}`}
            aria-label={group.label}
            key={group.id}
          >
            <h3>
              <span className="daily-group-dot" />
              {group.label}
              <small>{group.tasks.length}</small>
            </h3>
            {group.tasks.length === 0 ? (
              <p className="daily-group-empty">目前沒有任務</p>
            ) : (
              group.tasks.map((task) => (
                <div className="daily-family" key={task.id}>
                  {taskRow(task)}
                  {expanded.has(task.id) && (
                    <div
                      className="daily-children"
                      aria-label={`${task.title} 的子任務`}
                    >
                      {childrenOf(data.tasks, task.id).map((item) => (
                        <div key={item.id}>{taskRow(item, true)}</div>
                      ))}
                      <DailyChildAdd
                        task={task}
                        busy={busy}
                        onCreate={onCreate}
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        ))}
        {editing && (
          <TaskPopover
            desktop
            taskId={editing.id}
            title={editing.title}
            scroller={scroller.current}
            listWidth={0}
            headerOffset={0}
            onClose={() => setEditingId(null)}
            mobileStyle={{}}
          >
            <TaskEditor
              key={editing.id}
              task={editing}
              data={data}
              busy={busy}
              dailyView
              plotOnly
              onClose={() => setEditingId(null)}
              onSave={async (task) => {
                await onSave(task);
                setEditingId(null);
              }}
              onDelete={async (task) => {
                await onDelete(task);
                setEditingId(null);
              }}
            />
          </TaskPopover>
        )}
      </div>
    </section>
  );
}

function DailyChildAdd({
  task,
  busy,
  onCreate,
}: {
  task: Task;
  busy: boolean;
  onCreate(
    title: string,
    urgency: DailyUrgency,
    dueTime?: string,
    parent?: Task,
  ): Promise<Task | null>;
}) {
  const [title, setTitle] = useState(""),
    pending = useRef(false);
  return (
    <form
      className="daily-child-add"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || pending.current || !title.trim()) return;
        pending.current = true;
        try {
          if (await onCreate(title, task.daily_urgency || "today", "", task))
            setTitle("");
        } finally {
          pending.current = false;
        }
      }}
    >
      <Plus size={12} />
      <input
        aria-label={`新增子任務名稱 ${task.title}`}
        placeholder="新增子任務…"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        required
        disabled={busy}
      />
      <button type="submit" disabled={busy}>
        新增子任務
      </button>
    </form>
  );
}
