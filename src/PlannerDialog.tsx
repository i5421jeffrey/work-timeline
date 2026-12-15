import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Dialog } from "./Dialogs";

const compact = () => window.matchMedia("(max-width: 700px)");
function subscribe(listener: () => void) {
  const query = compact();
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
export function usePlannerMobile() {
  return useSyncExternalStore(subscribe, () => compact().matches);
}

export default function PlannerDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
}) {
  const mobile = usePlannerMobile();
  const [viewport, setViewport] = useState<CSSProperties>();
  useLayoutEffect(() => {
    const visual = window.visualViewport;
    if (!mobile || !visual) return;
    const update = () =>
      setViewport({
        "--planner-visual-height": `${visual.height}px`,
        "--planner-keyboard-inset": `${Math.max(0, window.innerHeight - visual.height - visual.offsetTop)}px`,
      } as CSSProperties);
    update();
    visual.addEventListener("resize", update);
    visual.addEventListener("scroll", update);
    return () => {
      visual.removeEventListener("resize", update);
      visual.removeEventListener("scroll", update);
    };
  }, [mobile]);
  return (
    <Dialog
      className="planner-sheet"
      restoreFocus
      style={mobile ? viewport : undefined}
      title={title}
      onClose={onClose}
    >
      {children}
    </Dialog>
  );
}
