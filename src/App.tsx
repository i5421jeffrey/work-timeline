import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./styles.css";
import "./workspace-theme.css";
import "./task-popover.css";
import {
  Activity,
  ArrowDownToLine,
  CalendarClock,
  CalendarDays,
  CircleHelp,
  Crosshair,
  FolderKanban,
  LoaderCircle,
  ListTodo,
  LogOut,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { format, startOfDay, addDays } from "date-fns";
import Gantt from "./Gantt";
import DailyTasks from "./DailyTasks";
import FixedEvents from "./FixedEvents";
import { usePlannerMobile } from "./PlannerDialog";
import { timelineTasks } from "./daily";
import { dateKey } from "./planner";
import type { Capacity } from "./planner";
import ProjectEditor from "./ProjectEditor";
import { Dialog, Manager } from "./Dialogs";
import { cloudStore, createDemoStore, supabase } from "./store";
import { newTask } from "./time";
import { taskHealthStatuses, taskStateOptions } from "./types";
import { drStatuses, projectCode } from "./project";
import {
  applyTaskState,
  childrenOf,
  compareTaskDue,
  normalizeProgress,
} from "./tasks";
import type { Assignee, Project, Snapshot, Store, Task } from "./types";

const empty: Snapshot = { projects: [], assignees: [], tasks: [], updates: [] };
function Login({ onDemo }: { onDemo(): void }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <main className="login-page">
      <div className="login-panel">
        <div className="brand-symbol">
          <Activity size={22} />
        </div>
        <h1>Work Timeline</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const result = await supabase!.auth.signInWithPassword({
                email,
                password,
              });
              if (result.error) throw result.error;
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            電子郵件
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            密碼
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "登入中…" : "登入工作空間"}
          </button>
        </form>
        <button className="text-button" onClick={onDemo}>
          探索示範工作空間 →
        </button>
      </div>
    </main>
  );
}
export default function App() {
  const mobileViewport = usePlannerMobile();
  const [user, setUser] = useState<string | null>(null),
    [authReady, setAuthReady] = useState(!supabase),
    [demo, setDemo] = useState(!supabase);
  const demoStore = useMemo(createDemoStore, []),
    store = demo ? demoStore : cloudStore,
    active = useRef<Store>(store);
  const [data, setData] = useState<Snapshot>(empty),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [quickId, setQuickId] = useState<string | null>(null),
    [project, setProject] = useState("");
  const [manager, setManager] = useState<"projects" | "assignees" | null>(null),
    [help, setHelp] = useState(false);
  const [scale, setScale] = useState<"day" | "week" | "month">("week"),
    [zoom, setZoom] = useState(1);
  const [following, setFollowing] = useState(true),
    [todayToken, setTodayToken] = useState(0),
    [now, setNow] = useState(new Date());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileTaskListOpen, setMobileTaskListOpen] = useState(false);
  const [view, setView] = useState<"timeline" | "daily" | "fixed">("timeline");
  const [dailyFocusToken, setDailyFocusToken] = useState(0);
  const [fixedFocusToken, setFixedFocusToken] = useState(0);
  const [capacity, setCapacity] = useState<{
    day: string;
    caps: Capacity;
  } | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [undo, setUndo] = useState<{
    id: string;
    from: string | null;
    to: string | null;
    title: string;
  } | null>(null);
  const mutationLock = useRef(false),
    requestId = useRef(0);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (alive) {
        setUser(data.session?.user.id || null);
        setAuthReady(true);
        if (error) setError(error.message);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user.id || null);
        setAuthReady(true);
      },
    );
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    const tick = () => setNow(new Date()),
      timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const refresh = useCallback(async () => {
    const id = ++requestId.current,
      next = await store.load();
    if (active.current === store && id === requestId.current)
      setData({ ...next, tasks: normalizeProgress(next.tasks) });
  }, [store]);
  useEffect(() => {
    active.current = store;
    requestId.current++;
    setData(empty);
    setQuickId(null);
    setManager(null);
    setEditingProjectId(null);
    setCapacity(null);
    setError("");
    setUndo(null);
    if (!demo && !user) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void refresh()
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      requestId.current++;
    };
  }, [store, demo, user, refresh]);
  async function mutate(action: () => Promise<void>) {
    if (mutationLock.current) throw new Error("請等待目前的儲存完成");
    mutationLock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      try {
        await refresh();
      } catch (e) {
        setError(
          `資料已寫入，但重新載入失敗：${(e as Error).message}。請重新載入，勿重複提交`,
        );
      }
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  }
  const visible = useMemo(
    () =>
      timelineTasks(data.tasks)
        .filter(
          (t) =>
            !project ||
            (project === "__none__"
              ? t.project_id === null
              : t.project_id === project),
        )
        .sort(compareTaskDue),
    [data.tasks, project],
  );
  async function addTask(parent?: Task): Promise<Task | null> {
    const start = startOfDay(new Date()),
      task = {
        ...newTask(),
        ...(parent
          ? {
              task_kind: parent.task_kind,
              daily_urgency: parent.daily_urgency,
              show_on_timeline: parent.show_on_timeline,
              assigned_by: parent.assigned_by,
            }
          : {}),
        title: parent ? "新子任務" : "新工作",
        parent_id: parent?.id || null,
        project_id: parent
          ? parent.project_id
          : project && project !== "__none__"
            ? project
            : null,
        assignee_id:
          parent?.assignee_id ||
          data.assignees.find((a) => a.kind === "self" && !a.archived)?.id ||
          null,
        planned_start:
          parent?.task_kind === "daily"
            ? parent.planned_start
            : start.toISOString(),
        planned_end:
          parent?.task_kind === "daily"
            ? parent.planned_end
            : addDays(start, 1).toISOString(),
      };
    try {
      await mutate(() => store.saveTask(task));
      setData((d) =>
        d.tasks.some((t) => t.id === task.id)
          ? d
          : { ...d, tasks: normalizeProgress([...d.tasks, task]) },
      );
      setQuickId(task.id);
      setFollowing(true);
      setTodayToken((t) => t + 1);
      return task;
    } catch {
      return null;
    }
  }
  async function moveTask(id: string, target: string | null) {
    const task = data.tasks.find((t) => t.id === id);
    if (!task || task.parent_id)
      throw new Error("請拖曳主工作，子任務會一起移動");
    if (task.project_id === target) return;
    await mutate(() => store.moveTaskProject(id, target, task.project_id));
    setUndo({ id, from: task.project_id, to: target, title: task.title });
    setProject(target || "__none__");
  }
  async function undoMove() {
    if (!undo) return;
    try {
      await mutate(() => store.moveTaskProject(undo.id, undo.from, undo.to));
      setProject(undo.from || "__none__");
      setUndo(null);
    } catch {
      /* keep retry */
    }
  }
  function exportData() {
    const blob = new Blob(
      [
        JSON.stringify(
          { version: 3, exported_at: new Date().toISOString(), ...data },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = `work-timeline-${format(now, "yyyy-MM-dd")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function projectButtons() {
    return (
      <>
        <button
          className={`nav-button project-nav ${project === "__none__" ? "selected" : ""}`}
          aria-label="專案 未分類"
          onClick={() => {
            setView("timeline");
            setProject(project === "__none__" ? "" : "__none__");
          }}
        >
          未分類
        </button>
        {data.projects
          .filter((p) => !p.archived)
          .map((p) => (
            <div className="project-nav-item" key={p.id}>
              <button
                className={`nav-button project-nav ${project === p.id ? "selected" : ""}`}
                aria-label={`專案 ${p.name}`}
                onClick={() => {
                  setView("timeline");
                  setProject(project === p.id ? "" : p.id);
                }}
              >
                <i className="project-square" style={{ background: p.color }} />
                <span className="project-name">{p.name}</span>
                <span
                  className="project-code-label"
                  style={{
                    color: p.dr_status
                      ? drStatuses[p.dr_status].color
                      : undefined,
                  }}
                  title={
                    p.dr_status ? drStatuses[p.dr_status].label : "DR 未設定"
                  }
                >
                  {p.dr_status ? drStatuses[p.dr_status].symbol : ""}{" "}
                  {projectCode(p)}
                </span>
              </button>
              {!mobileViewport && (
                <button
                  className="icon-button project-edit"
                  aria-label={`編輯專案 ${p.name}`}
                  title={`編輯專案 ${p.name}`}
                  disabled={busy || loading}
                  onClick={() => setEditingProjectId(p.id)}
                >
                  <Pencil size={13} />
                </button>
              )}
            </div>
          ))}
      </>
    );
  }
  if (!authReady)
    return (
      <div className="loading-screen">
        <LoaderCircle className="spin" />
        正在開啟工作空間…
      </div>
    );
  if (!demo && !user) return <Login onDemo={() => setDemo(true)} />;
  return (
    <div
      className={`app-shell compact-workspace ${sidebarOpen ? "sidebar-expanded" : "sidebar-collapsed"}`}
    >
      {!mobileViewport && (
        <aside className="sidebar" aria-label="工作空間導覽">
          <a className="brand" href="./" aria-label="Work Timeline 首頁">
            <div className="brand-symbol">
              <Activity size={19} />
            </div>
            <span>Work Timeline</span>
          </a>
          <button
            className={`nav-button ${view === "timeline" && !project ? "active" : ""}`}
            aria-label="全部工作"
            title="全部工作"
            onClick={() => {
              setView("timeline");
              setProject("");
            }}
          >
            <CalendarDays size={16} />
            全部工作
            <span>
              {timelineTasks(data.tasks).filter((t) => !t.parent_id).length}
            </span>
          </button>
          <button
            className={`nav-button ${view === "daily" ? "active" : ""}`}
            aria-label="今日任務"
            title="今日任務"
            disabled={busy}
            onClick={() => setView("daily")}
          >
            <ListTodo size={16} />
            今日任務
          </button>
          <button
            className={`nav-button ${view === "fixed" ? "active" : ""}`}
            aria-label="固定行程"
            title="固定行程"
            disabled={busy}
            onClick={() => setView("fixed")}
          >
            <CalendarClock size={16} />
            固定行程
          </button>
          <button
            className="nav-button"
            aria-label="專案管理"
            title="專案管理"
            onClick={() => setManager("projects")}
          >
            <FolderKanban size={16} />
            專案管理
          </button>
          <button
            className="nav-button"
            aria-label="OWNER 管理"
            title="OWNER 管理"
            onClick={() => setManager("assignees")}
          >
            <Users size={16} />
            OWNER 管理
          </button>
          <div className="sidebar-section" id="workspace-projects">
            <div className="workspace-label">
              專案
              <button
                className="icon-button"
                aria-label="新增專案"
                onClick={() => setManager("projects")}
              >
                <Plus size={13} />
              </button>
            </div>
            {projectButtons()}
          </div>
          <div className="sidebar-bottom">
            {supabase && (
              <button
                className="nav-button"
                aria-label={demo ? "返回登入" : "登出"}
                title={demo ? "返回登入" : "登出"}
                disabled={busy}
                onClick={() => {
                  if (demo) setDemo(false);
                  else
                    void supabase!.auth.signOut().then(({ error }) => {
                      if (error) setError(error.message);
                    });
                }}
              >
                <LogOut size={16} />
                {demo ? "返回登入" : "登出"}
              </button>
            )}
          </div>
        </aside>
      )}
      <main className="workspace" data-view={view}>
        <header className="compact-header">
          <button
            className="icon-button sidebar-toggle"
            aria-label={sidebarOpen ? "收合工作空間" : "展開工作空間"}
            aria-expanded={sidebarOpen}
            aria-controls="workspace-projects"
            onClick={() => setSidebarOpen((open) => !open)}
          >
            {sidebarOpen ? (
              <PanelLeftClose size={18} />
            ) : (
              <PanelLeftOpen size={18} />
            )}
          </button>
          <h1>
            {view === "daily"
              ? "今日任務"
              : view === "fixed"
                ? "固定行程"
                : "工作時間軸"}
          </h1>
          {demo && (
            <button
              className="demo-indicator"
              title="示範資料不會儲存，重新整理後重置。"
              onClick={() => setHelp(true)}
            >
              示範 · 重整重置
            </button>
          )}
          <div className="spacer" />
          {mobileViewport && supabase && (
            <button
              className="icon-button"
              aria-label={demo ? "返回登入" : "登出"}
              disabled={busy}
              onClick={() => {
                if (demo) setDemo(false);
                else
                  void supabase!.auth.signOut().then(({ error }) => {
                    if (error) setError(error.message);
                  });
              }}
            >
              <LogOut size={15} />
            </button>
          )}
          <button
            className="icon-button"
            aria-label="使用說明"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={15} />
          </button>
          {(!mobileViewport || view !== "timeline") && (
            <button
              className="primary add-task"
              aria-label={
                view === "daily"
                  ? "新增每日任務"
                  : view === "fixed"
                    ? "新增固定行程"
                    : "新增工作"
              }
              disabled={busy || loading}
              onClick={() =>
                view === "daily"
                  ? setDailyFocusToken((value) => value + 1)
                  : view === "fixed"
                    ? setFixedFocusToken((value) => value + 1)
                    : void addTask()
              }
            >
              <Plus size={15} />
              <span className="add-task-label">
                {view === "daily"
                  ? "新增每日任務"
                  : view === "fixed"
                    ? "新增固定行程"
                    : "新增工作"}
              </span>
              {view !== "timeline" && (
                <span className="planner-short-add" aria-hidden="true">
                  新增
                </span>
              )}
            </button>
          )}
        </header>
        {view === "timeline" && (
          <nav className="mobile-projects" aria-label="手機專案切換">
            <button onClick={() => setProject("")}>全部</button>
            {projectButtons()}
          </nav>
        )}
        {view !== "timeline" && (
          <nav className="planner-mobile-nav" aria-label="切換工作檢視">
            <button
              type="button"
              aria-label="返回專案時間軸"
              disabled={busy}
              onClick={() => setView("timeline")}
            >
              <CalendarDays size={16} />
              專案
            </button>
            <button
              type="button"
              aria-label={view === "daily" ? "今日任務" : "開啟今日任務清單"}
              aria-current={view === "daily" ? "page" : undefined}
              disabled={busy}
              onClick={() => setView("daily")}
            >
              <ListTodo size={16} />
              今日任務
            </button>
            <button
              type="button"
              aria-label={view === "fixed" ? "固定行程" : "開啟固定行程"}
              aria-current={view === "fixed" ? "page" : undefined}
              disabled={busy}
              onClick={() => setView("fixed")}
            >
              <CalendarClock size={16} />
              固定行程
            </button>
          </nav>
        )}
        <div
          className={`compact-toolbar chart-only-toolbar${view === "timeline" ? "" : " planner-desktop-toolbar"}`}
        >
          <button
            className="view-switch"
            disabled={busy}
            aria-label={
              view === "timeline" ? "開啟今日任務清單" : "返回專案時間軸"
            }
            onClick={() =>
              setView((value) => (value === "timeline" ? "daily" : "timeline"))
            }
          >
            {view === "timeline" ? (
              <ListTodo size={14} />
            ) : (
              <CalendarDays size={14} />
            )}
            <span>{view === "timeline" ? "今日任務" : "專案時間軸"}</span>
          </button>
          {view === "fixed" ? (
            <button
              className="view-switch"
              aria-label="開啟今日任務清單"
              disabled={busy}
              onClick={() => setView("daily")}
            >
              <ListTodo size={14} />
              <span>今日任務</span>
            </button>
          ) : (
            <button
              className="view-switch"
              aria-label="開啟固定行程"
              disabled={busy}
              onClick={() => setView("fixed")}
            >
              <CalendarClock size={14} />
              <span>固定行程</span>
            </button>
          )}
          {view === "timeline" && mobileViewport && (
            <button
              className="mobile-gantt-list-toggle"
              aria-label={
                mobileTaskListOpen ? "收合甘特工作清單" : "展開甘特工作清單"
              }
              aria-expanded={mobileTaskListOpen}
              aria-controls="task-timeline"
              disabled={busy || !!quickId}
              onClick={() => setMobileTaskListOpen((open) => !open)}
            >
              {mobileTaskListOpen ? (
                <PanelLeftClose size={16} />
              ) : (
                <PanelLeftOpen size={16} />
              )}
              <span>清單</span>
            </button>
          )}
          {view === "timeline" && (
            <span className="current-project">
              {project
                ? data.projects.find((p) => p.id === project)?.name || "未分類"
                : "全部專案"}
            </span>
          )}
          <div className="spacer" />
          {view === "timeline" && (
            <div className="timeline-controls">
              <div className="segmented">
                {(["day", "week", "month"] as const).map((s, i) => (
                  <button
                    key={s}
                    className={s === scale ? "selected" : ""}
                    onClick={() => {
                      setScale(s);
                      setZoom(1);
                    }}
                  >
                    {["日", "週", "月"][i]}
                  </button>
                ))}
              </div>
              <button
                className="icon-button zoom-button"
                aria-label="縮小時間軸"
                disabled={zoom <= 0.5}
                onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
              >
                <Minus size={14} />
              </button>
              <button
                className="icon-button zoom-button"
                aria-label="放大時間軸"
                disabled={zoom >= 2}
                onClick={() => setZoom(Math.min(2, zoom + 0.25))}
              >
                <Plus size={14} />
              </button>
              <button
                className={`today-button ${following ? "following" : ""}`}
                onClick={() => {
                  setFollowing(true);
                  setTodayToken((t) => t + 1);
                }}
              >
                <Crosshair size={14} />
                今天
              </button>
              <button
                className="icon-button"
                aria-label="重新載入資料"
                disabled={busy || loading || !!quickId}
                onClick={() => {
                  setLoading(true);
                  void refresh()
                    .catch((e) => setError(e.message))
                    .finally(() => setLoading(false));
                }}
              >
                <RefreshCw size={14} className={loading ? "spin" : ""} />
              </button>
            </div>
          )}
        </div>
        {error && (
          <div role="alert" className="error error-banner">
            {error}
            <button onClick={() => setError("")}>關閉</button>
          </div>
        )}
        {undo && (
          <div className="undo-banner" role="status">
            已移動「{undo.title}」及子任務
            <button disabled={busy} onClick={() => void undoMove()}>
              復原
            </button>
            <button className="text-button" onClick={() => setUndo(null)}>
              關閉
            </button>
          </div>
        )}
        <div className={view === "timeline" ? "timeline-wrap" : "daily-wrap"}>
          {loading ? (
            <div className="loading-screen">
              <LoaderCircle className="spin" size={20} />
              讀取中…
            </div>
          ) : view === "daily" ? (
            <DailyTasks
              data={data}
              now={now}
              busy={busy}
              focusToken={dailyFocusToken}
              onFocusHandled={() => setDailyFocusToken(0)}
              caps={capacity?.day === dateKey(now) ? capacity.caps : {}}
              onCaps={(caps) => setCapacity({ day: dateKey(now), caps })}
              onSave={(task, plan, updateTask) =>
                mutate(() => store.saveDailyPlan(task, plan, updateTask))
              }
              onDelete={(task) => mutate(() => store.deleteTask(task.id))}
            />
          ) : view === "fixed" ? (
            <FixedEvents
              events={data.fixedEvents ?? []}
              now={now}
              busy={busy}
              focusToken={fixedFocusToken}
              onFocusHandled={() => setFixedFocusToken(0)}
              onSave={(event, previous) =>
                mutate(() => store.saveFixedEvent(event, previous))
              }
              onDelete={(id) => mutate(() => store.deleteFixedEvent(id))}
            />
          ) : (
            <Gantt
              tasks={visible}
              data={data}
              now={now}
              dayWidth={{ day: 112, week: 64, month: 22 }[scale] * zoom}
              todayToken={todayToken}
              following={following}
              setFollowing={setFollowing}
              busy={busy}
              mobile={mobileViewport}
              mobileListOpen={mobileTaskListOpen}
              quickId={quickId}
              onQuickDone={() => setQuickId(null)}
              onAddSubtask={addTask}
              onSave={(task) => mutate(() => store.saveTask(task))}
              onSaveStatus={(id, state) =>
                mutate(async () => {
                  const task = data.tasks.find((item) => item.id === id);
                  if (!task || childrenOf(data.tasks, id).length)
                    throw new Error("只有沒有子任務的工作可以手動更新狀態");
                  await store.saveTask(applyTaskState(task, state));
                })
              }
              onDelete={(task) => mutate(() => store.deleteTask(task.id))}
              onMoveProject={moveTask}
              onReschedule={async (task) => {
                try {
                  await mutate(() =>
                    store.saveTask(
                      task,
                      `調整排程：${format(new Date(task.planned_start), "MM/dd")} → ${format(new Date(task.planned_end), "MM/dd")}`,
                    ),
                  );
                } catch {
                  /* persistent banner */
                }
              }}
            />
          )}
        </div>
        <footer className="workspace-footer">
          <div className="legend plot-health-legend">
            {Object.values(taskHealthStatuses).map((s) => (
              <span key={s.label}>
                <b style={{ color: s.color }}>{s.symbol}</b>
                {s.label}
              </span>
            ))}
            <span>
              <b style={{ color: "#45dec4" }}>✓</b>已完成
            </span>
          </div>
          <div className="legend task-status-legend">
            {Object.values(taskStateOptions).map((s) => (
              <span key={s.label}>
                <i style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
          <span title={Intl.DateTimeFormat().resolvedOptions().timeZone}>
            {view === "daily"
              ? "逾期保留原期限"
              : following
                ? "跟隨今天"
                : "手動瀏覽"}
          </span>
        </footer>
      </main>
      {!mobileViewport &&
        editingProjectId &&
        data.projects.some((p) => p.id === editingProjectId) && (
          <Dialog
            title={`編輯專案 ${data.projects.find((p) => p.id === editingProjectId)!.name}`}
            onClose={() => setEditingProjectId(null)}
          >
            <ProjectEditor
              key={editingProjectId}
              project={data.projects.find((p) => p.id === editingProjectId)!}
              assignees={data.assignees}
              busy={busy}
              onClose={() => setEditingProjectId(null)}
              onSave={(value) => mutate(() => store.saveProject(value))}
            />
          </Dialog>
        )}
      {!mobileViewport && manager && (
        <Manager
          kind={manager}
          data={data}
          busy={busy}
          onClose={() => setManager(null)}
          onSave={(item) =>
            mutate(() =>
              manager === "projects"
                ? store.saveProject(item as Project)
                : store.saveAssignee(item as Assignee),
            )
          }
        />
      )}
      {help && (
        <Dialog title="使用說明" onClose={() => setHelp(false)}>
          <div className="help-content">
            <h3>階層式甘特圖</h3>
            <p>
              桌面只有甘特圖，已移除左側工作清單。所有主工作前都有箭頭，
              點開後可按「新增子任務」。新增工作直接開啟浮動編輯視窗，
              點長條或子任務文字也能編輯，按取消或 Esc 關閉。
              點子任務圓點切換完成，取消完成時恢復原先的未完成狀態；期限在子任務編輯視窗內調整。
              長條前的頭像可更換 OWNER；
              已完成顯示綠色實心點與青綠字，未完成顯示白色中空點與白字。
              專案請由側欄 DR 編碼旁的鉛筆編輯。
            </p>
            <h3>排程與進度</h3>
            <p>
              主工作開始與 DUE DATE 用長條及兩端拖曳調整。主工作與同組子任務各依
              DUE DATE 由近到遠排序， 子任務不顯示甘特線條。
              手機可查看專案與更新葉任務狀態，新增、改期、搬移與管理請使用桌面。主工作排程不會連動子任務。無子任務時：完成為
              100%，其他為 0%；有子任務時自動平均，全數完成時主工作自動完成。
            </p>
            <h3>跨專案移動</h3>
            <p>
              桌面在主工作編輯視窗選擇「移至專案」並儲存，子任務一起移動，
              保留日期、OWNER 與狀態。成功後可復原。子任務不單獨跨專案移動；
              手機不提供專案搬移。
            </p>
            <h3>主工作狀態</h3>
            <p>
              主、子任務共用 ◎ 順利進行、○ 執行中、△ 方案待決、× 無方向與 ✓
              已完成。 有子任務的主工作自動取未完成子任務中最差的狀態：× ＞ △ ＞
              ○ ＞ ◎， 全部完成時顯示
              ✓；無子任務才可手動選擇。不連動專案健康狀態，
              舊資料未設定時不自動推測。
            </p>
            <h3>日期與 DR</h3>
            <p>
              週次採 ISO 週一制，跨年顯示 ISO
              週年份。六日與平日樣式相同。紅線代表今天 00:00。DR
              定義依《DR1-DR7_專案階段與狀態編碼定義.pdf》第 2～5
              頁，與工作狀態及完成率分開管理。
            </p>
            <p>
              {demo
                ? "目前為示範模式：重新整理即重置，不會上傳雲端。"
                : "資料儲存於你的 Supabase 個人工作空間。"}
            </p>
            {!supabase && (
              <p>
                尚未設定 Supabase。請依 README 執行所有
                migration、建立帳號並設定公開連線變數；勿使用 service_role 或
                secret key。
              </p>
            )}
            <button onClick={exportData}>
              <ArrowDownToLine size={15} />
              匯出目前資料
            </button>
            <a
              href="https://github.com/i5421jeffrey/work-timeline"
              target="_blank"
              rel="noreferrer"
            >
              原始碼與設定說明 ↗
            </a>
          </div>
        </Dialog>
      )}
    </div>
  );
}
