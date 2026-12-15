import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, StickyNote } from "lucide-react";
import { format } from "date-fns";
import { TaskPopover } from "./Gantt";
import PlannerDialog, { usePlannerMobile } from "./PlannerDialog";
import { OwnerPicker } from "./Owner";
import TaskStatePicker from "./TaskStatePicker";
import { newDailyTask } from "./daily";
import {
  clockText,
  deadlineChoices,
  defaultPlan,
  effectivePlan,
  resolveDeadline,
  scheduleDay,
  workBlocks,
} from "./planner";
import type { Capacity, PlannedPart } from "./planner";
import { applyTaskState, childrenOf, leafTaskState, taskState } from "./tasks";
import { taskStateOptions } from "./types";
import type { DailyPlan, DeadlineChoice, Snapshot, Task } from "./types";
import "./daily-tasks.css";

type Save = (
  task: Task,
  plan: DailyPlan,
  updateTask?: boolean,
) => Promise<void>;
type Entry = { task: Task; plan: DailyPlan };
const timeText = (minutes: number) =>
  `${Math.floor(minutes / 60) || ""}${minutes >= 60 ? " 小時" : ""}${minutes % 60 || !minutes ? ` ${minutes % 60} 分鐘` : ""}`.trim();
const presets = [5, 10, 15, 30, 45, 60, 90, 120];

function DeadlineSelect({
  value,
  onChange,
}: {
  value: DeadlineChoice;
  onChange(value: DeadlineChoice): void;
}) {
  return (
    <select
      aria-label="何時完成"
      value={value}
      onChange={(e) => onChange(e.target.value as DeadlineChoice)}
    >
      {Object.entries(deadlineChoices).map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  );
}

export default function DailyTasks({
  data,
  now,
  busy,
  focusToken,
  onFocusHandled,
  caps,
  onCaps,
  onSave,
  onDelete,
}: {
  data: Snapshot;
  now: Date;
  busy: boolean;
  focusToken: number;
  onFocusHandled(): void;
  caps: Capacity;
  onCaps(value: Capacity): void;
  onSave: Save;
  onDelete(task: Task): Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const mobile = usePlannerMobile();
  const [captureOpen, setCaptureOpen] = useState(false);
  const captureId = useId();
  const [dispatcher, setDispatcher] = useState<string | null>(null);
  const [choice, setChoice] = useState<DeadlineChoice>("today");
  const [duration, setDuration] = useState("15");
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<{ id: string; anchor: string } | null>(
    null,
  );
  const [showDone, setShowDone] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [family, setFamily] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null),
    scroller = useRef<HTMLDivElement>(null);
  const captureFocusRequested = useRef(false);
  useLayoutEffect(() => {
    if (focusToken && mobile && !captureOpen) {
      setCaptureOpen(true);
      return;
    }
    if (focusToken || captureFocusRequested.current) {
      if (mobile) input.current?.scrollIntoView({ block: "nearest" });
      input.current?.focus({ preventScroll: true });
    }
    captureFocusRequested.current = false;
    if (focusToken) onFocusHandled();
  }, [focusToken, mobile, captureOpen, onFocusHandled]);
  const schedule = useMemo(
    () =>
      scheduleDay(
        data.tasks,
        data.dailyPlans ?? [],
        data.fixedEvents ?? [],
        now,
        caps,
      ),
    [data.tasks, data.dailyPlans, data.fixedEvents, now, caps],
  );
  const urgentWithoutEstimate = schedule.unestimated.filter(
    ({ plan }) =>
      plan.deadline_choice === "immediate" ||
      (plan.due_at &&
        new Date(plan.due_at) <
          new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)),
  );
  const byId = new Map(data.dailyPlans?.map((plan) => [plan.id, plan]));
  const editing = data.tasks.find((task) => task.id === editor?.id);
  const planFor = (task: Task) => effectivePlan(task, byId.get(task.id));
  const parents = data.tasks.filter(
    (task) =>
      task.task_kind === "daily" &&
      !task.parent_id &&
      data.tasks.some((child) => child.parent_id === task.id),
  );
  const running = data.dailyPlans?.find(
    (plan) =>
      plan.started_at &&
      !plan.paused &&
      plan.deadline_choice !== "inactive" &&
      data.tasks.some(
        (task) => task.id === plan.id && task.status !== "completed",
      ),
  );

  async function capture(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (busy || !title.trim()) return;
    try {
      const today = new Date();
      const estimate = Number(duration === "custom" ? custom : duration);
      const due = resolveDeadline(choice, today);
      const task = {
        ...newDailyTask(
          title,
          choice === "immediate" ? "immediate" : "today",
          today,
        ),
        assignee_id:
          data.assignees.find(
            (owner) => owner.kind === "self" && !owner.archived,
          )?.id ?? null,
      };
      await onSave(task, {
        ...defaultPlan(task),
        dispatcher_id: dispatcher,
        deadline_choice: choice,
        due_at: due,
        estimate_minutes: estimate,
        remaining_minutes: estimate,
      });
      setTitle("");
      input.current?.focus({ preventScroll: true });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function saveState(task: Task, plan: DailyPlan) {
    const done = task.status === "completed";
    const reopen = !done && plan.progress_percent === 100;
    await onSave(task, {
      ...plan,
      progress_percent: done ? 100 : reopen ? 0 : plan.progress_percent,
      remaining_minutes:
        done && plan.estimate_minutes
          ? 0
          : reopen
            ? plan.estimate_minutes
            : plan.remaining_minutes,
      completed_parts: reopen ? 0 : plan.completed_parts,
      started_at: done || reopen ? null : plan.started_at,
    });
  }
  const run = (work: Promise<void>) =>
    void work.catch(() => {
      /* workspace error banner */
    });
  const open = (task: Task, key: string) =>
    setEditor({ id: task.id, anchor: key });
  const row = (
    { task, plan }: Entry,
    key: string,
    part?: PlannedPart,
    remaining?: number,
  ) => {
    const dueDate = plan.due_at ? new Date(plan.due_at) : null;
    const overdue =
      dueDate &&
      dueDate < now &&
      task.status !== "completed" &&
      plan.deadline_choice !== "inactive";
    const dispatcher =
      data.assignees.find((owner) => owner.id === plan.dispatcher_id)?.name ||
      task.assigned_by;
    return (
      <div key={key} className="planner-row" data-task-id={key}>
        <TaskStatePicker
          task={task}
          data={data}
          busy={busy}
          onSave={(changed) => saveState(changed, plan)}
        />
        <div className="planner-copy">
          <button
            type="button"
            className="daily-title"
            title={task.title}
            onClick={(event) => {
              // Safari does not normally focus a button on a pointer click.
              event.currentTarget.focus({ preventScroll: true });
              open(task, key);
            }}
          >
            {task.title}
            {part && part.count > 1 ? ` ${part.index}/${part.count}` : ""}
            {plan.note && <StickyNote aria-label="有備註" size={13} />}
          </button>
          <small>
            {dispatcher && <span>指派：{dispatcher}</span>}
            {task.parent_id && (
              <span>
                {data.tasks.find((item) => item.id === task.parent_id)?.title}
              </span>
            )}
            <span className={overdue ? "late" : ""}>
              {overdue ? "逾期 · " : ""}
              {dueDate
                ? format(dueDate, "MM/dd HH:mm")
                : deadlineChoices[plan.deadline_choice]}
            </span>
            {plan.started_at && task.status !== "completed" && (
              <span>處理中</span>
            )}
          </small>
        </div>
        <div className="planner-effort">
          {part ? (
            <>
              {timeText(part.minutes)}
              {part.count > 1 && (
                <small>
                  {part.from}% → {part.to}%
                </small>
              )}
            </>
          ) : remaining ? (
            `剩餘 ${timeText(remaining)}`
          ) : task.status === "completed" ? (
            "100%"
          ) : plan.remaining_minutes ? (
            `${timeText(plan.remaining_minutes)} · ${plan.progress_percent}%`
          ) : (
            "—"
          )}
        </div>
        {part && (
          <div className="planner-actions">
            {part.index === plan.completed_parts + 1 && (
              <>
                {plan.started_at ? (
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(onSave(task, { ...plan, started_at: null }, false))
                    }
                  >
                    結束處理中
                  </button>
                ) : (
                  <button
                    disabled={
                      busy ||
                      (!!running &&
                        running.id !== task.id &&
                        plan.deadline_choice !== "immediate")
                    }
                    onClick={() =>
                      run(
                        onSave(
                          task,
                          { ...plan, started_at: new Date().toISOString() },
                          false,
                        ),
                      )
                    }
                  >
                    開始處理
                  </button>
                )}
                {part.count > 1 && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      const left = plan.remaining_minutes! - part.minutes;
                      run(
                        onSave(
                          left ? task : applyTaskState(task, "completed"),
                          {
                            ...plan,
                            remaining_minutes: left,
                            progress_percent: part.to,
                            completed_parts: plan.completed_parts + 1,
                            started_at: null,
                            completed_segments: [
                              ...plan.completed_segments,
                              {
                                at: new Date().toISOString(),
                                minutes: part.minutes,
                                percent: part.to,
                              },
                            ],
                          },
                          left === 0,
                        ),
                      );
                    }}
                  >
                    {part.to === 100 ? "完成整件" : "完成本段"}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };
  const group = (label: string, items: Entry[], key: string) => (
    <details className="planner-group">
      <summary>
        {label}
        <small>{items.length} 件</small>
      </summary>
      {items.length ? (
        items.map((entry) => row(entry, `${key}-${entry.task.id}`))
      ) : (
        <p className="planner-empty">目前沒有事項</p>
      )}
    </details>
  );

  const editorContent = editing && (
    <PlannerEditor
      key={editing.id}
      task={editing}
      plan={planFor(editing)}
      data={data}
      busy={busy}
      now={now}
      onClose={() => setEditor(null)}
      onSave={onSave}
      onDelete={onDelete}
    />
  );
  return (
    <section className="planner-page" aria-label="今日任務清單">
      <div className="planner-heading">
        <div>
          <h2>今日安排</h2>
          <small>
            {format(now, "MM/dd")}
            {schedule.weekend ? " · 週末建議，未執行會順延" : ""}
          </small>
        </div>
        <strong className="planner-desktop-count">
          今天完成 <b>{schedule.completed.length}</b> 件
        </strong>
        <button
          className="planner-mobile-count"
          type="button"
          aria-expanded={showDone}
          aria-label={`${showDone ? "收起" : "顯示"}已完成 · ${schedule.completed.length} 件`}
          onClick={() => setShowDone(!showDone)}
        >
          今天完成 <b>{schedule.completed.length}</b> 件{" "}
          <ChevronDown size={13} aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        className="planner-capture-toggle"
        aria-controls={captureId}
        aria-expanded={captureOpen}
        disabled={busy}
        onClick={() => {
          captureFocusRequested.current = !captureOpen;
          setCaptureOpen(!captureOpen);
        }}
      >
        {captureOpen ? (
          "收起新增表單"
        ) : (
          <>
            <Plus size={15} />
            快速新增
          </>
        )}
      </button>
      <form
        id={captureId}
        className="planner-capture"
        data-open={captureOpen}
        onSubmit={capture}
      >
        <input
          ref={input}
          aria-label="每日任務名稱"
          placeholder="記下剛交辦的事…"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <OwnerPicker
          owners={data.assignees}
          labelPrefix="指派人"
          showName
          value={dispatcher}
          onChange={setDispatcher}
          disabled={busy}
        />
        <DeadlineSelect value={choice} onChange={setChoice} />
        <div className="planner-duration">
          <select
            aria-label="預估所需時間"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          >
            {presets.map((item) => (
              <option key={item} value={item}>
                {timeText(item)}
              </option>
            ))}
            <option value="custom">自訂分鐘</option>
          </select>
          {duration === "custom" && (
            <input
              required
              type="number"
              min="1"
              max="60000"
              aria-label="自訂分鐘"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          )}
        </div>
        <button className="primary" type="submit" disabled={busy}>
          <Plus size={14} />
          加入今日任務
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
      <div className="planner-scroll" ref={scroller}>
        <button
          className="planner-done-toggle text-button"
          onClick={() => setShowDone(!showDone)}
          aria-expanded={showDone}
        >
          {showDone ? "收起" : "顯示"}已完成 · {schedule.completed.length} 件
        </button>
        {showDone && (
          <div>
            {schedule.completed.map((entry) =>
              row(entry, `done-${entry.task.id}`),
            )}
            <button
              className="text-button"
              onClick={() => setShowPast(!showPast)}
              aria-expanded={showPast}
            >
              {showPast ? "收起" : "顯示"}過往完成 · {schedule.history.length}{" "}
              件
            </button>
            {showPast &&
              schedule.history.map((entry) =>
                row(entry, `history-${entry.task.id}`),
              )}
          </div>
        )}
        <details className="planner-capacity">
          <summary>調整今日容量</summary>
          <p>可調低目前各時段的剩餘分鐘數；固定行程仍會避開。</p>
          {workBlocks.map((block) => (
            <label key={block.id}>
              {block.label}
              <input
                type="number"
                min="0"
                max={block.end - block.start}
                placeholder="自動"
                value={caps[block.id] ?? ""}
                onChange={(e) =>
                  onCaps({
                    ...caps,
                    [block.id]:
                      e.target.value === ""
                        ? undefined
                        : Math.min(
                            block.end - block.start,
                            Math.max(0, Math.trunc(+e.target.value)),
                          ),
                  })
                }
              />
            </label>
          ))}
        </details>
        {(schedule.missing.length > 0 || urgentWithoutEstimate.length > 0) && (
          <div className="planner-warning" role="status">
            <strong>必做事項需要注意</strong>
            <ul>
              {schedule.missing.map(({ task, minutes, late }) => (
                <li key={task.id}>
                  {task.title}：{late ? "期限前容量不足" : ""}
                  {late && minutes ? "；" : ""}
                  {minutes ? `今天仍缺 ${timeText(minutes)}` : ""}
                </li>
              ))}
              {urgentWithoutEstimate.map(({ task }) => (
                <li key={task.id}>
                  {task.title}：尚未估時，請至「待估時」補上
                </li>
              ))}
            </ul>
          </div>
        )}
        {schedule.blocks.map((block) => (
          <details
            key={block.id}
            className="planner-group"
            open={block.id !== "ot" || block.parts.length > 0}
          >
            <summary>
              {block.label}
              <small>
                {block.parts.reduce((sum, part) => sum + part.minutes, 0)}／
                {block.capacity} 分鐘
              </small>
            </summary>
            {block.events.length > 0 && (
              <p className="planner-bookings">
                固定行程：
                {block.events
                  .map(
                    (event) =>
                      `${clockText(event.start_minute)}–${clockText(event.end_minute)} ${event.title}`,
                  )
                  .join("、")}
              </p>
            )}
            {block.parts.map((part) =>
              row(part, `${block.id}-${part.task.id}`, part),
            )}
            {!block.parts.length && (
              <p className="planner-empty">
                {block.id === "ot" ? "沒有建議加班事項" : "沒有安排事項"}
              </p>
            )}
          </details>
        ))}
        <details className="planner-group">
          <summary>
            待安排／延後處理<small>{schedule.queued.length} 件</small>
          </summary>
          {schedule.queued.length ? (
            schedule.queued.map((entry) =>
              row(entry, `queue-${entry.task.id}`, undefined, entry.remaining),
            )
          ) : (
            <p className="planner-empty">目前沒有事項</p>
          )}
        </details>
        {group("待估時", schedule.unestimated, "estimate")}
        {group("等待回覆／暫不安排", schedule.waiting, "wait")}
        {group("待啟動", schedule.inactive, "inactive")}
        {parents.length > 0 && (
          <details className="planner-group">
            <summary>
              含子任務的每日主工作<small>{parents.length} 件</small>
            </summary>
            {parents.map((task) => (
              <div key={task.id}>
                {row({ task, plan: planFor(task) }, `parent-${task.id}`)}
                <div className="planner-family">
                  {childrenOf(data.tasks, task.id).map((child) =>
                    row(
                      { task: child, plan: planFor(child) },
                      `child-${child.id}`,
                    ),
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setFamily(family === task.id ? null : task.id)
                    }
                  >
                    新增子任務
                  </button>
                  {family === task.id && (
                    <ChildCapture
                      task={task}
                      plan={planFor(task)}
                      busy={busy}
                      onSave={onSave}
                    />
                  )}
                </div>
              </div>
            ))}
          </details>
        )}
        {editor &&
          editing &&
          (mobile ? (
            <PlannerDialog
              title={`編輯工作 ${editing.title}`}
              onClose={() => setEditor(null)}
            >
              {editorContent}
            </PlannerDialog>
          ) : (
            <TaskPopover
              desktop
              taskId={editor.anchor}
              title={editing.title}
              scroller={scroller.current}
              listWidth={0}
              headerOffset={0}
              onClose={() => setEditor(null)}
              mobileStyle={{}}
            >
              {editorContent}
            </TaskPopover>
          ))}
      </div>
    </section>
  );
}

function ChildCapture({
  task,
  plan,
  busy,
  onSave,
  onCreated,
}: Entry & { busy: boolean; onSave: Save; onCreated?(): void }) {
  const [name, setName] = useState("");
  const [estimate, setEstimate] = useState("15");
  return (
    <form
      className="planner-child-capture"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!name.trim()) return;
        const child = newDailyTask(
          name,
          task.daily_urgency ?? "today",
          new Date(),
          "",
          task,
        );
        try {
          await onSave(child, {
            ...defaultPlan(child),
            dispatcher_id: plan.dispatcher_id,
            due_at: plan.due_at,
            deadline_choice: plan.deadline_choice,
            estimate_minutes: +estimate,
            remaining_minutes: +estimate,
          });
          setName("");
          onCreated?.();
        } catch {
          /* workspace banner */
        }
      }}
    >
      <input
        required
        placeholder="子任務名稱"
        aria-label="子任務名稱"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        type="number"
        min="1"
        max="60000"
        required
        aria-label="子任務預估分鐘"
        value={estimate}
        onChange={(e) => setEstimate(e.target.value)}
      />
      <button type="submit" disabled={busy}>
        加入子任務
      </button>
    </form>
  );
}

function PlannerEditor({
  task,
  plan,
  data,
  busy,
  now,
  onSave,
  onDelete,
  onClose,
}: Entry & {
  data: Snapshot;
  busy: boolean;
  now: Date;
  onSave: Save;
  onDelete(task: Task): Promise<void>;
  onClose(): void;
}) {
  const derived = childrenOf(data.tasks, task.id).length > 0;
  const [title, setTitle] = useState(task.title);
  const [draft, setDraft] = useState(plan);
  const originalDueText = plan.due_at
    ? format(new Date(plan.due_at), "yyyy-MM-dd'T'HH:mm")
    : "";
  const [dueText, setDueText] = useState(originalDueText);
  const [estimate, setEstimate] = useState(
    String(plan.remaining_minutes || plan.estimate_minutes || ""),
  );
  const [state, setState] = useState(leafTaskState(task));
  const [child, setChild] = useState(false),
    [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const change = (patch: Partial<DailyPlan>) =>
    setDraft((previous) => ({ ...previous, ...patch }));
  return (
    <div className="planner-editor">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!title.trim()) return;
          try {
            const next =
              state && state !== leafTaskState(task) && !derived
                ? applyTaskState(task, state)
                : task;
            const done = !derived && next.status === "completed";
            const remaining = estimate ? +estimate : null;
            const reopened = task.status === "completed" && !done && !derived;
            const total =
              remaining === plan.remaining_minutes &&
              plan.progress_percent === draft.progress_percent
                ? plan.estimate_minutes
                : remaining === null
                  ? null
                  : Math.min(
                      60000,
                      Math.ceil(
                        remaining /
                          Math.max(
                            0.01,
                            1 - (reopened ? 0 : draft.progress_percent) / 100,
                          ),
                      ),
                    );
            await onSave(
              { ...next, title: title.trim() },
              {
                ...draft,
                due_at:
                  dueText === originalDueText
                    ? plan.due_at
                    : dueText
                      ? new Date(dueText).toISOString()
                      : null,
                estimate_minutes: done
                  ? (plan.estimate_minutes ?? remaining)
                  : total,
                remaining_minutes: done && remaining !== null ? 0 : remaining,
                progress_percent: done
                  ? 100
                  : reopened
                    ? 0
                    : draft.progress_percent,
                completed_parts: reopened ? 0 : draft.completed_parts,
                started_at:
                  done || draft.paused || draft.deadline_choice === "inactive"
                    ? null
                    : draft.started_at,
              },
              next.status !== task.status ||
                next.health_status !== task.health_status ||
                title.trim() !== task.title,
            );
            onClose();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label>
            任務名稱
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            備註
            <textarea
              aria-label="備註"
              rows={4}
              maxLength={10000}
              placeholder={task.notes || task.description || "輸入備註…"}
              value={draft.note}
              onChange={(e) => change({ note: e.target.value })}
            />
          </label>
          {(task.notes || task.description) && (
            <details>
              <summary>原有工作內容／備註</summary>
              <p className="planner-original">
                {[task.description, task.notes].filter(Boolean).join("\n")}
              </p>
            </details>
          )}
          <div className="planner-editor-fields">
            <div>
              <span>指派人</span>
              <OwnerPicker
                owners={data.assignees}
                labelPrefix="指派人"
                showName
                value={draft.dispatcher_id}
                onChange={(dispatcher_id) => change({ dispatcher_id })}
              />
            </div>
            <label>
              何時完成
              <DeadlineSelect
                value={draft.deadline_choice}
                onChange={(value) => {
                  try {
                    const due = resolveDeadline(value, now);
                    setDueText(
                      due ? format(new Date(due), "yyyy-MM-dd'T'HH:mm") : "",
                    );
                    change({ deadline_choice: value });
                    setError("");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              />
            </label>
            {draft.deadline_choice !== "inactive" && (
              <label>
                完成期限
                <input
                  type="datetime-local"
                  value={dueText}
                  onChange={(e) => setDueText(e.target.value)}
                />
              </label>
            )}
            {!derived && (
              <label>
                剩餘預估分鐘
                <input
                  type="number"
                  min="1"
                  max="60000"
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                />
              </label>
            )}
            {!derived && task.status !== "completed" && (
              <label>
                完成度 (%)
                <input
                  type="number"
                  min="0"
                  max="99"
                  value={draft.progress_percent}
                  onChange={(e) =>
                    change({ progress_percent: +e.target.value })
                  }
                />
              </label>
            )}
            <label>
              安排狀態
              <select
                value={draft.paused ? "wait" : "normal"}
                onChange={(e) => change({ paused: e.target.value === "wait" })}
              >
                <option value="normal">可安排</option>
                <option value="wait">等待回覆／暫不安排</option>
              </select>
            </label>
            {derived ? (
              <output>
                主工作狀態：
                {taskState(task, data.tasks)
                  ? taskStateOptions[taskState(task, data.tasks)!].label
                  : "未設定"}
                （自動）
              </output>
            ) : (
              <label>
                任務狀態
                <select
                  value={state ?? ""}
                  onChange={(e) =>
                    setState((e.target.value || null) as typeof state)
                  }
                >
                  {!state && <option value="">未設定</option>}
                  {Object.entries(taskStateOptions).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value.symbol} {value.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="planner-editor-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button className="primary" type="submit" disabled={busy}>
            儲存任務
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!deleting) return setDeleting(true);
              try {
                await onDelete(task);
                onClose();
              } catch {
                /* workspace banner */
              }
            }}
          >
            {deleting ? "確認刪除" : "刪除"}
          </button>
        </div>
      </form>
      {!task.parent_id && (
        <div className="planner-child-editor">
          <button
            type="button"
            disabled={busy}
            aria-expanded={child}
            onClick={() => setChild(!child)}
          >
            新增子任務
          </button>
          {child && (
            <ChildCapture
              task={task}
              plan={plan}
              busy={busy}
              onSave={onSave}
              onCreated={onClose}
            />
          )}
        </div>
      )}
      {plan.completed_segments.length > 0 && (
        <details>
          <summary>已完成工作段</summary>
          <ul>
            {plan.completed_segments.map((segment, index) => (
              <li key={index}>
                {format(new Date(segment.at), "MM/dd HH:mm")} ·{" "}
                {timeText(segment.minutes)} · {segment.percent}%
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
