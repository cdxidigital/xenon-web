import React from "react";
import { logger } from "@/lib/logger";

/**
 * Top-level error boundary so a single broken component (a bad decrypt,
 * a weird event payload, etc.) cannot black-screen the whole app.
 *
 * Must remain a class component — `componentDidCatch` has no hook equivalent.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    logger.error("ui", "component tree crashed", {
      message: error?.message,
      stack: error?.stack,
      componentStack: info?.componentStack,
    });
  }

  handleReload = () => {
    try {
      window.location.reload();
    } catch {
      /* last resort – nothing else we can do */
    }
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div
        role="alert"
        className="h-screen w-screen flex items-center justify-center bg-[#09090B] text-white p-6"
        data-testid="error-boundary"
      >
        <div className="max-w-sm text-center">
          <div className="text-xs uppercase tracking-widest text-[#F87171] mb-3">
            Something went wrong
          </div>
          <h1 className="text-xl font-semibold mb-2">We hit an unexpected error.</h1>
          <p className="text-sm text-zinc-400 mb-6 leading-relaxed">
            Your messages and keys are still safe on this device. Reloading usually fixes it.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="x-btn x-btn-primary !px-5 !py-2"
          >
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
