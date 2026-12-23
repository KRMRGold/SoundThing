import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { installAppearanceDefaults } from "./appearanceDefaults";
import { installWorkspaceTheme } from "./themes";
import "./styles.css";
import "@xyflow/react/dist/style.css";

if (import.meta.env.DEV && import.meta.env.VITE_TEST_HOOKS === "1") {
  void import("./audio/testHooks").then(({ installAudioTestHooks }) => installAudioTestHooks());
}

// The appearance playground is a separate lazy chunk: normal app
// loads never download it.
const AppearancePlayground = lazy(() => import("./AppearancePlayground"));
installAppearanceDefaults(document.documentElement);
installWorkspaceTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {(()=>{const q=new URLSearchParams(window.location.search);return q.get("playground")==="1"||q.get("preview")==="true"||q.get("preview")==="1";})()
      ? <Suspense fallback={null}><AppearancePlayground /></Suspense> : <App />}
  </React.StrictMode>,
);
