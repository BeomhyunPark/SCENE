import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { Outlet, useLocation } from "react-router";
import { ScreenLoadError } from "./lazyScreen";

/**
 * Layout route for lazily fetched screens (#1170): `loading` is the same "불러오는 중이에요." screen the group
 * already shows while its data loads, and `failed` stands in when a screen's code cannot be fetched even
 * after the one reload `lazyScreen` allows. Other errors pass through untouched.
 */
export function ScreenOutlet({ loading, failed }: { loading: ReactNode; failed: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ScreenErrorBoundary failed={failed} pathname={pathname}>
      <Suspense fallback={loading}>
        <Outlet />
      </Suspense>
    </ScreenErrorBoundary>
  );
}

type BoundaryProps = { failed: ReactNode; pathname: string; children: ReactNode };
type BoundaryState = { error: unknown; pathname: string };

class ScreenErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null, pathname: this.props.pathname };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error };
  }

  /** Another address tries again; staying on the same one keeps the message. */
  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    return props.pathname === state.pathname ? null : { error: null, pathname: props.pathname };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    if (error instanceof ScreenLoadError) console.error("screen failed to load", error.cause, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    // Only a failed fetch is handled here; any other error goes up as it did before #1170.
    if (error instanceof ScreenLoadError) return this.props.failed;
    throw error;
  }
}
