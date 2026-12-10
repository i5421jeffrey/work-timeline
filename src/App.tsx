import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  CalendarDays,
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
import { format, startOfDay, addDays } from "date-fns";
import Gantt from "./Gantt";
import { Dialog, Manager } from "./Dialogs";
import { cloudStore, createDemoStore, supabase } from "./store";
import { newTask } from "./time";
import { priorities, statuses } from "./types";
import { drStages, drStatuses, projectCode } from "./project";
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
          <button className="primary" disabled={busy} type="submit">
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
    [authReady, setAuthReady] = useState(!supabase);
  const [demo, setDemo] = useState(!supabase);
  const demoStore = useMemo(createDemoStore, []);
  const store = demo ? demoStore : cloudStore;
  const active = useRef<Store>(store);
  const [data, setData] = useState<Snapshot>(empty);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [quickId, setQuickId] = useState<string | null>(null);
  const [manager, setManager] = useState<"projects" | "assignees" | null>(null),
    [help, setHelp] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState(""),
    [project, setProject] = useState(""),
    [assignee, setAssignee] = useState("");
  const [status, setStatus] = useState(""),
    [priority, setPriority] = useState("");
  const [stage, setStage] = useState(""),
    [health, setHealth] = useState("");
  const [sort, setSort] = useState("planned_start");
  const [scale, setScale] = useState<"day" | "week" | "month">("week"),
    [zoom, setZoom] = useState(1);
  const [following, setFollowing] = useState(true),
    [todayToken, setTodayToken] = useState(0),
    [now, setNow] = useState(new Date());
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
    const id = ++requestId.current,
      next = await store.load();
    if (active.current === store && id === requestId.current) setData(next);
  }, [store]);
  useEffect(() => {
    active.current = store;
    requestId.current++;
    setData(empty);
    setQuickId(null);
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
  const visible = useMemo(() => {
    const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
    return data.tasks
      .filter((t) => {
        if (t.id === quickId) return true;
        const p = data.projects.find((p) => p.id === t.project_id);
        return (
          (!query ||
            `${t.title} ${t.description} ${t.latest_update} ${t.notes}`
              .toLowerCase()
              .includes(query.toLowerCase())) &&
          (!project || t.project_id === project) &&
          (!assignee || t.assignee_id === assignee) &&
          (!status || t.status === status) &&
          (!priority || t.priority === priority) &&
          (!stage || p?.dr_stage === +stage) &&
          (!health || p?.dr_status === +health)
        );
      })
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
          Date.parse(a[sort as "planned_start" | "planned_end"]) -
          Date.parse(b[sort as "planned_start" | "planned_end"])
        );
      });
  }, [
    data,
    query,
    project,
    assignee,
    status,
    priority,
    stage,
    health,
    sort,
    quickId,
  ]);
  async function addTask() {
    const start = startOfDay(new Date());
    const task = {
      ...newTask(),
      title: "新工作",
      project_id: project || null,
      assignee_id:
        assignee ||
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
          : { ...d, tasks: [...d.tasks, task] },
      );
      setQuery("");
      setStatus("");
      setPriority("");
      setStage("");
      setHealth("");
      setQuickId(task.id);
      setFollowing(true);
      setTodayToken((t) => t + 1);
    } catch {
      /* error stays visible */
    }
  }
  function exportData() {
    const blob = new Blob(
      [
        JSON.stringify(
          { version: 2, exported_at: new Date().toISOString(), ...data },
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
  const filterCount = [
    project,
    assignee,
    status,
    priority,
    stage,
    health,
  ].filter(Boolean).length;
  if (!authReady)
    return (
      <div className="loading-screen">
        <LoaderCircle className="spin" />
        正在開啟工作空間…
      </div>
    );
  if (!demo && !user) return <Login onDemo={() => setDemo(true)} />;
  return (
    <div className="app-shell compact-workspace">
      <aside className="sidebar">
        <a className="brand" href="./" aria-label="Work Timeline 首頁">
          <div className="brand-symbol">
            <Activity size={19} />
          </div>
          <span>Work Timeline</span>
        </a>
        <button
          className="nav-button active"
          onClick={() => {
            setProject("");
            setStatus("");
          }}
        >
          <CalendarDays size={16} />
          時間軸<span>{data.tasks.length}</span>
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
            專案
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
                <span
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
            ))}
        </div>
        <div className="sidebar-bottom">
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
            匯出備份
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
        <header className="compact-header">
          <h1>工作時間軸</h1>
          {demo && (
            <button
              className="demo-indicator"
              title="示範資料不會儲存，重新整理後重置。點擊查看 Supabase 設定。"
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
            aria-label="負責人管理"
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
        <div className="compact-toolbar">
          <div className="search-field">
            <Search size={14} />
            <input
              aria-label="搜尋工作"
              placeholder="搜尋…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button
            className={`filter-toggle ${filterCount ? "selected" : ""}`}
            aria-expanded={filtersOpen}
            aria-controls="timeline-filters"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <ListFilter size={14} />
            篩選{filterCount ? ` ${filterCount}` : ""}
          </button>
          <select
            aria-label="排序方式"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="planned_start">開始 ↑</option>
            <option value="planned_end">期限 ↑</option>
            <option value="priority">優先級 ↑</option>
            <option value="project">專案 ↑</option>
            <option value="assignee">負責人 ↑</option>
            <option value="status">工作狀態 ↑</option>
          </select>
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
              <span>今天</span>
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
        {filtersOpen && (
          <div className="compact-filters" id="timeline-filters">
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
              <option value="">工作狀態</option>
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
            <select
              aria-label="篩選 DR 階段"
              value={stage}
              onChange={(e) => setStage(e.target.value)}
            >
              <option value="">DR 階段</option>
              {Object.entries(drStages).map(([s, label]) => (
                <option key={s} value={s}>
                  DR{s} {label}
                </option>
              ))}
            </select>
            <select
              aria-label="篩選專案健康"
              value={health}
              onChange={(e) => setHealth(e.target.value)}
            >
              <option value="">專案健康</option>
              {Object.entries(drStatuses).map(([s, v]) => (
                <option key={s} value={s}>
                  {v.symbol} {v.label}
                </option>
              ))}
            </select>
            <button
              className="text-button"
              onClick={() => {
                setQuery("");
                setProject("");
                setAssignee("");
                setStatus("");
                setPriority("");
                setStage("");
                setHealth("");
              }}
            >
              清除
            </button>
          </div>
        )}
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
              讀取中…
            </div>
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
              quickId={quickId}
              onQuickDone={() => setQuickId(null)}
              onSave={(task, update) =>
                mutate(() => store.saveTask(task, update))
              }
              onDelete={(task) => mutate(() => store.deleteTask(task.id))}
              onSaveProject={(p) => mutate(() => store.saveProject(p))}
              onReschedule={async (task) => {
                try {
                  await mutate(() =>
                    store.saveTask(
                      task,
                      `調整排程：${format(new Date(task.planned_start), "MM/dd HH:mm")} → ${format(new Date(task.planned_end), "MM/dd HH:mm")}`,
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
            <h3>新增與編輯</h3>
            <p>
              新增工作會直接插入今天的圖表，輸入名稱後按
              Enter。拖曳長條改期、拖曳兩端改起訖；點左側鉛筆，在原列編輯資訊。點專案
              DR 編碼可在左側編輯專案狀態。手機可用左側列表輸入精確日期。
            </p>
            <h3>專案階段與健康狀態</h3>
            <p>
              依《DR1-DR7_專案階段與狀態編碼定義.pdf》第 2～5 頁：DR1～DR7
              表示生命週期階段；◎ 順利、○ 執行中／待成果、△ 方案待決、×
              無解法／無方向。DR4-3 是 DR4 加健康狀態 3，不是子階段。DR
              推進需確認
              Gate；健康變差不使階段倒退。工作完成百分比不會自動改變專案 DR。
            </p>
            <h3>時間與儲存</h3>
            <p>
              紅線代表今天
              00:00，跨日移動時間軸、不改工作日期。手動瀏覽後按「今天」恢復置中。日期依裝置時區顯示。
            </p>
            <p>
              {demo
                ? "目前為示範模式：資料只存在記憶體，重新整理後重置，不會上傳雲端。"
                : "真實資料儲存於你的 Supabase 帳號工作空間。"}
            </p>
            {!supabase && (
              <p>
                尚未設定 Supabase，請依 Repository README 執行所有
                migration、建立帳號並設定 GitHub Actions
                的公開連線變數。禁止使用 service_role 或 secret key。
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
