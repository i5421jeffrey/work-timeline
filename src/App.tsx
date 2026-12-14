import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./styles.css";
import "./workspace-theme.css";
import "./task-popover.css";
import {
  Activity,
  ArrowDownToLine,
  CalendarDays,
  CircleHelp,
  Crosshair,
  FolderKanban,
  LoaderCircle,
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
import ProjectEditor from "./ProjectEditor";
import { Dialog, Manager } from "./Dialogs";
import { cloudStore, createDemoStore, supabase } from "./store";
import { newTask } from "./time";
import { statuses } from "./types";
import { drStatuses, projectCode } from "./project";
import { normalizeProgress } from "./tasks";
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
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [taskListOpen, setTaskListOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const openTaskList = useCallback(() => setTaskListOpen(true), []);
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
      data.tasks
        .filter(
          (t) =>
            !project ||
            (project === "__none__"
              ? t.project_id === null
              : t.project_id === project),
        )
        .sort(
          (a, b) =>
            a.planned_start.localeCompare(b.planned_start) ||
            a.id.localeCompare(b.id),
        ),
    [data.tasks, project],
  );
  async function addTask(parent?: Task): Promise<Task | null> {
    const start = startOfDay(new Date()),
      task = {
        ...newTask(),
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
        planned_start: start.toISOString(),
        planned_end: addDays(start, 1).toISOString(),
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
          className={`nav-button project-nav ${project === "__none__" ? "selected" : ""} ${dropTarget === "__none__" ? "drop-target" : ""}`}
          data-project-drop="__none__"
          aria-label="專案 未分類"
          onClick={() => setProject(project === "__none__" ? "" : "__none__")}
        >
          未分類
        </button>
        {data.projects
          .filter((p) => !p.archived)
          .map((p) => (
            <div className="project-nav-item" key={p.id}>
              <button
                className={`nav-button project-nav ${project === p.id ? "selected" : ""} ${dropTarget === p.id ? "drop-target" : ""}`}
                data-project-drop={p.id}
                aria-label={`專案 ${p.name}`}
                onClick={() => setProject(project === p.id ? "" : p.id)}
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
              <button
                className="icon-button project-edit"
                aria-label={`編輯專案 ${p.name}`}
                title={`編輯專案 ${p.name}`}
                disabled={busy || loading}
                onClick={() => setEditingProjectId(p.id)}
              >
                <Pencil size={13} />
              </button>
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
      <aside className="sidebar" aria-label="工作空間導覽">
        <a className="brand" href="./" aria-label="Work Timeline 首頁">
          <div className="brand-symbol">
            <Activity size={19} />
          </div>
          <span>Work Timeline</span>
        </a>
        <button
          className={`nav-button ${!project ? "active" : ""}`}
          aria-label="全部工作"
          title="全部工作"
          onClick={() => setProject("")}
        >
          <CalendarDays size={16} />
          全部工作<span>{data.tasks.filter((t) => !t.parent_id).length}</span>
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
          <button
            className="nav-button"
            aria-label="使用說明"
            title="使用說明"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={16} />
            使用說明
          </button>
          <button
            className="nav-button"
            aria-label="匯出備份"
            title="匯出備份"
            onClick={exportData}
            disabled={loading}
          >
            <ArrowDownToLine size={16} />
            匯出備份
          </button>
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
      <main className="workspace">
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
          <h1>工作時間軸</h1>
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
          <button
            className="icon-button mobile-manage"
            aria-label="專案管理"
            onClick={() => setManager("projects")}
          >
            <FolderKanban size={15} />
          </button>
          <button
            className="icon-button mobile-manage"
            aria-label="OWNER 管理"
            onClick={() => setManager("assignees")}
          >
            <Users size={15} />
          </button>
          <button
            className="icon-button"
            aria-label="使用說明"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={15} />
          </button>
          <button
            className="primary add-task"
            disabled={busy || loading}
            onClick={() => void addTask()}
          >
            <Plus size={15} />
            新增工作
          </button>
        </header>
        <nav className="mobile-projects" aria-label="手機專案切換與拖放">
          <button onClick={() => setProject("")}>全部</button>
          {projectButtons()}
        </nav>
        <div className="compact-toolbar chart-only-toolbar">
          <button
            className="icon-button task-list-toggle"
            aria-label={taskListOpen ? "收合工作清單" : "展開工作清單"}
            aria-expanded={taskListOpen}
            aria-controls="task-timeline"
            onClick={() => setTaskListOpen((open) => !open)}
          >
            {taskListOpen ? (
              <PanelLeftClose size={17} />
            ) : (
              <PanelLeftOpen size={17} />
            )}
          </button>
          <span className="current-project">
            {project
              ? data.projects.find((p) => p.id === project)?.name || "未分類"
              : "全部專案"}
          </span>
          <div className="spacer" />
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
        <div className="timeline-wrap">
          {loading ? (
            <div className="loading-screen">
              <LoaderCircle className="spin" size={20} />
              讀取中…
            </div>
          ) : (
            <Gantt
              listOpen={taskListOpen}
              onOpenList={openTaskList}
              tasks={visible}
              data={data}
              now={now}
              dayWidth={{ day: 112, week: 64, month: 22 }[scale] * zoom}
              todayToken={todayToken}
              following={following}
              setFollowing={setFollowing}
              busy={busy}
              quickId={quickId}
              onQuickDone={() => setQuickId(null)}
              onAddSubtask={addTask}
              onSave={(task) => mutate(() => store.saveTask(task))}
              onDelete={(task) => mutate(() => store.deleteTask(task.id))}
              onMoveProject={moveTask}
              onDragTarget={setDropTarget}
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
          <div className="legend">
            {Object.values(statuses).map((s) => (
              <span key={s.label}>
                <i style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
          <span title={Intl.DateTimeFormat().resolvedOptions().timeZone}>
            {following ? "跟隨今天" : "手動瀏覽"}
          </span>
        </footer>
      </main>
      {editingProjectId &&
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
      {manager && (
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
              桌面點箭頭展開子任務 Checklist，按「新增子任務」直接插入清單列。
              勾選完成，取消勾選恢復尚未開始；每列有獨立 OWNER 與 DUE DATE，
              點日期可開啟日期選擇器。桌面工作清單預設收合，可按工具列按鈕展開。
              點鉛筆或長條會在工作旁開啟浮動編輯視窗，按取消或 Esc 關閉。
              右側長條前的箭頭可展開子任務文字清單，頭像可更換 OWNER；
              已完成顯示綠色實心點與青綠字，未完成顯示白色中空點與白字。
              專案請由側欄 DR 編碼旁的鉛筆編輯。
            </p>
            <h3>排程與進度</h3>
            <p>
              主工作開始與 DUE DATE
              用長條及兩端拖曳調整；桌面子任務不顯示甘特線條，逾期只將清單日期標紅。
              手機暫時沿用既有介面。主工作排程不會連動子任務。無子任務時：完成為
              100%，其他為
              0%；有子任務時自動平均。全數完成會提示結案，不自動完成主工作。
            </p>
            <h3>跨專案移動</h3>
            <p>
              拖曳主工作左側把手至專案，子任務一起移動並保留日期、OWNER
              與狀態。成功後可復原。子任務不單獨跨專案移動；手機可拖到上方專案列。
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
