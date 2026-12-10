import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  Crosshair,
  FolderKanban,
  ListFilter,
  LoaderCircle,
  LogOut,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { format } from "date-fns";
import Gantt from "./Gantt";
import { Dialog, Manager, TaskEditor } from "./Dialogs";
import { cloudStore, createDemoStore, supabase } from "./store";
import { isOverdue, newTask } from "./time";
import { priorities, statuses } from "./types";
import type { Assignee, Project, Snapshot, Store, Task } from "./types";

const empty: Snapshot = { projects: [], assignees: [], tasks: [], updates: [] };

function Login({ onDemo }: { onDemo(): void }) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <main className="login-page">
      <div className="login-panel">
        <div className="brand-symbol">
          <Activity size={22} />
        </div>
        <div className="eyebrow">YOUR WORK, IN PERSPECTIVE</div>
        <h1>Work Timeline</h1>
        <p className="muted">把今天放在中心，讓每項工作都有方向。</p>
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
          <button className="primary" disabled={busy} type="submit">
            {busy ? "登入中…" : "登入工作空間"}
          </button>
        </form>
        <button className="text-button" onClick={onDemo}>
          先探索示範工作空間 →
        </button>
        <small className="muted">
          個人工作空間。帳號由 Supabase 專案管理者建立。
        </small>
      </div>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState<string | null>(null),
    [authReady, setAuthReady] = useState(!supabase);
  const [demo, setDemo] = useState(!supabase);
  const demoStore = useMemo(createDemoStore, []);
  const store = demo ? demoStore : cloudStore;
  const active = useRef<Store>(store);
  const [data, setData] = useState<Snapshot>(empty),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [selected, setSelected] = useState<Task | null>(null);
  const [manager, setManager] = useState<"projects" | "assignees" | null>(null),
    [help, setHelp] = useState(false);
  const [query, setQuery] = useState(""),
    [project, setProject] = useState(""),
    [assignee, setAssignee] = useState(""),
    [status, setStatus] = useState(""),
    [priority, setPriority] = useState("");
  const [sort, setSort] = useState("planned_start"),
    [onlyOverdue, setOnlyOverdue] = useState(false);
  const [scale, setScale] = useState<"day" | "week" | "month">("week"),
    [zoom, setZoom] = useState(1);
  const [following, setFollowing] = useState(true),
    [todayToken, setTodayToken] = useState(0),
    [now, setNow] = useState(new Date());
  const mutationLock = useRef(false);
  const requestId = useRef(0);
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
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    const next = await store.load();
    if (active.current === store && id === requestId.current) setData(next);
  }, [store]);
  useEffect(() => {
    active.current = store;
    requestId.current++;
    setData(empty);
    setSelected(null);
    setManager(null);
    setError("");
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
          `資料已寫入，但重新載入失敗：${(e as Error).message}。請重新載入查看最新資料，勿重複提交`,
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
  const visible = useMemo(() => {
    const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
    return data.tasks
      .filter(
        (t) =>
          (!query ||
            `${t.title} ${t.description} ${t.latest_update} ${t.notes}`
              .toLowerCase()
              .includes(query.toLowerCase())) &&
          (!project || t.project_id === project) &&
          (!assignee || t.assignee_id === assignee) &&
          (!status ||
            (status === "open"
              ? t.status !== "completed"
              : t.status === status)) &&
          (!priority || t.priority === priority) &&
          (!onlyOverdue || isOverdue(t, now)),
      )
      .sort((a, b) => {
        if (sort === "priority") return rank[a.priority] - rank[b.priority];
        if (sort === "project")
          return (
            data.projects.find((p) => p.id === a.project_id)?.name || ""
          ).localeCompare(
            data.projects.find((p) => p.id === b.project_id)?.name || "",
          );
        if (sort === "assignee")
          return (
            data.assignees.find((p) => p.id === a.assignee_id)?.name || ""
          ).localeCompare(
            data.assignees.find((p) => p.id === b.assignee_id)?.name || "",
          );
        if (sort === "status")
          return (
            Object.keys(statuses).indexOf(a.status) -
            Object.keys(statuses).indexOf(b.status)
          );
        return (
          new Date(a[sort as "planned_start" | "planned_end"]).getTime() -
          new Date(b[sort as "planned_start" | "planned_end"]).getTime()
        );
      });
  }, [
    data,
    query,
    project,
    assignee,
    status,
    priority,
    onlyOverdue,
    sort,
    now,
  ]);
  function exportData() {
    const blob = new Blob(
      [
        JSON.stringify(
          { version: 1, exported_at: new Date().toISOString(), ...data },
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
  const counts = {
    open: data.tasks.filter((t) => t.status !== "completed").length,
    progress: data.tasks.filter((t) => t.status === "in_progress").length,
    overdue: data.tasks.filter((t) => isOverdue(t, now)).length,
  };
  if (!authReady)
    return (
      <div className="loading-screen">
        <LoaderCircle className="spin" /> 正在開啟工作空間…
      </div>
    );
  if (!demo && !user) return <Login onDemo={() => setDemo(true)} />;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="./" aria-label="Work Timeline 首頁">
          <div className="brand-symbol">
            <Activity size={19} />
          </div>
          <span>
            Work Timeline<small>個人工作空間</small>
          </span>
          <ChevronDown size={13} />
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <button
          className="nav-button active"
          onClick={() => {
            setOnlyOverdue(false);
            setStatus("");
          }}
        >
          <CalendarDays size={16} />
          工作時間軸<span>{data.tasks.length}</span>
        </button>
        <button className="nav-button" onClick={() => setManager("projects")}>
          <FolderKanban size={16} />
          專案管理
        </button>
        <button className="nav-button" onClick={() => setManager("assignees")}>
          <Users size={16} />
          負責人管理
        </button>
        <div className="sidebar-section">
          <div className="workspace-label">
            PROJECTS{" "}
            <button
              className="icon-button"
              aria-label="新增專案"
              onClick={() => setManager("projects")}
            >
              <Plus size={13} />
            </button>
          </div>
          {data.projects
            .filter((p) => !p.archived)
            .map((p) => (
              <button
                key={p.id}
                className={`nav-button project-nav ${project === p.id ? "selected" : ""}`}
                onClick={() => setProject(project === p.id ? "" : p.id)}
              >
                <i className="project-square" style={{ background: p.color }} />
                {p.name}
                <span>
                  {
                    data.tasks.filter(
                      (t) => t.project_id === p.id && t.status !== "completed",
                    ).length
                  }
                </span>
              </button>
            ))}
          {!data.projects.length && (
            <p className="sidebar-hint">建立專案，整理你的工作。</p>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="workspace-status">
            <i className={demo ? "demo-dot" : "cloud-dot"} />
            {demo ? "示範工作空間" : "Supabase 雲端工作空間"}
          </div>
          <button className="nav-button" onClick={() => setHelp(true)}>
            <CircleHelp size={16} />
            使用說明
          </button>
          <button
            className="nav-button"
            onClick={exportData}
            disabled={loading}
          >
            <ArrowDownToLine size={16} />
            匯出資料備份
          </button>
          {supabase && (
            <button
              className="nav-button"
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
        <header className="topbar">
          <div className="breadcrumb">
            <Activity size={15} />
            <span>工作空間</span>
            <span>/</span>
            <strong>時間軸</strong>
          </div>
          <div className="top-actions">
            <span className="today-text">{format(now, "yyyy.MM.dd")}</span>
            <button
              className="icon-button"
              aria-label="使用說明"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={16} />
            </button>
          </div>
        </header>
        {demo && (
          <div className="demo-banner">
            <span>
              <b>示範模式</b>　資料僅供體驗，重新整理即重置；未儲存至雲端。
            </span>
            <button onClick={() => setHelp(true)}>
              {supabase ? "連線說明" : "設定 Supabase"} →
            </button>
          </div>
        )}
        <section className="page-heading">
          <div>
            <div className="eyebrow">A LITTLE CLARITY, EVERY DAY</div>
            <h1>
              工作時間軸<span className="count-badge">{data.tasks.length}</span>
            </h1>
            <p>以今天為中心，掌握每一項執行與追蹤。</p>
          </div>
          <div className="heading-actions">
            <button
              className="mobile-manage"
              onClick={() => setManager("projects")}
            >
              <FolderKanban size={15} />
              專案
            </button>
            <button
              className="mobile-manage"
              onClick={() => setManager("assignees")}
            >
              <Users size={15} />
              負責人
            </button>
            <button
              className="primary"
              disabled={busy || loading}
              onClick={() => setSelected(newTask())}
            >
              <Plus size={16} />
              新增工作
            </button>
          </div>
        </section>
        <div className="summary">
          <button
            className={status === "open" ? "selected" : ""}
            onClick={() => {
              setStatus(status === "open" ? "" : "open");
              setOnlyOverdue(false);
            }}
          >
            <i />
            待追蹤 <strong>{counts.open}</strong>
          </button>
          <button
            onClick={() => {
              setStatus("in_progress");
              setOnlyOverdue(false);
            }}
          >
            <i className="purple" />
            進行中 <strong>{counts.progress}</strong>
          </button>
          <button
            className={onlyOverdue ? "selected" : ""}
            onClick={() => {
              setOnlyOverdue(!onlyOverdue);
              setStatus("");
            }}
          >
            <i className="red" />
            已逾期 <strong>{counts.overdue}</strong>
          </button>
          <span className="summary-hint">每項工作，都是你關注的進度</span>
        </div>
        <div className="filterbar">
          <div className="search-field">
            <Search size={14} />
            <input
              aria-label="搜尋工作"
              placeholder="搜尋工作…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="filters">
            <ListFilter size={14} />
            <select
              aria-label="篩選專案"
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option value="">所有專案</option>
              {data.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="篩選負責人"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">負責人</option>
              {data.assignees.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              aria-label="篩選狀態"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">狀態</option>
              <option value="open">所有未完成</option>
              {Object.entries(statuses).map(([s, v]) => (
                <option key={s} value={s}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              aria-label="篩選優先級"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="">優先級</option>
              {Object.entries(priorities).map(([s, v]) => (
                <option key={s} value={s}>
                  {v}
                </option>
              ))}
            </select>
            {(query ||
              project ||
              assignee ||
              status ||
              priority ||
              onlyOverdue) && (
              <button
                className="text-button"
                onClick={() => {
                  setQuery("");
                  setProject("");
                  setAssignee("");
                  setStatus("");
                  setPriority("");
                  setOnlyOverdue(false);
                }}
              >
                清除
              </button>
            )}
          </div>
        </div>
        <div className="timeline-toolbar">
          <div className="toolbar-left">
            <select
              aria-label="排序方式"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="planned_start">開始時間 ↑</option>
              <option value="planned_end">完成期限 ↑</option>
              <option value="priority">優先級 ↑</option>
              <option value="project">所屬專案 ↑</option>
              <option value="assignee">負責人 ↑</option>
              <option value="status">工作狀態 ↑</option>
            </select>
            <span className="muted result-count">{visible.length} 項工作</span>
          </div>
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
              回到今天
            </button>
            <button
              className="icon-button"
              aria-label="重新載入資料"
              disabled={busy || loading}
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
        <div className="timeline-wrap">
          {loading ? (
            <div className="loading-screen">
              <LoaderCircle className="spin" size={20} />
              讀取工作資料…
            </div>
          ) : (
            <Gantt
              tasks={visible}
              projects={data.projects}
              assignees={data.assignees}
              now={now}
              dayWidth={{ day: 112, week: 64, month: 22 }[scale] * zoom}
              todayToken={todayToken}
              following={following}
              setFollowing={setFollowing}
              busy={busy}
              onSelect={setSelected}
              onReschedule={async (task) => {
                try {
                  await mutate(() =>
                    store.saveTask(
                      task,
                      `調整排程：${format(new Date(task.planned_start), "MM/dd HH:mm")} → ${format(new Date(task.planned_end), "MM/dd HH:mm")}`,
                    ),
                  );
                } catch {
                  /* displayed in persistent banner */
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
          <span>
            {following ? "跟隨今天" : "手動瀏覽"} ·{" "}
            {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </span>
        </footer>
      </main>
      {selected && (
        <TaskEditor
          key={selected.id}
          task={selected}
          data={data}
          busy={busy}
          onClose={() => setSelected(null)}
          onSave={async (task, update) => {
            await mutate(() => store.saveTask(task, update));
            setSelected(null);
          }}
          onDelete={async (task) => {
            await mutate(() => store.deleteTask(task.id));
            setSelected(null);
          }}
        />
      )}
      {manager && (
        <Manager
          kind={manager}
          data={data}
          busy={busy}
          onClose={() => setManager(null)}
          onSave={async (item) => {
            await mutate(() =>
              manager === "projects"
                ? store.saveProject(item as Project)
                : store.saveAssignee(item as Assignee),
            );
          }}
        />
      )}
      {help && (
        <Dialog title="關於 Work Timeline" onClose={() => setHelp(false)}>
          <div className="help-content">
            <h3>讓今天成為你的參考點</h3>
            <p>
              紅線代表當天
              00:00，預設位於時間軸中央。水平瀏覽會暫停跟隨，按「回到今天」恢復。跨日與網頁恢復前景時會重新校正。
            </p>
            <h3>操作時間軸</h3>
            <p>
              上下捲動查看工作；觸控板或底部捲軸左右瀏覽。點擊工作開啟詳細資料。桌面可拖曳長條改期，拖曳兩端調整日期，以整天為單位；精確時間請在詳情內修改。手機請點擊工作編輯。
            </p>
            <h3>{supabase ? "你的雲端工作空間" : "尚未設定 Supabase"}</h3>
            <p>
              {supabase
                ? "真實資料需登入後儲存於 Supabase。示範模式與雲端資料分開，不會自動將示範內容匯入。"
                : "目前使用可操作的示範資料，重新整理後重置。請依 Repository README 執行資料庫 migration、建立個人帳號，並設定 GitHub Actions 的 Supabase 公開連線變數。"}
            </p>
            <p>
              公開網站只包含程式碼，不包含工作資料。請勿在前端放入 service_role
              或 secret key。
            </p>
            <button onClick={exportData}>
              <ArrowDownToLine size={15} />
              匯出目前資料
            </button>
            <a
              href="https://github.com/i5421jeffrey/work-timeline"
              target="_blank"
              rel="noreferrer"
            >
              專案原始碼與部署說明 ↗
            </a>
          </div>
        </Dialog>
      )}
    </div>
  );
}
