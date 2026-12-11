"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { toast } from "sonner";

import { AsyncErrorState } from "@/components/platform/async-error-state";
import { isRecoverableServerActionFailure } from "@/lib/creators/discovery-search-error";
import { errorLog } from "@/lib/platform/logger";

type ClientErrorBoundaryProps = {
  children: ReactNode;
  surface: string;
  title: string;
  description: string;
  /**
   * After the panel has mounted, recover Next.js Server Action timeout/digest
   * errors instead of blanking the page. Initial render failures still show fallback.
   */
  recoverActionTimeouts?: boolean;
};

type State = {
  error: Error | null;
};

export class ClientErrorBoundary extends Component<
  ClientErrorBoundaryProps,
  State
> {
  state: State = { error: null };
  private hasMounted = false;
  private recoveries = 0;

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidMount() {
    this.hasMounted = true;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const { surface } = this.props;
    errorLog("platform-health", `boundary:${surface}`, {
      message: error.message,
      componentStack: info.componentStack,
    });

    if (
      this.props.recoverActionTimeouts &&
      this.hasMounted &&
      this.recoveries < 1 &&
      isRecoverableServerActionFailure(error)
    ) {
      this.recoveries += 1;
      toast.error("Metrics refresh timed out. The list is unchanged. Try again.");
      queueMicrotask(() => {
        this.setState({ error: null });
      });
    }
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {

      const isDev = process.env.NODE_ENV === "development";

      return (
        <AsyncErrorState
          title={this.props.title}
          message={this.props.description}
          scope={isDev ? this.state.error.message : undefined}
          onRetry={this.handleRetry}
        />
      );
    }

    return this.props.children;
  }
}
