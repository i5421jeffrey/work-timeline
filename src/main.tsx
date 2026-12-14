import React from "react";
import ReactDOM from "react-dom/client";
import { lazy, Suspense } from "react";
import VisualPreview from "./VisualPreview";

// Keep the existing workspace intact while the public landing view iterates on UI.
const Workspace = lazy(() => import("./App"));
const workspace = new URLSearchParams(location.search).get("workspace") === "1";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {workspace ? (
      <Suspense fallback={null}>
        <Workspace />
      </Suspense>
    ) : (
      <VisualPreview />
    )}
  </React.StrictMode>,
);
