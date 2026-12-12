import { Component, type ErrorInfo, type ReactNode } from "react";
import { logger } from "@/utils/logger";
// The panel must look right even when the page's own chunk (and its CSS)
// failed to load, so the tokens come with this file.
import "./redesign.css";
import "./crash.css";

/** The visitor's saved site theme; light unless they picked dark (as useRdTheme). */
export function savedMode(): "light" | "dark" {
  try {
    return localStorage.getItem("oc-rd-theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

interface Props {
  /** The address: a new one tries the page again. */
  resetKey: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
  resetKey: string;
}

/**
 * Catches a page of the site that fails to render or to load, and offers a
 * reload in the site's own look. A reload fetches the current build, which is
 * what fixes the usual cause: a chunk deleted by a deploy while the tab was
 * open (lazyWithReload already tried once).
 */
export default class SiteErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey === state.resetKey) return null;
    return { failed: false, resetKey: props.resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error("SiteErrorBoundary caught an error", {
      error: error.message,
      stack: error.stack,
      componentStack: info.componentStack,
    });
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="rd code rd-crash" data-niche="code" data-mode={savedMode()}>
        <main id="rd-main" tabIndex={-1} className="wrap">
          <div className="rd-crash-panel">
            <h1>Something went wrong</h1>
            <p>This page didn&rsquo;t load. Reloading usually fixes it.</p>
            <button
              type="button"
              className="rd-btn rd-btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </div>
        </main>
      </div>
    );
  }
}
