import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  Cat,
  Dog,
  Bird,
  Rabbit,
  Fish,
  UserRound,
  Check,
} from "lucide-react";
import type { Assignee } from "./types";

export const avatarIcons = {
  person: UserRound,
  bot: Bot,
  cat: Cat,
  dog: Dog,
  bird: Bird,
  rabbit: Rabbit,
  fish: Fish,
};
export const avatarColors = [
  "#525252",
  "#285f99",
  "#24675b",
  "#815a24",
  "#754d86",
  "#843e4e",
];
export function Avatar({ owner }: { owner?: Assignee }) {
  const Icon =
    avatarIcons[(owner?.avatar || "person") as keyof typeof avatarIcons] ||
    UserRound;
  return (
    <span
      className={`owner-avatar ${!owner ? "unassigned" : ""}`}
      style={{ background: owner?.avatar_color || "#242424" }}
      aria-hidden="true"
    >
      <Icon size={15} />
    </span>
  );
}
export function OwnerPicker({
  owners,
  value,
  onChange,
  disabled = false,
  showName = false,
  labelPrefix = "OWNER",
}: {
  owners: Assignee[];
  value: string | null;
  onChange(id: string | null): void | Promise<void>;
  disabled?: boolean;
  showName?: boolean;
  labelPrefix?: string;
}) {
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const owner = owners.find((o) => o.id === value);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (
        !menu.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  async function choose(id: string | null) {
    try {
      await onChange(id);
      setOpen(false);
      setError("");
      trigger.current?.focus({ preventScroll: true });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`owner-trigger ${showName ? "with-name" : ""}`}
        aria-label={`${labelPrefix} ${owner?.name || "未指派"}`}
        title={owner?.name || "未指派"}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect();
          setPosition({
            left: Math.max(8, Math.min(rect.left, innerWidth - 240)),
            top: Math.max(8, Math.min(rect.bottom + 5, innerHeight - 280)),
          });
          setOpen(!open);
        }}
      >
        <Avatar owner={owner} />
        {showName && <span>{owner?.name || "未指派"}</span>}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="listbox"
            aria-label="選擇 OWNER"
            className="owner-menu"
            style={position}
          >
            {[
              undefined,
              ...owners.filter((o) => !o.archived || o.id === value),
            ].map((o) => (
              <button
                key={o?.id || "none"}
                role="option"
                aria-selected={(o?.id || null) === value}
                aria-label={`指派 OWNER ${o?.name || "未指派"}`}
                disabled={disabled}
                onClick={() => void choose(o?.id || null)}
              >
                <Avatar owner={o} />
                <span>{o?.name || "未指派"}</span>
                {(o?.id || null) === value && <Check size={12} />}
              </button>
            ))}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </div>,
          trigger.current?.closest("dialog") || document.body,
        )}
    </>
  );
}
export function AvatarSettings({
  owner,
  onChange,
}: {
  owner: Assignee;
  onChange(owner: Assignee): void;
}) {
  return (
    <div className="avatar-settings">
      <div className="avatar-options" role="group" aria-label="頭像圖示">
        {Object.entries(avatarIcons).map(([key, Icon]) => (
          <button
            key={key}
            type="button"
            aria-label={`頭像 ${key}`}
            aria-pressed={owner.avatar === key}
            onClick={() => onChange({ ...owner, avatar: key })}
          >
            <Icon size={18} />
          </button>
        ))}
      </div>
      <div className="avatar-options" role="group" aria-label="頭像底色">
        {avatarColors.map((color, i) => (
          <button
            key={color}
            type="button"
            style={{ background: color }}
            aria-label={`頭像底色 ${i + 1}`}
            aria-pressed={owner.avatar_color === color}
            onClick={() => onChange({ ...owner, avatar_color: color })}
          />
        ))}
      </div>
    </div>
  );
}
