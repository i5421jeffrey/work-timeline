import {
  Activity,
  ArrowUp,
  Bell,
  Bot,
  CalendarDays,
  Cat,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  CircleHelp,
  FileText,
  FolderKanban,
  GitBranch,
  House,
  Inbox,
  Layers,
  Link2,
  ListTodo,
  Maximize2,
  Mic,
  MoreHorizontal,
  Plus,
  Settings2,
  Sparkles,
  Star,
  UserRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "./visual-preview.css";

type PreviewTask = {
  name: string;
  project: string;
  code: string;
  due: string;
  start: number;
  span: number;
  progress: number;
  owner: number;
  status: "active" | "waiting" | "done";
  overdue?: boolean;
  expanded?: boolean;
};
const tasks: PreviewTask[] = [
  {
    name: "RCM 系統需求與範圍確認",
    project: "RCM",
    code: "DR2-1",
    due: "12/18",
    start: 2,
    span: 8,
    progress: 65,
    owner: 0,
    status: "active",
  },
  {
    name: "確認廠商交付規格",
    project: "RCM",
    code: "DR2-2",
    due: "12/13",
    start: 0,
    span: 5,
    progress: 40,
    owner: 2,
    status: "waiting",
    overdue: true,
  },
  {
    name: "編寫設備分析腳本",
    project: "T5833",
    code: "DR4-2",
    due: "12/21",
    start: 3,
    span: 10,
    progress: 33,
    owner: 0,
    status: "active",
    expanded: true,
  },
  {
    name: "自動化流程與異常驗證",
    project: "RPA",
    code: "DR3-1",
    due: "12/19",
    start: 5,
    span: 6,
    progress: 0,
    owner: 1,
    status: "active",
  },
  {
    name: "整理本週設備維修紀錄",
    project: "日常設備管理",
    code: "DR6-1",
    due: "12/17",
    start: 4,
    span: 5,
    progress: 100,
    owner: 1,
    status: "done",
  },
];
const checklist = [
  { name: "錄製設備操作畫面", owner: 0, due: "12/14", done: true },
  { name: "分析畫面截圖", owner: 1, due: "12/15", done: true },
  { name: "確認執行參數", owner: 2, due: "12/16", done: false },
  { name: "確認異常處理流程", owner: 0, due: "12/18", done: false },
  { name: "繪製系統架構圖", owner: 1, due: "12/19", done: false },
  { name: "補齊完整流程分支", owner: 2, due: "12/21", done: false },
];
const projects = [
  { name: "RCM", color: "teal", icon: GitBranch, count: 4 },
  { name: "RPA", color: "violet", icon: Sparkles, count: 3 },
  { name: "RTM", color: "blue", icon: Layers, count: 2 },
  { name: "T5833", color: "amber", icon: Bot, count: 5 },
];
const owners = [
  { icon: UserRound, name: "自己", tone: "blue" },
  { icon: Cat, name: "工程同事", tone: "teal" },
  { icon: Bot, name: "設備廠商", tone: "amber" },
];
function IconButton({
  icon: Icon,
  label,
  active = false,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className={`vp-icon ${active ? "selected" : ""}`}
      aria-label={label}
      title={`${label} · 外觀示意`}
    >
      <Icon size={17} strokeWidth={1.6} />
    </button>
  );
}
function Owner({ id }: { id: number }) {
  const owner = owners[id],
    Icon = owner.icon;
  return (
    <span className={`vp-owner ${owner.tone}`} title={owner.name}>
      <Icon size={13} strokeWidth={1.8} />
    </span>
  );
}
function ProjectNav({
  name,
  icon: Icon,
  tone = "",
  end,
  active = false,
}: {
  name: string;
  icon: LucideIcon;
  tone?: string;
  end?: string;
  active?: boolean;
}) {
  return (
    <button type="button" className={`vp-nav ${active ? "active" : ""}`}>
      <Icon size={16} strokeWidth={1.5} className={tone} />
      <span>{name}</span>
      {end && <small>{end}</small>}
    </button>
  );
}
function TaskRow({ task }: { task: PreviewTask }) {
  return (
    <>
      <div className={`vp-work-row ${task.expanded ? "expanded" : ""}`}>
        <div className="vp-task-meta">
          <button
            type="button"
            className="vp-disclosure"
            aria-label={`展開 ${task.name}`}
            aria-expanded={!!task.expanded}
          >
            {task.expanded ? (
              <ChevronDown size={12} />
            ) : (
              <ChevronRight size={12} />
            )}
          </button>
          <div className="vp-task-name">
            <div>
              <span className={`vp-state ${task.status}`} />
              {task.name}
            </div>
            <small>
              {task.project}
              <span>·</span>
              {task.code}
              {task.expanded && <em>2 / 6</em>}
            </small>
          </div>
          <Owner id={task.owner} />
          <time className={task.overdue ? "late" : ""}>{task.due}</time>
          <button
            type="button"
            className="vp-row-more"
            aria-label={`更多 ${task.name}`}
          >
            <MoreHorizontal size={14} />
          </button>
        </div>
        <div className="vp-track">
          <div
            className={`vp-schedule ${task.status}`}
            style={{
              left: `${(task.start / 14) * 100}%`,
              width: `${(task.span / 14) * 100}%`,
            }}
          >
            <span
              className="vp-progress"
              style={{ width: `${task.progress}%` }}
            />
            <span className="vp-bar-caption">{task.name}</span>
            <b>{task.progress}%</b>
          </div>
          {task.overdue && (
            <span
              className="vp-late-extension"
              style={{
                left: `${((task.start + task.span) / 14) * 100}%`,
                width: `${(0.5 / 14) * 100}%`,
              }}
            />
          )}
        </div>
      </div>
      {task.expanded && (
        <div className="vp-checklist" aria-label="子任務 Checklist">
          {checklist.map((item) => (
            <div
              className={`vp-check-row ${item.done ? "done" : ""}`}
              key={item.name}
            >
              <div className="vp-check-meta">
                <span className="vp-check-indent" />
                <button
                  type="button"
                  className="vp-check"
                  role="checkbox"
                  aria-checked={item.done}
                  aria-label={item.name}
                >
                  {item.done && <Check size={10} strokeWidth={2.8} />}
                </button>
                <span className="vp-check-name">{item.name}</span>
                <Owner id={item.owner} />
                <time>{item.due}</time>
                <span />
              </div>
              <div className="vp-check-space" />
            </div>
          ))}
          <div className="vp-check-add">
            <button type="button">
              <Plus size={12} />
              新增子任務
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function VisualPreview() {
  return (
    <div className="visual-preview">
      <div className="vp-shell">
        <nav className="vp-rail" aria-label="工作空間導覽">
          <div className="vp-logo" aria-label="Work Timeline">
            <Activity size={20} strokeWidth={2} />
          </div>
          <div className="vp-rail-main">
            <IconButton icon={House} label="首頁" active />
            <IconButton icon={Inbox} label="收件匣" />
            <IconButton icon={ListTodo} label="工作清單" />
            <IconButton icon={Bot} label="Agent" />
            <IconButton icon={GitBranch} label="專案" />
          </div>
          <div className="vp-rail-bottom">
            <IconButton icon={CircleHelp} label="使用說明" />
            <IconButton icon={Settings2} label="設定" />
            <button
              type="button"
              className="vp-profile"
              aria-label="個人工作空間"
            >
              W
            </button>
          </div>
        </nav>
        <aside className="vp-sidebar">
          <div className="vp-sidebar-title">
            <span>工作空間</span>
            <div>
              <IconButton icon={MoreHorizontal} label="工作空間選項" />
              <IconButton icon={Plus} label="新增" />
            </div>
          </div>
          <div className="vp-primary-nav">
            <ProjectNav name="我的工作" icon={CircleDot} />
            <ProjectNav name="專案文件" icon={FileText} />
            <ProjectNav name="本週動態" icon={Sparkles} />
          </div>
          <div className="vp-nav-group">
            <div className="vp-group-title">
              收藏 <ChevronDown size={10} />
            </div>
            <ProjectNav
              name="專案時間軸"
              icon={CalendarDays}
              tone="teal"
              active
            />
            <ProjectNav name="每週工作筆記" icon={FileText} tone="amber" />
          </div>
          <div className="vp-nav-group">
            <div className="vp-group-title">
              Workspace <ChevronDown size={10} />
            </div>
            <ProjectNav name="全部專案" icon={FolderKanban} />
            <ProjectNav name="自動化流程" icon={GitBranch} />
            <ProjectNav name="OWNER" icon={UserRound} />
          </div>
          <div className="vp-nav-group">
            <div className="vp-group-title">
              我的專案 <ChevronDown size={10} />
              <button type="button" aria-label="新增專案">
                <Plus size={12} />
              </button>
            </div>
            {projects.map((project) => (
              <ProjectNav
                key={project.name}
                name={project.name}
                icon={project.icon}
                tone={project.color}
                end={String(project.count)}
              />
            ))}
          </div>
          <div className="vp-sidebar-foot">
            <span className="vp-online" />
            個人工作空間
            <IconButton icon={ChevronDown} label="切換工作空間" />
          </div>
        </aside>
        <main className="vp-main">
          <header className="vp-topbar">
            <div className="vp-breadcrumb">
              <FolderKanban size={16} className="teal" />
              <span>Workspace</span>
              <ChevronRight size={12} />
              <CalendarDays size={16} className="teal" />
              <strong>專案時間軸</strong>
              <button type="button" aria-label="收藏時間軸">
                <Star size={14} className="vp-star" fill="currentColor" />
              </button>
              <IconButton icon={MoreHorizontal} label="頁面選項" />
            </div>
            <div className="vp-top-actions">
              <span className="vp-preview-tag">UI Preview</span>
              <IconButton icon={Link2} label="複製連結" />
              <IconButton icon={Bell} label="通知" />
            </div>
          </header>
          <div className="vp-viewbar">
            <div className="vp-tabs">
              <button type="button" className="active">
                時間軸
              </button>
              <button type="button">專案總覽</button>
              <button type="button">工作清單</button>
              <button type="button">動態</button>
            </div>
            <div className="vp-view-actions">
              <IconButton icon={Layers} label="檢視設定" />
              <button type="button" className="vp-pill">
                <span className="vp-auto-icon">
                  <Sparkles size={14} />
                </span>
                Autopilot<span className="vp-on">On</span>
                <ChevronDown size={12} />
              </button>
              <button type="button" className="vp-pill">
                <Bot size={14} />
                Agent
              </button>
            </div>
          </div>
          <div className="vp-page-content">
            <div className="vp-heading">
              <div className="vp-heading-icon">
                <CalendarDays size={22} strokeWidth={1.4} />
              </div>
              <div>
                <h1>
                  專案時間軸<span>Overview</span>
                </h1>
                <p>讓每一項工作，都有清楚的下一步。</p>
              </div>
              <div className="vp-heading-actions">
                <button type="button" className="vp-pill">
                  <CalendarDays size={13} />
                  2026 年 12 月<ChevronDown size={11} />
                </button>
                <button type="button" className="vp-add">
                  <Plus size={14} />
                  新增工作
                </button>
              </div>
            </div>
            <div className="vp-timeline-tools">
              <div className="vp-project-context">
                <span className="vp-context-dot" />
                全部專案
                <ChevronDown size={11} />
                <span className="vp-tools-divider" />
                {tasks.length} 項工作
              </div>
              <div className="vp-scale">
                <div>
                  <button type="button">日</button>
                  <button type="button" className="active">
                    週
                  </button>
                  <button type="button">月</button>
                </div>
                <button type="button" className="vp-today-button">
                  回到今天
                </button>
                <IconButton icon={MoreHorizontal} label="時間軸選項" />
              </div>
            </div>
            <section className="vp-timeline" aria-label="專案時間軸外觀示意">
              <div className="vp-calendar-header">
                <div className="vp-meta-header">
                  <span>工作項目</span>
                  <span>OWNER</span>
                  <span>DUE DATE</span>
                  <span />
                </div>
                <div className="vp-calendar">
                  <div className="vp-weeks">
                    <span>DEC 2026 · W50</span>
                    <span>W51</span>
                    <span>W52</span>
                  </div>
                  <div className="vp-dates">
                    {Array.from({ length: 14 }, (_, i) => (
                      <div key={i} className={i === 5 ? "today" : ""}>
                        <span>
                          {["三", "四", "五", "六", "日", "一", "二"][i % 7]}
                        </span>
                        <b>{i + 9}</b>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="vp-timeline-body">
                <div className="vp-today-line" aria-hidden="true">
                  <span>今天</span>
                </div>
                {tasks.map((task) => (
                  <TaskRow key={task.name} task={task} />
                ))}
              </div>
            </section>
            <footer className="vp-canvas-footer">
              <div>
                <span className="vp-legend violet" />
                進行中
                <span className="vp-legend amber" />
                等待回覆
                <span className="vp-legend teal" />
                已完成
              </div>
              <span>示意資料 · 按鈕尚未接功能</span>
            </footer>
          </div>
          <aside
            className="vp-agent-composer"
            aria-label="Agent 輸入區外觀示意"
          >
            <div className="vp-composer-tabs">
              <div>
                <button type="button">
                  <Circle size={13} />
                  Issue
                </button>
                <button type="button" className="active">
                  <Sparkles size={13} />
                  Agent
                </button>
                <button type="button">
                  <GitBranch size={13} />
                  Code
                </button>
              </div>
              <div>
                <IconButton icon={Maximize2} label="展開 Agent" />
                <IconButton icon={X} label="關閉 Agent" />
              </div>
            </div>
            <div className="vp-composer-surface">
              <p>
                整理今天的工作，或開始一個新計畫
                <span className="vp-caret" />
              </p>
              <div className="vp-composer-bottom">
                <span>
                  <CalendarDays size={13} className="teal" />
                  我的工作空間
                  <ChevronDown size={10} />
                </span>
                <button type="button">
                  <Sparkles size={12} />
                  Work Agent
                  <ChevronDown size={10} />
                </button>
                <div className="vp-composer-spacer" />
                <IconButton icon={Plus} label="附加內容" />
                <IconButton icon={Mic} label="語音輸入" />
                <button type="button" className="vp-send" aria-label="傳送示意">
                  <ArrowUp size={16} />
                </button>
              </div>
            </div>
          </aside>
        </main>
      </div>
    </div>
  );
}
