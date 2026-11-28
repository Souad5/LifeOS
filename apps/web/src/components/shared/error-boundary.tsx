import { Component, type ErrorInfo, type ReactNode } from "react";
import { ErrorPage } from "@/features/errors/error-pages";

interface Props {
  children: ReactNode;
  /** When this value changes (e.g. the URL), a shown error is cleared. */
  resetKey?: string;
}

export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Metadata only: no user content is logged.
    console.error("UI error:", error.name, info.componentStack?.split("\n")[1]?.trim());
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    return this.state.failed ? (
      <ErrorPage onRetry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    );
  }
}
