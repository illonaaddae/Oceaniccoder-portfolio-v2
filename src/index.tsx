// First: takes a document link's one-time code out of the URL before anything
// else runs (see the module).
import "./utils/linkCode";
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import "./styles/index.css";
import App from "./App";
import { queryClient } from "./lib/queryClient";
import { dropStaticHead } from "./utils/staticHead";

// index.html's home tags are for crawlers that don't run scripts; each page
// sets its own from here on. Before the first render, so React never adopts one.
dropStaticHead();

// Clean up stale service workers (one-time, non-blocking)
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => r.unregister());
  });
}

const root = ReactDOM.createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
