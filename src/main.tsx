import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import AppearancePlayground from "./AppearancePlayground";
import { installAppearanceDefaults } from "./appearanceDefaults";
import { installWorkspaceTheme } from "./themes";
import "./styles.css";
import "@xyflow/react/dist/style.css";

if (import.meta.env.DEV && import.meta.env.VITE_TEST_HOOKS === "1") {
  void import("./audio/testHooks").then(({ installAudioTestHooks }) => installAudioTestHooks());
}

installAppearanceDefaults(document.documentElement);
installWorkspaceTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {new URLSearchParams(window.location.search).get("playground") === "1" ? <AppearancePlayground /> : <App />}
  </React.StrictMode>,
);
