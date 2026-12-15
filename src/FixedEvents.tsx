import { useEffect, useMemo, useState } from "react";
import { addDays, format } from "date-fns";
import { CalendarClock, Plus } from "lucide-react";
import PlannerDialog, { usePlannerMobile } from "./PlannerDialog";
import {
  clockText,
  dateKey,
  localDay,
  occurrencesOn,
  validateFixedEvent,
} from "./planner";
import type { Occurrence } from "./planner";
import type { FixedEvent } from "./types";

const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
const period = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
const fresh = (date: string): FixedEvent => ({
  id: crypto.randomUUID(),
  title: "",
  date,
  start_minute: 900,
  end_minute: 960,
  note: "",
  weekdays: [],
  repeat_until: null,
  exceptions: {},
});
type Selection = { event: FixedEvent; occurrence?: Occurrence };
type Save = (event: FixedEvent, previous?: FixedEvent) => Promise<void>;

export default function FixedEvents({
  events,
  now,
  busy,
  focusToken,
  onFocusHandled,
  onSave,
  onDelete,
}: {
  events: FixedEvent[];
  now: Date;
  busy: boolean;
  focusToken: number;
  onFocusHandled(): void;
  onSave: Save;
  onDelete(id: string): Promise<void>;
}) {
  const [from, setFrom] = useState(dateKey(now));
  const [selection, setSelection] = useState<Selection | null>(null);
  useEffect(() => {
    if (focusToken) {
      setSelection({ event: fresh(dateKey(now)) });
      onFocusHandled();
    }
  }, [focusToken, now, onFocusHandled]);
  const days = useMemo(
    () =>
      Array.from({ length: 31 }, (_, index) => addDays(localDay(from), index))
        .map((day) => ({ day, items: occurrencesOn(events, day) }))
        .filter((day) => day.items.length),
    [events, from],
  );
  return (
    <section className="planner-page" aria-label="固定行程清單">
      <div className="planner-heading">
        <div>
          <h2>
            <CalendarClock size={18} /> 固定行程
          </h2>
          <small>會議、外出等固定占用會自動從每日排程扣除。</small>
        </div>
        <button
          className="primary"
          onClick={() => setSelection({ event: fresh(from) })}
          disabled={busy}
        >
          <Plus size={14} />
          新增行程
        </button>
      </div>
      <div className="fixed-toolbar">
        <label>
          顯示日期起
          <input
            type="date"
            value={from}
            onChange={(e) => {
              if (e.target.value) setFrom(e.target.value);
            }}
          />
        </label>
        <button onClick={() => setFrom(dateKey(now))}>回今天</button>
      </div>
      <div className="planner-scroll">
        {!days.length && (
          <p className="planner-empty">接下來 31 天沒有固定行程。</p>
        )}
        {days.map(({ day, items }) => (
          <details className="planner-group" open key={dateKey(day)}>
            <summary>
              {format(day, "MM/dd")}（週{weekdays[day.getDay()]}）
              <small>{items.length} 項</small>
            </summary>
            {items.map((item) => {
              const conflict = items.some(
                (other) =>
                  other !== item &&
                  other.start_minute < item.end_minute &&
                  other.end_minute > item.start_minute,
              );
              return (
                <div className="fixed-row" key={`${item.id}-${item.original}`}>
                  <time>
                    {clockText(item.start_minute)}–{clockText(item.end_minute)}
                  </time>
                  <button
                    className="daily-title"
                    onClick={() => {
                      const event = events.find(
                        (candidate) => candidate.id === item.id,
                      );
                      if (event) setSelection({ event, occurrence: item });
                    }}
                  >
                    {item.title}
                  </button>
                  {item.recurring && <small>每週</small>}
                  {conflict && <small className="late">時間重疊</small>}
                </div>
              );
            })}
          </details>
        ))}
      </div>
      {selection && (
        <FixedEditor
          selection={selection}
          busy={busy}
          onClose={() => setSelection(null)}
          onSave={onSave}
          onDelete={onDelete}
        />
      )}
    </section>
  );
}

function FixedEditor({
  selection: { event, occurrence },
  busy,
  onSave,
  onDelete,
  onClose,
}: {
  selection: Selection;
  busy: boolean;
  onSave: Save;
  onDelete(id: string): Promise<void>;
  onClose(): void;
}) {
  const mobile = usePlannerMobile();
  const recurring = Boolean(occurrence?.recurring);
  const original = occurrence?.original ?? event.date;
  const [scope, setScope] = useState<"one" | "future">("one");
  const [draft, setDraft] = useState({ ...event, ...occurrence });
  const [end, setEnd] = useState(clockText(draft.end_minute));
  const [start, setStart] = useState(clockText(draft.start_minute));
  const [repeat, setRepeat] = useState(event.weekdays.length > 0);
  const [deleting, setDeleting] = useState(false),
    [error, setError] = useState("");
  const patch = (fields: Partial<FixedEvent>) =>
    setDraft((prev) => ({ ...prev, ...fields }));
  const split = () => {
    const exceptions = Object.fromEntries(
      Object.entries(event.exceptions).filter(([key]) => key < original),
    );
    return {
      ...event,
      exceptions,
      // If this is the first instance the caller updates/deletes the existing series instead.
      repeat_until: dateKey(addDays(localDay(original), -1)),
    };
  };
  async function submit(remove = false) {
    setError("");
    try {
      const first = original <= event.date;
      const applyToSeries = !mobile && scope === "future";
      const repeats = !mobile && repeat;
      if (remove) {
        if (!recurring || (applyToSeries && first)) await onDelete(event.id);
        else
          await onSave(
            applyToSeries
              ? split()
              : {
                  ...event,
                  exceptions: { ...event.exceptions, [original]: null },
                },
          );
      } else {
        const item = {
          title: draft.title.trim(),
          date: draft.date,
          start_minute: period(start),
          end_minute: period(end),
          note: draft.note,
        };
        const days = repeats ? draft.weekdays : [];
        if (repeats && !days.length) throw new Error("請選擇至少一個重複星期");
        const row: FixedEvent = {
          ...item,
          id: event.id,
          weekdays: days,
          repeat_until: repeats ? draft.repeat_until : null,
          exceptions: {},
        };
        if (recurring && !applyToSeries) {
          validateFixedEvent({ ...row, repeat_until: null });
          await onSave({
            ...event,
            exceptions: { ...event.exceptions, [original]: item },
          });
        } else if (recurring && !first) {
          await onSave({ ...row, id: crypto.randomUUID() }, split());
        } else {
          await onSave(row);
        }
      }
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <PlannerDialog
      title={occurrence ? "編輯固定行程" : "新增固定行程"}
      onClose={onClose}
    >
      <form
        className="planner-editor"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy}>
          {recurring && mobile && (
            <p className="fixed-mobile-scope">
              只修改本次行程，不影響後續場次。
            </p>
          )}
          {recurring && !mobile && (
            <label>
              套用範圍
              <select
                aria-label="套用範圍"
                value={scope}
                onChange={(e) => {
                  setDeleting(false);
                  setScope(e.target.value as typeof scope);
                }}
              >
                <option value="one">僅此一次</option>
                <option value="future">這次及之後</option>
              </select>
            </label>
          )}
          {recurring && !mobile && scope === "future" && (
            <small>
              重新設定此系列後續行程；後續個別改期或取消將以新設定為準。
            </small>
          )}
          <label>
            行程名稱
            <input
              autoFocus={!mobile}
              required
              maxLength={200}
              value={draft.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          <div className="planner-editor-fields">
            <label>
              行程日期
              <input
                required
                type="date"
                value={draft.date}
                onChange={(e) => patch({ date: e.target.value })}
              />
            </label>
            <label>
              開始時間
              <input
                required
                type="time"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              結束時間
              <input
                required
                type="time"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            {!mobile && (!recurring || scope === "future") && (
              <>
                <label>
                  重複
                  <select
                    aria-label="重複"
                    value={repeat ? "weekly" : "none"}
                    onChange={(e) => {
                      setRepeat(e.target.value === "weekly");
                      if (!draft.weekdays.length)
                        patch({ weekdays: [localDay(draft.date).getDay()] });
                    }}
                  >
                    <option value="none">不重複</option>
                    <option value="weekly">每週</option>
                  </select>
                </label>
                {repeat && (
                  <>
                    <div
                      className="fixed-weekdays"
                      role="group"
                      aria-label="每週星期"
                    >
                      {weekdays.map((label, index) => (
                        <button
                          type="button"
                          key={label}
                          aria-pressed={draft.weekdays.includes(index)}
                          onClick={() =>
                            patch({
                              weekdays: draft.weekdays.includes(index)
                                ? draft.weekdays.filter((day) => day !== index)
                                : [...draft.weekdays, index],
                            })
                          }
                        >
                          週{label}
                        </button>
                      ))}
                    </div>
                    <label>
                      重複至（不填則不結束）
                      <input
                        type="date"
                        min={draft.date}
                        value={draft.repeat_until ?? ""}
                        onChange={(e) =>
                          patch({ repeat_until: e.target.value || null })
                        }
                      />
                    </label>
                  </>
                )}
              </>
            )}
          </div>
          <label>
            行程備註
            <textarea
              aria-label="行程備註"
              rows={3}
              maxLength={10000}
              value={draft.note}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </label>
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="planner-editor-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button className="primary" disabled={busy}>
            儲存行程
          </button>
          {occurrence && (
            <button
              type="button"
              disabled={busy}
              onClick={() => (deleting ? void submit(true) : setDeleting(true))}
            >
              {deleting ? "確認取消行程" : "取消此行程"}
            </button>
          )}
        </div>
      </form>
    </PlannerDialog>
  );
}
