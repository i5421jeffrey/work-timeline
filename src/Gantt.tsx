import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import {
  addDays,
  differenceInCalendarDays,
  format,
  startOfDay,
  startOfISOWeek,
} from "date-fns";
import {
  AlertTriangle,
  ArrowRightFromLine,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  X,
} from "lucide-react";
import type { Snapshot, Task, TaskState } from "./types";
import { taskStateOptions } from "./types";
import { TaskEditor } from "./Dialogs";
import PlannerDialog from "./PlannerDialog";
import { Avatar, OwnerPicker } from "./Owner";
import { drStatuses, projectCode } from "./project";
import {
  childrenOf,
  taskProgress,
  taskState,
  toggleTaskCompletion,
  weekLabel,
} from "./tasks";
import {
  dateToX,
  DAYS,
  isOverdue,
  ROW_HEIGHT,
  rescheduleTask,
  timelineStart,
} from "./time";

const HEADER = 86;
type Row = { kind: "task"; task: Task } | { kind: "add"; parent: Task };
interface Props {
  tasks: Task[];
  data: Snapshot;
  now: Date;
  dayWidth: number;
  todayToken: number;
  busy: boolean;
  quickId: string | null;
  mobile: boolean;
  mobileListOpen: boolean;
  onQuickDone(): void;
  onSave(task: Task): Promise<void>;
  onSaveStatus(id: string, state: TaskState): Promise<void>;
  onDelete(task: Task): Promise<void>;
  onReschedule(task: Task): Promise<void>;
  onAddSubtask(parent: Task): Promise<Task | null>;
  onMoveProject(id: string, projectId: string | null): Promise<void>;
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
    mobile,
    mobileListOpen,
    onQuickDone,
    onSave,
    onSaveStatus,
    onDelete,
    onReschedule,
    onAddSubtask,
    onMoveProject,
    following,
    setFollowing,
    busy,
  } = props;
  const { projects, assignees } = data;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const onSelect = (task: Task) => {
    setEditingId(task.id);
  };
  const toggleChildren = (id: string) => {
    setExpanded((old) => {
      const next = new Set(old);
      if (next.has(id)) {
        next.delete(id);
        if (data.tasks.find((t) => t.id === editingId)?.parent_id === id)
          setEditingId(null);
      } else next.add(id);
      return next;
    });
  };
  useEffect(() => {
    if (quickId) {
      if (!mobile) setEditingId(quickId);
      onQuickDone();
    }
    const task = data.tasks.find((t) => t.id === quickId);
    if (task?.parent_id)
      setExpanded((previous) => new Set([...previous, task.parent_id!]));
  }, [quickId, data.tasks, mobile, onQuickDone]);
  const rows = useMemo<Row[]>(
    () =>
      tasks
        .filter((t) => !t.parent_id)
        .flatMap((root) => {
          const result: Row[] = [{ kind: "task", task: root }];
          if (expanded.has(root.id)) {
            result.push(
              ...childrenOf(tasks, root.id).map((task) => ({
                kind: "task" as const,
                task,
              })),
            );
            if (!mobile) result.push({ kind: "add", parent: root });
          }
          return result;
        }),
    [tasks, expanded, mobile],
  );
  const scroll = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({
    width: 1000,
    height: 600,
    left: mobileListOpen && mobile ? 220 : 0,
    desktop: !mobile,
  });
  const showMobileList = !dimensions.desktop && mobileListOpen;
  const layout = useMemo(() => {
    let top = 0;
    return rows.map((row) => {
      const height = dimensions.desktop
        ? row.kind === "add" || row.task.parent_id
          ? 28
          : 40
        : ROW_HEIGHT;
      const position = { top, height };
      top += height;
      return position;
    });
  }, [rows, dimensions.desktop]);
  const [scrollX, setScrollX] = useState(0);
  type Drag = {
    id: string;
    mode: "move" | "start" | "end";
    origin: number;
    days: number;
  };
  const [drag, setDrag] = useState<Drag | null>(null),
    dragRef = useRef<Drag | null>(null),
    moved = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const day = format(now, "yyyy-MM-dd");
  const earliest = tasks.reduce(
      (min, t) => Math.min(min, Date.parse(t.planned_start)),
      Infinity,
    ),
    latest = tasks.reduce(
      (max, t) => Math.max(max, Date.parse(t.planned_end)),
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
  const todayX = dateToX(startOfDay(now), start, dayWidth),
    target = useRef<number | null>(null),
    lastTodayToken = useRef(todayToken);
  const previous = useRef({
    width: dayWidth,
    start: start.getTime(),
    half: (dimensions.width - dimensions.left) / 2,
  });
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: (index) => layout[index].height,
    getItemKey: (index) =>
      rows[index].kind === "task"
        ? rows[index].task.id
        : `add-${rows[index].parent.id}`,
    rangeExtractor: (range) => {
      const indices = defaultRangeExtractor(range);
      for (const id of [editingId, quickId]) {
        const index = rows.findIndex(
          (r) => r.kind === "task" && r.task.id === id,
        );
        if (index >= 0) indices.push(index);
      }
      return [...new Set(indices)].sort((a, b) => a - b);
    },
    overscan: 8,
    scrollMargin: HEADER,
    scrollPaddingStart: HEADER,
  });
  useLayoutEffect(() => {
    virtualizer.measure();
  }, [layout, virtualizer]);
  useLayoutEffect(() => {
    const id = quickId || editingId;
    if (!id) return;
    const index = rows.findIndex((r) => r.kind === "task" && r.task.id === id);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: "auto" });
  }, [quickId, editingId, rows, virtualizer]);
  useLayoutEffect(() => {
    const node = scroll.current!;
    const measure = () => {
      const next = {
        width: node.clientWidth,
        height: node.clientHeight,
        desktop: !mobile,
        left: parseFloat(
          getComputedStyle(node).getPropertyValue("--task-list-width"),
        ),
      };
      setDimensions((old) =>
        old.width === next.width &&
        old.height === next.height &&
        old.desktop === next.desktop &&
        old.left === next.left
          ? old
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [mobileListOpen, mobile]);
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
      const old = previous.current,
        half = (dimensions.width - dimensions.left) / 2,
        days = (scrollX + old.half) / old.width;
      const date = addDays(new Date(old.start), Math.floor(days)),
        x = dateToX(date, start, dayWidth) + (days % 1) * dayWidth;
      target.current = Math.max(0, x - half);
      scroll.current.scrollLeft = target.current;
      setScrollX(scroll.current.scrollLeft);
    }
    previous.current = {
      width: dayWidth,
      start: start.getTime(),
      half: (dimensions.width - dimensions.left) / 2,
    };
  }, [dayWidth, start, dimensions, center, following]);
  useLayoutEffect(() => {
    if (lastTodayToken.current !== todayToken) {
      center();
      lastTodayToken.current = todayToken;
    }
  }, [todayToken, center]);
  const first = Math.max(0, Math.floor(scrollX / dayWidth) - 2),
    last = Math.min(
      dayCount,
      Math.ceil((scrollX + dimensions.width) / dayWidth) + 2,
    );
  const days = Array.from(
    { length: Math.max(0, last - first) },
    (_, i) => first + i,
  );
  const weeks: Date[] = [];
  for (
    let date = startOfISOWeek(addDays(start, first));
    date <= addDays(start, last);
    date = addDays(date, 7)
  )
    weeks.push(date);
  function begin(event: PointerEvent, task: Task, mode: Drag["mode"]) {
    if (busy || mobile) return;
    if (event.pointerType === "touch" && mode === "move") {
      touchStart.current = { x: event.clientX, y: event.clientY };
      moved.current = false;
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    if (event.pointerType === "touch") event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    moved.current = false;
    const next = { id: task.id, mode, origin: event.clientX, days: 0 };
    dragRef.current = next;
    setDrag(next);
  }
  function move(event: PointerEvent) {
    if (touchStart.current && !dragRef.current) {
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
  function preview(task: Task, current = drag) {
    if (!current || current.id !== task.id) return task;
    return rescheduleTask(task, current.mode, current.days, dimensions.desktop);
  }
  function end(event: PointerEvent, task: Task) {
    if (touchStart.current && !dragRef.current) {
      touchStart.current = null;
      return;
    }
    const current = dragRef.current;
    if (!current) return;
    event.stopPropagation();
    const result = preview(task, current);
    dragRef.current = null;
    setDrag(null);
    if (
      result.planned_start !== task.planned_start ||
      result.planned_end !== task.planned_end
    )
      void onReschedule(result);
  }
  return (
    <div
      className={`gantt hierarchical-gantt${mobileListOpen ? "" : " mobile-list-collapsed"}`}
      id="task-timeline"
      ref={scroll}
      role="region"
      aria-label="工作甘特圖，可水平與垂直捲動"
      tabIndex={0}
      onScroll={(e) => {
        const left = e.currentTarget.scrollLeft;
        setScrollX(left);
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
        <div className="timeline-header" style={{ height: HEADER }}>
          {showMobileList && (
            <div
              className="fixed-label header-label tree-header"
              style={{ height: HEADER }}
            >
              <span>
                工作項目{" "}
                <small>{tasks.filter((t) => !t.parent_id).length}</small>
              </span>
              <span>OWNER</span>
              <span>DUE DATE</span>
            </div>
          )}
          <div
            className="calendar-clip"
            style={{ left: dimensions.left + scrollX }}
          >
            {weeks.map((date) => (
              <div
                key={date.toISOString()}
                className="week-cell"
                style={{
                  left: dateToX(date, start, dayWidth) - scrollX,
                  width: 7 * dayWidth,
                }}
              >
                {weekLabel(date)}
              </div>
            ))}
            {days.map((i) => {
              const date = addDays(start, i);
              return (
                <div
                  key={i}
                  className="date-cell"
                  data-date={format(date, "yyyy-MM-dd")}
                  style={{
                    left: i * dayWidth - scrollX,
                    width: dayWidth,
                  }}
                >
                  {(dayWidth >= 40 ||
                    date.getDate() === 1 ||
                    date.getDay() === 1) && (
                    <>
                      <span>
                        {format(date, dayWidth >= 40 ? "M月" : "M/d")}
                      </span>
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
            <div className="today-label" style={{ left: todayX - scrollX }}>
              今天 {format(now, "MM/dd")}
            </div>
          </div>
        </div>
        <div
          className="timeline-body"
          style={{
            height: Math.max(
              virtualizer.getTotalSize(),
              dimensions.height - HEADER,
            ),
          }}
        >
          {showMobileList && (
            <div
              className="task-list-underlay"
              aria-hidden="true"
              style={{ left: scrollX, width: dimensions.left }}
            />
          )}
          {days.map((i) => (
            <div
              key={i}
              className="grid-day"
              style={{ left: dimensions.left + i * dayWidth, width: dayWidth }}
            />
          ))}
          <div
            className="today-line"
            style={{
              left: dimensions.left + todayX,
              visibility: todayX < scrollX ? "hidden" : "visible",
            }}
          />
          {!rows.length && (
            <div
              className="empty-timeline"
              style={{
                left: dimensions.left + scrollX,
                width: Math.max(120, dimensions.width - dimensions.left),
              }}
            >
              尚無工作
            </div>
          )}
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index];
            if (row.kind === "add")
              return (
                <div
                  key={`add-${row.parent.id}`}
                  className="task-row add-child-row"
                  style={{
                    height: item.size,
                    transform: `translateY(${item.start - HEADER}px)`,
                  }}
                >
                  {!mobile && (
                    <button
                      className="plot-add-child"
                      style={{
                        left:
                          dimensions.left +
                          Math.max(
                            dateToX(row.parent.planned_start, start, dayWidth),
                            scrollX + 64,
                          ),
                      }}
                      disabled={busy || !!quickId}
                      aria-label={`甘特新增子任務 ${row.parent.title}`}
                      onClick={() => void onAddSubtask(row.parent)}
                    >
                      <Plus size={11} />
                      新增子任務
                    </button>
                  )}
                </div>
              );
            const task = row.task,
              shown = preview(task),
              x = dateToX(shown.planned_start, start, dayWidth),
              endX = dateToX(shown.planned_end, start, dayWidth),
              barWidth = Math.max(endX - x, 24),
              folded = !dimensions.desktop && !showMobileList,
              cropStart = Math.max(0, scrollX - x),
              cropEnd = Math.max(
                0,
                x + barWidth - (scrollX + dimensions.width - dimensions.left),
              );
            const resolvedState = taskState(task, data.tasks);
            const status = resolvedState
              ? taskStateOptions[resolvedState]
              : { label: "未設定", color: "#a1a1a1" };
            const project = projects.find((p) => p.id === task.project_id),
              children = childrenOf(data.tasks, task.id),
              progress = taskProgress(task, data.tasks),
              isChild = !!task.parent_id;
            const checklist = isChild && dimensions.desktop;
            // Visual overrun only: the original dates and resize targets never move.
            const overrunWidth = isOverdue(shown, now)
              ? Math.max(0, todayX - endX)
              : 0;
            const editor =
              editingId === task.id ? (
                <GanttEditorSurface
                  task={task}
                  desktop={dimensions.desktop}
                  scroller={scroll.current}
                  onClose={() => setEditingId(null)}
                >
                  {mobile ? (
                    <MobileProjectTask
                      key={task.id}
                      task={task}
                      data={data}
                      busy={busy}
                      onSaveStatus={onSaveStatus}
                      onToggleChildren={
                        !isChild && children.length > 0
                          ? () => {
                              toggleChildren(task.id);
                              setEditingId(null);
                            }
                          : undefined
                      }
                      expanded={expanded.has(task.id)}
                    />
                  ) : (
                    <TaskEditor
                      key={task.id}
                      task={task}
                      data={data}
                      busy={busy}
                      plotOnly
                      onClose={() => setEditingId(null)}
                      onSave={async (value) => {
                        await onSave({ ...value, project_id: task.project_id });
                        if (value.project_id !== task.project_id) {
                          try {
                            await onMoveProject(task.id, value.project_id);
                          } catch (error) {
                            throw new Error(
                              `工作已儲存，但專案移動失敗：${(error as Error).message}`,
                            );
                          }
                        }
                        setEditingId(null);
                      }}
                      onDelete={async (value) => {
                        await onDelete(value);
                        setEditingId(null);
                      }}
                    />
                  )}
                </GanttEditorSurface>
              ) : null;
            return (
              <div
                className={`task-row ${isChild ? "is-subtask" : ""} ${checklist ? "is-checklist" : ""} ${checklist && task.status === "completed" ? "is-complete" : ""} ${editingId === task.id ? "is-editing" : ""}`}
                key={task.id}
                data-task-id={task.id}
                data-parent-id={task.parent_id || ""}
                data-due-date={task.planned_end}
                data-start-date={task.planned_start}
                data-project-id={task.project_id || ""}
                style={
                  {
                    height: item.size,
                    transform: `translateY(${item.start - HEADER}px)`,
                    "--row-height": `${item.size}px`,
                  } as React.CSSProperties
                }
              >
                {showMobileList && (
                  <div
                    className={`fixed-label task-left ${editingId === task.id ? "is-editing" : ""}`}
                  >
                    <div className="task-label tree-label">
                      {isChild || children.length === 0 ? (
                        <span className="child-branch" aria-hidden="true">
                          {isChild ? "└" : ""}
                        </span>
                      ) : (
                        <button
                          className="icon-button expand-task"
                          aria-label={`${expanded.has(task.id) ? "收合" : "展開"}子任務 ${task.title}`}
                          aria-expanded={expanded.has(task.id)}
                          onClick={() => toggleChildren(task.id)}
                        >
                          {expanded.has(task.id) ? (
                            <ChevronDown size={12} />
                          ) : (
                            <ChevronRight size={12} />
                          )}
                        </button>
                      )}
                      <span className="task-copy">
                        <button
                          className="task-title"
                          title={task.title}
                          onClick={(event) => {
                            event.currentTarget.focus({
                              preventScroll: true,
                            });
                            onSelect(task);
                          }}
                        >
                          <i
                            className="status-dot"
                            style={{ background: status.color }}
                          />
                          {task.title}
                        </button>
                        <small>
                          {isChild ? (
                            <span>{status.label}</span>
                          ) : (
                            <>
                              <i
                                style={{ background: project?.color || "#777" }}
                              />
                              {project?.name || "未分類"}
                              {project?.dr_status && (
                                <span
                                  className="dr-badge"
                                  style={{
                                    color: drStatuses[project.dr_status].color,
                                  }}
                                  title={`${projectCode(project)} ${drStatuses[project.dr_status].label}`}
                                >
                                  {drStatuses[project.dr_status].symbol}{" "}
                                  {projectCode(project)}
                                </span>
                              )}
                              {children.length > 0 && (
                                <span
                                  className="subtask-count"
                                  title="子任務完成數"
                                >
                                  {
                                    children.filter(
                                      (t) => t.status === "completed",
                                    ).length
                                  }
                                  /{children.length}
                                </span>
                              )}
                            </>
                          )}
                        </small>
                      </span>
                      <Avatar
                        owner={assignees.find(
                          (owner) => owner.id === task.assignee_id,
                        )}
                      />
                      <time
                        className={`due-date ${isOverdue(shown, now) ? "overdue" : ""}`}
                        dateTime={shown.planned_end}
                        title={`DUE DATE ${format(new Date(shown.planned_end), "yyyy-MM-dd HH:mm")}`}
                        aria-label={`DUE DATE ${task.title}`}
                      >
                        {format(
                          new Date(shown.planned_end),
                          new Date(shown.planned_end).getFullYear() ===
                            now.getFullYear()
                            ? "MM/dd"
                            : "yy/MM/dd",
                        )}
                      </time>
                    </div>
                  </div>
                )}
                {editor}
                {dimensions.desktop && !isChild && (
                  <div
                    className="plot-task-prefix"
                    role="group"
                    aria-label={`甘特工作導覽 ${task.title}`}
                    style={{
                      left: dimensions.left + Math.max(x - 58, scrollX + 4),
                    }}
                  >
                    <button
                      className="icon-button plot-expand"
                      aria-label={`甘特${expanded.has(task.id) ? "收合" : "展開"}子任務 ${task.title}`}
                      aria-expanded={expanded.has(task.id)}
                      onClick={() => toggleChildren(task.id)}
                    >
                      {expanded.has(task.id) ? (
                        <ChevronDown size={12} />
                      ) : (
                        <ChevronRight size={12} />
                      )}
                    </button>
                    <OwnerPicker
                      owners={assignees}
                      value={task.assignee_id}
                      labelPrefix="甘特 OWNER"
                      disabled={busy || quickId === task.id}
                      onChange={(id) => onSave({ ...task, assignee_id: id })}
                    />
                  </div>
                )}
                {checklist &&
                  (() => {
                    const parent = tasks.find((p) => p.id === task.parent_id);
                    const parentX = parent
                      ? dateToX(preview(parent).planned_start, start, dayWidth)
                      : x;
                    const left = Math.max(parentX, scrollX + 64);
                    return (
                      <div
                        className={`plot-child-label ${task.status === "completed" ? "completed" : "incomplete"}`}
                        style={{
                          left: dimensions.left + left,
                          maxWidth: Math.max(
                            0,
                            dimensions.width -
                              dimensions.left -
                              (left - scrollX) -
                              12,
                          ),
                        }}
                      >
                        <button
                          className="plot-child-toggle"
                          role="checkbox"
                          aria-label={`完成子任務 ${task.title}`}
                          aria-checked={task.status === "completed"}
                          disabled={busy || quickId === task.id}
                          onClick={() =>
                            void onSave(toggleTaskCompletion(task)).catch(
                              () => {},
                            )
                          }
                        >
                          <i className="plot-child-dot" aria-hidden="true" />
                        </button>
                        <button
                          className="plot-child-name"
                          aria-label={`編輯甘特子任務 ${task.title}，${status.label}`}
                          onClick={() => onSelect(task)}
                          disabled={busy || quickId === task.id}
                        >
                          {resolvedState && resolvedState !== "completed" && (
                            <span
                              className="plot-child-state"
                              title={taskStateOptions[resolvedState].label}
                              style={{
                                color: taskStateOptions[resolvedState].color,
                              }}
                            >
                              {taskStateOptions[resolvedState].symbol}
                            </span>
                          )}
                          {task.title}
                        </button>
                      </div>
                    );
                  })()}
                {!checklist && (
                  <div
                    role="group"
                    className={`task-bar ${children.length ? "parent-bar" : ""} ${isOverdue(shown, now) ? "overdue" : ""} ${drag?.id === task.id ? "dragging" : ""}`}
                    aria-label={`${task.title}，${status.label}，${progress}%，DUE DATE ${format(new Date(shown.planned_end), "yyyy-MM-dd")}`}
                    style={
                      {
                        left: dimensions.left + x,
                        width: barWidth,
                        "--status": status.color,
                        clipPath: `inset(-8px -8px -8px ${cropStart}px)`,
                        ...(folded
                          ? {
                              "--bar-crop-start": `${cropStart}px`,
                              "--bar-crop-end": `${cropEnd}px`,
                            }
                          : {}),
                      } as React.CSSProperties
                    }
                    onPointerDown={
                      mobile ? undefined : (e) => begin(e, task, "move")
                    }
                    onClick={(e) => {
                      if ((e.target as Element).closest(".resize-handle"))
                        return;
                      if (mobile || e.detail === 0 || !moved.current) {
                        if (mobile)
                          e.currentTarget
                            .querySelector<HTMLButtonElement>("button.bar-open")
                            ?.focus({ preventScroll: true });
                        onSelect(task);
                      }
                    }}
                    onPointerMove={mobile ? undefined : move}
                    onPointerUp={mobile ? undefined : (e) => end(e, task)}
                    onPointerCancel={
                      mobile
                        ? undefined
                        : () => {
                            dragRef.current = null;
                            touchStart.current = null;
                            setDrag(null);
                          }
                    }
                  >
                    <button
                      className="bar-open"
                      aria-label={`${mobile ? "查看" : "編輯"}甘特 ${task.title}`}
                    >
                      <span
                        className="bar-fill"
                        style={{ width: `${progress}%` }}
                      />
                      <span className="bar-text">
                        {task.status === "completed" ? (
                          <Check
                            size={12}
                            style={
                              dimensions.desktop
                                ? { color: "#45dec4" }
                                : undefined
                            }
                          />
                        ) : dimensions.desktop ? (
                          !isChild &&
                          resolvedState &&
                          resolvedState !== "completed" ? (
                            <span
                              className="task-health-symbol"
                              data-health-status={resolvedState}
                              style={{
                                color: taskStateOptions[resolvedState].color,
                              }}
                              aria-label={taskStateOptions[resolvedState].label}
                              title={taskStateOptions[resolvedState].label}
                            >
                              {taskStateOptions[resolvedState].symbol}
                            </span>
                          ) : null
                        ) : isOverdue(shown, now) ? (
                          <AlertTriangle size={12} />
                        ) : null}
                        <span className="bar-task-title">{task.title}</span>
                        {(!folded || barWidth - cropStart - cropEnd >= 110) && (
                          <b>{progress}%</b>
                        )}
                      </span>
                    </button>
                    {!dimensions.desktop && (
                      <span
                        className="due-endpoint"
                        title={`DUE DATE ${format(new Date(shown.planned_end), "yyyy-MM-dd")}`}
                        aria-hidden="true"
                      />
                    )}
                    {!mobile &&
                      (["start", "end"] as const).map((mode) => (
                        <span
                          key={mode}
                          className={`resize-handle ${mode}`}
                          role="slider"
                          tabIndex={0}
                          aria-label={`調整${mode === "start" ? "開始" : "DUE DATE"} ${task.title}`}
                          aria-valuenow={Date.parse(
                            mode === "start"
                              ? shown.planned_start
                              : shown.planned_end,
                          )}
                          aria-valuetext={format(
                            new Date(
                              mode === "start"
                                ? shown.planned_start
                                : shown.planned_end,
                            ),
                            "yyyy-MM-dd",
                          )}
                          onPointerDown={(e) => begin(e, task, mode)}
                          onKeyDown={(e) => {
                            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
                              return;
                            e.preventDefault();
                            if (busy) return;
                            const changed = rescheduleTask(
                              task,
                              mode,
                              e.key === "ArrowLeft" ? -1 : 1,
                              dimensions.desktop,
                            );
                            if (changed !== task) void onReschedule(changed);
                          }}
                        >
                          {dimensions.desktop && mode === "end" && (
                            <ArrowRightFromLine size={14} aria-hidden="true" />
                          )}
                        </span>
                      ))}
                  </div>
                )}
                {!checklist && overrunWidth > 0 && (
                  <div
                    className={`schedule-overrun ${isChild ? "child-overrun" : "parent-overrun"}`}
                    role="img"
                    aria-label={`${task.title} 逾期：原 DUE DATE ${format(new Date(shown.planned_end), "yyyy-MM-dd")} 至今天`}
                    style={{
                      left: dimensions.left + endX,
                      width: overrunWidth,
                      clipPath: `inset(0 0 0 ${Math.max(0, scrollX - endX)}px)`,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function GanttEditorSurface({
  task,
  desktop,
  scroller,
  onClose,
  children,
}: {
  task: Task;
  desktop: boolean;
  scroller: HTMLDivElement | null;
  onClose(): void;
  children: ReactNode;
}) {
  return desktop ? (
    <TaskPopover
      desktop
      taskId={task.id}
      title={task.title}
      scroller={scroller}
      listWidth={0}
      onClose={onClose}
      mobileStyle={{}}
    >
      {children}
    </TaskPopover>
  ) : (
    <PlannerDialog title={`工作資訊 ${task.title}`} onClose={onClose}>
      {children}
    </PlannerDialog>
  );
}

export function TaskPopover({
  desktop,
  taskId,
  title,
  scroller,
  listWidth,
  onClose,
  mobileStyle,
  children,
  headerOffset = HEADER,
}: {
  desktop: boolean;
  taskId: string;
  title: string;
  scroller: HTMLDivElement | null;
  listWidth: number;
  onClose(): void;
  mobileStyle: CSSProperties;
  children: ReactNode;
  headerOffset?: number;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [position, setPosition] = useState<CSSProperties>({
    visibility: "hidden",
  });
  useLayoutEffect(() => {
    if (!desktop || !scroller) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const update = () => {
      const row = Array.from(
        scroller.querySelectorAll<HTMLElement>("[data-task-id]"),
      ).find((node) => node.dataset.taskId === taskId);
      if (!row) return;
      const bounds = scroller.getBoundingClientRect();
      const anchor = row.getBoundingClientRect();
      const width = Math.min(380, window.innerWidth - 24);
      const maxHeight = Math.min(530, window.innerHeight - 24);
      const height = Math.min(
        panel.current?.offsetHeight || maxHeight,
        maxHeight,
      );
      const bar = row
        .querySelector(".plot-child-label, .task-bar, .daily-title")
        ?.getBoundingClientRect();
      const desiredLeft = listWidth
        ? bounds.left + listWidth + 12
        : Math.max(
            bounds.left + 12,
            Math.min(bar?.left ?? bounds.left, bounds.right - width - 12),
          );
      setPosition({
        left: Math.max(
          12,
          Math.min(desiredLeft, window.innerWidth - width - 12),
        ),
        top: Math.max(
          12,
          Math.min(
            Math.max(bounds.top + headerOffset, anchor.top),
            window.innerHeight - height - 12,
          ),
        ),
        width,
        maxHeight,
      });
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close.current();
      }
    };
    update();
    (
      panel.current?.querySelector<HTMLElement>("input") || panel.current
    )?.focus({ preventScroll: true });
    const observer = new ResizeObserver(update);
    if (panel.current) observer.observe(panel.current);
    observer.observe(scroller);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("keydown", keydown);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("keydown", keydown);
      if (previousFocus?.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, [desktop, scroller, taskId, listWidth, headerOffset]);
  if (!desktop)
    return (
      <div className="inline-panel" style={mobileStyle}>
        {children}
      </div>
    );
  return createPortal(
    <div
      ref={panel}
      className="inline-panel task-popover"
      role="dialog"
      aria-label={`編輯工作 ${title}`}
      tabIndex={-1}
      style={position}
    >
      <header className="task-popover-header">
        <strong>{title}</strong>
        <button
          className="icon-button"
          aria-label="關閉工作編輯"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </header>
      {children}
    </div>,
    document.body,
  );
}
function MobileProjectTask({
  task,
  data,
  busy,
  onSaveStatus,
  onToggleChildren,
  expanded,
}: {
  task: Task;
  data: Snapshot;
  busy: boolean;
  onSaveStatus(id: string, state: TaskState): Promise<void>;
  onToggleChildren?(): void;
  expanded: boolean;
}) {
  const [error, setError] = useState("");
  const state = taskState(task, data.tasks);
  const derived = childrenOf(data.tasks, task.id).length > 0;
  const owner = data.assignees.find((item) => item.id === task.assignee_id);
  const project = data.projects.find((item) => item.id === task.project_id);
  const stateLabel = state
    ? `${taskStateOptions[state].symbol} ${taskStateOptions[state].label}`
    : "尚未設定";
  return (
    <section className="mobile-project-task">
      <dl>
        <dt>專案</dt>
        <dd>
          {project?.name ?? "未分類"}
          {project?.dr_stage ? ` · ${projectCode(project)}` : ""}
        </dd>
        <dt>OWNER</dt>
        <dd>
          <Avatar owner={owner} /> {owner?.name ?? "未指派"}
        </dd>
        <dt>開始</dt>
        <dd>
          <time dateTime={task.planned_start}>
            {format(new Date(task.planned_start), "yyyy/MM/dd HH:mm")}
          </time>
        </dd>
        <dt>期限</dt>
        <dd>
          <time dateTime={task.planned_end}>
            {format(new Date(task.planned_end), "yyyy/MM/dd HH:mm")}
          </time>
        </dd>
        <dt>完成進度</dt>
        <dd>{taskProgress(task, data.tasks)}%</dd>
      </dl>
      {derived ? (
        <div className="mobile-project-task-state">
          <span>主工作狀態（自動）</span>
          <output
            aria-label="主工作狀態"
            style={{ color: state ? taskStateOptions[state].color : undefined }}
          >
            {stateLabel}
          </output>
        </div>
      ) : (
        <label className="mobile-project-task-state">
          任務狀態
          <select
            aria-label="任務狀態"
            value={state ?? ""}
            disabled={busy}
            onChange={async (event) => {
              const value = event.target.value as TaskState;
              if (!Object.hasOwn(taskStateOptions, value) || value === state)
                return;
              setError("");
              try {
                await onSaveStatus(task.id, value);
              } catch (reason) {
                setError((reason as Error).message);
              }
            }}
          >
            {!state && (
              <option value="" disabled>
                尚未設定
              </option>
            )}
            {Object.entries(taskStateOptions).map(([value, info]) => (
              <option key={value} value={value}>
                {info.symbol} {info.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {task.description && (
        <div>
          <h3>工作內容</h3>
          <p>{task.description}</p>
        </div>
      )}
      {task.notes && (
        <div>
          <h3>備註</h3>
          <p>{task.notes}</p>
        </div>
      )}
      {onToggleChildren && (
        <button
          type="button"
          disabled={busy}
          aria-expanded={expanded}
          onClick={onToggleChildren}
        >
          {expanded ? "收合子任務" : "展開子任務"}
        </button>
      )}
    </section>
  );
}
