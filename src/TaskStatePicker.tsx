import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { applyTaskState, childrenOf, taskState } from "./tasks";
import { taskStateOptions } from "./types";
import type { Snapshot, Task, TaskState } from "./types";

export default function TaskStatePicker({
  task,
  data,
  busy,
  onSave,
}: {
  task: Task;
  data: Snapshot;
  busy: boolean;
  onSave(task: Task): Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const state = taskState(task, data.tasks),
    derived = childrenOf(data.tasks, task.id).length > 0;
  const info = state
    ? taskStateOptions[state]
    : { symbol: "—", label: "未設定", color: "#96a79b" };
  const close = () => {
    setOpen(false);
    if (trigger.current?.isConnected)
      trigger.current.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (!open) return;
    const positionMenu = () => {
      if (!trigger.current) return;
      const box = trigger.current.getBoundingClientRect();
      const menuWidth = menu.current?.offsetWidth ?? 200;
      const menuHeight = menu.current?.offsetHeight ?? 200;
      const below = box.bottom + 6;
      const upperBound = Math.max(8, innerHeight - menuHeight - 8);
      const top =
        below <= upperBound
          ? below
          : Math.min(upperBound, box.top - menuHeight - 6);
      setPosition({
        left: Math.max(8, Math.min(box.left, innerWidth - menuWidth - 8)),
        top: Math.max(8, top),
      });
    };
    positionMenu();
    const node =
      menu.current?.querySelector<HTMLElement>('[aria-selected="true"]') ||
      menu.current?.querySelector<HTMLElement>('[role="option"]');
    node?.focus({ preventScroll: true });
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
    };
  }, [open]);
  useEffect(() => {
    if (derived) setOpen(false);
  }, [derived]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (
        !trigger.current?.contains(event.target as Node) &&
        !menu.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  if (derived)
    return (
      <output
        className="daily-state-chip derived"
        aria-label={`主工作狀態 ${task.title}`}
        title="由子任務自動判定"
        style={{ color: info.color }}
      >
        {info.symbol}
        <small>自動</small>
      </output>
    );
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="daily-state-chip"
        aria-label={`設定狀態 ${task.title}：${info.label}`}
        title={info.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={busy}
        style={{ color: info.color }}
        onClick={() => {
          setError("");
          setOpen((value) => !value);
        }}
      >
        {info.symbol}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            className="task-state-menu"
            role="listbox"
            aria-label={`選擇任務狀態 ${task.title}`}
            style={position}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
                return;
              }
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                const options = Array.from(
                  menu.current!.querySelectorAll<HTMLButtonElement>(
                    '[role="option"]',
                  ),
                );
                const current = options.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                const index =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? options.length - 1
                      : (current +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          options.length) %
                        options.length;
                options[index]?.focus();
              }
            }}
          >
            {(Object.keys(taskStateOptions) as TaskState[]).map((value) => (
              <button
                type="button"
                role="option"
                key={value}
                aria-selected={value === state}
                disabled={busy}
                style={{ color: taskStateOptions[value].color }}
                onClick={async () => {
                  try {
                    await onSave(applyTaskState(task, value));
                    close();
                  } catch (reason) {
                    setError((reason as Error).message);
                  }
                }}
              >
                <span aria-hidden="true">{taskStateOptions[value].symbol}</span>
                {taskStateOptions[value].label}
              </button>
            ))}
            {error && <p role="alert">{error}</p>}
          </div>,
          document.body,
        )}
    </>
  );
}
