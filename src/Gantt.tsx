import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import {
  addDays,
  differenceInCalendarDays,
  format,
  isWeekend,
  startOfDay,
} from "date-fns";
import { AlertTriangle, Check, Pencil, X } from "lucide-react";
import type { Project, Snapshot, Task } from "./types";
import { statuses } from "./types";
import { TaskEditor } from "./Dialogs";
import ProjectEditor from "./ProjectEditor";
import { drStatuses, projectCode } from "./project";
import {
  dateToX,
  DAYS,
  isOverdue,
  ROW_HEIGHT,
  shiftDate,
  timelineStart,
} from "./time";

interface Props {
  tasks: Task[];
  data: Snapshot;
  now: Date;
  dayWidth: number;
  todayToken: number;
  busy: boolean;
  quickId: string | null;
  onQuickDone(): void;
  onSave(task: Task, update?: string): Promise<void>;
  onDelete(task: Task): Promise<void>;
  onSaveProject(project: Project): Promise<void>;
  onReschedule(task: Task): Promise<void>;
  following: boolean;
  setFollowing(value: boolean): void;
}
export default function Gantt(props: Props) {
  const {
    tasks,
    data,
    now,
    dayWidth,
    todayToken,
    quickId,
    onQuickDone,
    onSave,
    onDelete,
    onSaveProject,
    onReschedule,
    following,
    setFollowing,
    busy,
  } = props;
  const { projects, assignees } = data;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTab, setEditTab] = useState<"task" | "project">("task");
  const onSelect = (task: Task) => {
    setEditingId(task.id);
    setEditTab("task");
  };
  const scroll = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({
    width: 1000,
    height: 600,
    left: 332,
  });
  const [scrollX, setScrollX] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const [drag, setDrag] = useState<{
    id: string;
    mode: string;
    origin: number;
    days: number;
  } | null>(null);
  const dragRef = useRef(drag);
  const moved = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const day = format(now, "yyyy-MM-dd");
  const earliest = tasks.reduce(
    (min, task) => Math.min(min, Date.parse(task.planned_start)),
    Infinity,
  );
  const latest = tasks.reduce(
    (max, task) => Math.max(max, Date.parse(task.planned_end)),
    -Infinity,
  );
  const start = useMemo(() => {
    const baseline = timelineStart(new Date(day + "T12:00:00"));
    return Number.isFinite(earliest) && earliest < baseline.getTime()
      ? addDays(startOfDay(new Date(earliest)), -30)
      : baseline;
  }, [day, earliest]);
  const dayCount = Math.max(
    DAYS,
    differenceInCalendarDays(addDays(startOfDay(now), 365), start) + 1,
    Number.isFinite(latest)
      ? differenceInCalendarDays(new Date(latest), start) + 31
      : 0,
  );
  const todayX = dateToX(startOfDay(now), start, dayWidth);
  const target = useRef<number | null>(null);
  const lastTodayToken = useRef(todayToken);
  const previous = useRef({ width: dayWidth, start: start.getTime() });
  const virtualizer = useVirtualizer({
    count: tasks.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => tasks[index].id,
    rangeExtractor: (range) => {
      const indices = defaultRangeExtractor(range);
      for (const id of [editingId, quickId]) {
        const index = tasks.findIndex((t) => t.id === id);
        if (index >= 0) indices.push(index);
      }
      return [...new Set(indices)].sort((a, b) => a - b);
    },
    overscan: 8,
    scrollMargin: 68,
    scrollPaddingStart: 68,
  });
  useLayoutEffect(() => {
    const id = quickId || editingId;
    if (!id) return;
    const index = tasks.findIndex((t) => t.id === id);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: "auto" });
  }, [quickId, editingId, tasks, virtualizer]);
  useLayoutEffect(() => {
    const node = scroll.current!;
    const observer = new ResizeObserver(() =>
      setDimensions({
        width: node.clientWidth,
        height: node.clientHeight,
        left: matchMedia("(max-width: 700px)").matches ? 168 : 332,
      }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const center = useCallback(() => {
    const node = scroll.current;
    if (!node) return;
    target.current = Math.max(
      0,
      todayX - (dimensions.width - dimensions.left) / 2,
    );
    node.scrollLeft = target.current;
    setScrollX(node.scrollLeft);
  }, [todayX, dimensions]);
  useLayoutEffect(() => {
    if (following) center();
    else if (scroll.current) {
      const old = previous.current;
      const half = (dimensions.width - dimensions.left) / 2;
      const days = (scroll.current.scrollLeft + half) / old.width;
      const date = addDays(new Date(old.start), Math.floor(days));
      const x = dateToX(date, start, dayWidth) + (days % 1) * dayWidth;
      target.current = Math.max(0, x - half);
      scroll.current.scrollLeft = target.current;
      setScrollX(scroll.current.scrollLeft);
    }
    previous.current = { width: dayWidth, start: start.getTime() };
  }, [dayWidth, start, dimensions, center, following]);
  useLayoutEffect(() => {
    if (lastTodayToken.current !== todayToken) {
      center();
      lastTodayToken.current = todayToken;
    }
  }, [todayToken, center]);
  const first = Math.max(0, Math.floor(scrollX / dayWidth) - 2);
  const last = Math.min(
    dayCount,
    Math.ceil((scrollX + dimensions.width) / dayWidth) + 2,
  );
  const days = Array.from(
    { length: Math.max(0, last - first) },
    (_, i) => first + i,
  );
  const grid = (
    <>
      {days.map((i) => {
        const date = addDays(start, i);
        return (
          <div
            key={i}
            className={`grid-day ${isWeekend(date) ? "weekend" : ""}`}
            style={{ left: dimensions.left + i * dayWidth, width: dayWidth }}
          />
        );
      })}
    </>
  );
  function begin(event: PointerEvent, task: Task, mode: string) {
    if (event.pointerType === "touch") {
      touchStart.current = { x: event.clientX, y: event.clientY };
      moved.current = false;
      return;
    }
    if (busy || event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    moved.current = false;
    const next = { id: task.id, mode, origin: event.clientX, days: 0 };
    dragRef.current = next;
    setDrag(next);
  }
  function move(event: PointerEvent) {
    if (event.pointerType === "touch" && touchStart.current) {
      if (
        Math.hypot(
          event.clientX - touchStart.current.x,
          event.clientY - touchStart.current.y,
        ) > 8
      )
        moved.current = true;
      return;
    }
    const current = dragRef.current;
    if (!current) return;
    const diff = event.clientX - current.origin;
    if (Math.abs(diff) > 5) moved.current = true;
    const next = { ...current, days: Math.round(diff / dayWidth) };
    dragRef.current = next;
    setDrag(next);
  }
  function preview(task: Task) {
    if (!drag || drag.id !== task.id) return task;
    const updated = { ...task };
    if (drag.mode !== "end")
      updated.planned_start = shiftDate(task.planned_start, drag.days);
    if (drag.mode !== "start")
      updated.planned_end = shiftDate(task.planned_end, drag.days);
    return new Date(updated.planned_end) >= new Date(updated.planned_start)
      ? updated
      : task;
  }
  function end(event: PointerEvent, task: Task) {
    if (event.pointerType === "touch") {
      if (touchStart.current && !moved.current) onSelect(task);
      touchStart.current = null;
      return;
    }
    if (!dragRef.current) return;
    event.stopPropagation();
    const changed = preview(task);
    dragRef.current = null;
    setDrag(null);
    if (
      changed.planned_start !== task.planned_start ||
      changed.planned_end !== task.planned_end
    )
      void onReschedule(changed);
    else if (!moved.current) onSelect(task);
  }
  return (
    <div
      className="gantt"
      ref={scroll}
      role="region"
      aria-label="工作甘特圖，可水平與垂直捲動"
      tabIndex={0}
      onScroll={(e) => {
        const left = e.currentTarget.scrollLeft;
        setScrollX(left);
        setScrollY(e.currentTarget.scrollTop);
        if (
          following &&
          target.current !== null &&
          Math.abs(left - target.current) > 2
        )
          setFollowing(false);
      }}
    >
      <div
        className="gantt-content"
        style={{
          width: dimensions.left + dayCount * dayWidth,
          minHeight: "100%",
        }}
      >
        <div className="timeline-header">
          <div className="fixed-label header-label">
            <span>
              工作項目 <small>{tasks.length}</small>
            </span>
            <span>負責人</span>
          </div>
          {days.map((i) => {
            const date = addDays(start, i);
            return (
              <div
                key={i}
                className={`date-cell ${isWeekend(date) ? "muted" : ""}`}
                style={{
                  left: dimensions.left + i * dayWidth,
                  width: dayWidth,
                }}
              >
                {(dayWidth >= 40 ||
                  date.getDate() === 1 ||
                  date.getDay() === 1) && (
                  <>
                    <span>{format(date, dayWidth >= 40 ? "M月" : "M/d")}</span>
                    <strong>
                      {dayWidth >= 40 ? format(date, "d") : ""}{" "}
                      <small>
                        {dayWidth >= 65
                          ? ["日", "一", "二", "三", "四", "五", "六"][
                              date.getDay()
                            ]
                          : ""}
                      </small>
                    </strong>
                  </>
                )}
              </div>
            );
          })}
          <div
            className="today-label"
            style={{ left: dimensions.left + todayX }}
          >
            今天 {format(now, "MM/dd")}
          </div>
        </div>
        <div
          className="timeline-body"
          style={{
            height: Math.max(
              virtualizer.getTotalSize(),
              dimensions.height - 68,
            ),
          }}
        >
          {grid}
          <div
            className="today-line"
            style={{ left: dimensions.left + todayX }}
          />
          {!tasks.length && (
            <div
              className="empty-timeline"
              style={{
                left: dimensions.left + scrollX,
                width: Math.max(180, dimensions.width - dimensions.left),
              }}
            >
              目前沒有符合條件的工作
              <br />
              <small>新增工作，或調整上方篩選條件</small>
            </div>
          )}
          {virtualizer.getVirtualItems().map((item) => {
            const task = tasks[item.index],
              shown = preview(task);
            const x = dateToX(shown.planned_start, start, dayWidth);
            const endX = dateToX(shown.planned_end, start, dayWidth);
            const status = statuses[task.status];
            const project = projects.find((p) => p.id === task.project_id);
            const rowY = item.start - scrollY;
            const spaceBelow = dimensions.height - rowY - ROW_HEIGHT;
            const spaceAbove = rowY - 68;
            const above = spaceBelow < 240 && spaceAbove > spaceBelow;
            const panelHeight = Math.max(
              120,
              Math.min(480, (above ? spaceAbove : spaceBelow) - 2),
            );
            return (
              <div
                className={`task-row ${editingId === task.id ? "is-editing" : ""}`}
                key={task.id}
                style={{
                  height: item.size,
                  transform: `translateY(${item.start - 68}px)`,
                }}
              >
                <div
                  className={`fixed-label task-left ${editingId === task.id ? "is-editing" : ""}`}
                >
                  <div className="task-label">
                    <span className="task-copy">
                      {quickId === task.id ? (
                        <QuickTitle
                          task={task}
                          busy={busy}
                          onSave={onSave}
                          onDone={onQuickDone}
                        />
                      ) : (
                        <button
                          className="task-title"
                          onClick={() => onSelect(task)}
                          title={task.title}
                        >
                          <i
                            className="status-dot"
                            style={{ background: status.color }}
                          />
                          {task.title}
                        </button>
                      )}
                      <small>
                        <i style={{ background: project?.color || "#777" }} />
                        {project?.name || "未分類"}
                        {project?.dr_status && (
                          <button
                            className="dr-badge"
                            style={{
                              color: drStatuses[project.dr_status].color,
                            }}
                            title={`${projectCode(project)} ${drStatuses[project.dr_status].label}`}
                            onClick={() => {
                              setEditingId(task.id);
                              setEditTab("project");
                            }}
                          >
                            {drStatuses[project.dr_status].symbol}{" "}
                            {projectCode(project)}
                          </button>
                        )}
                        {isOverdue(task, now) && <em>逾期</em>}
                      </small>
                    </span>
                    <span className="assignee-cell">
                      {assignees.find((a) => a.id === task.assignee_id)?.name ||
                        "未指派"}
                    </span>
                    <button
                      className="icon-button row-edit"
                      aria-label={`${editingId === task.id ? "收起" : "編輯"}工作 ${task.title}`}
                      disabled={busy || quickId === task.id}
                      onClick={() => {
                        if (editingId === task.id) setEditingId(null);
                        else onSelect(task);
                      }}
                    >
                      {editingId === task.id ? (
                        <X size={13} />
                      ) : (
                        <Pencil size={13} />
                      )}
                    </button>
                  </div>
                  {editingId === task.id && (
                    <div
                      className="inline-panel"
                      style={{
                        height: panelHeight,
                        ...(above ? { top: "auto", bottom: ROW_HEIGHT } : {}),
                      }}
                    >
                      <div className="inline-tabs">
                        <button
                          className={editTab === "task" ? "selected" : ""}
                          onClick={() => setEditTab("task")}
                        >
                          工作
                        </button>
                        {project && (
                          <button
                            className={editTab === "project" ? "selected" : ""}
                            onClick={() => setEditTab("project")}
                          >
                            專案 · {project.name}
                          </button>
                        )}
                      </div>
                      {editTab === "project" && project ? (
                        <ProjectEditor
                          key={project.id}
                          project={project}
                          assignees={assignees}
                          busy={busy}
                          onClose={() => setEditingId(null)}
                          onSave={onSaveProject}
                        />
                      ) : (
                        <TaskEditor
                          key={task.id}
                          task={task}
                          data={data}
                          busy={busy}
                          onClose={() => setEditingId(null)}
                          onSave={async (value, update) => {
                            await onSave(value, update);
                            setEditingId(null);
                          }}
                          onDelete={async (value) => {
                            await onDelete(value);
                            setEditingId(null);
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
                <button
                  className={`task-bar ${isOverdue(task, now) ? "overdue" : ""} ${drag?.id === task.id ? "dragging" : ""}`}
                  aria-label={`${task.title}，${status.label}，${task.progress}%`}
                  style={
                    {
                      left: dimensions.left + x,
                      width: Math.max(endX - x, 24),
                      "--status": status.color,
                    } as React.CSSProperties
                  }
                  onPointerDown={(e) => begin(e, task, "move")}
                  onPointerMove={move}
                  onPointerUp={(e) => end(e, task)}
                  onPointerCancel={() => {
                    dragRef.current = null;
                    touchStart.current = null;
                    setDrag(null);
                  }}
                  onClick={(e) => {
                    if (
                      e.detail === 0 ||
                      (e.nativeEvent instanceof MouseEvent &&
                        !("PointerEvent" in window))
                    )
                      onSelect(task);
                  }}
                >
                  <span
                    className="bar-fill"
                    style={{ width: `${task.progress}%` }}
                  />
                  <span className="bar-text">
                    {task.status === "completed" ? (
                      <Check size={12} />
                    ) : isOverdue(task, now) ? (
                      <AlertTriangle size={12} />
                    ) : null}
                    {task.title}
                    <b>{task.progress}%</b>
                  </span>
                  <span
                    className="resize-handle start"
                    onPointerDown={(e) => begin(e, task, "start")}
                  />
                  <span
                    className="resize-handle end"
                    onPointerDown={(e) => begin(e, task, "end")}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function QuickTitle({
  task,
  busy,
  onSave,
  onDone,
}: {
  task: Task;
  busy: boolean;
  onSave(task: Task): Promise<void>;
  onDone(): void;
}) {
  const [value, setValue] = useState(task.title);
  const ref = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, []);
  async function save() {
    if (saving.current || busy) return;
    saving.current = true;
    try {
      if (value.trim() && value.trim() !== task.title)
        await onSave({ ...task, title: value.trim() });
      onDone();
    } catch {
      /* parent retains an error banner and this input */
    } finally {
      saving.current = false;
    }
  }
  return (
    <input
      ref={ref}
      className="quick-title"
      aria-label="工作名稱"
      value={value}
      disabled={busy}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void save();
        }
        if (e.key === "Escape") {
          saving.current = true;
          onDone();
        }
      }}
    />
  );
}
