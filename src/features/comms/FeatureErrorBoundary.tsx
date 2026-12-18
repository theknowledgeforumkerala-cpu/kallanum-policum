import { Component, type ErrorInfo, type ReactNode } from 'react';

interface FeatureErrorBoundaryProps {
  featureName: string;
  fallback?: ReactNode;
  children: ReactNode;
}

interface FeatureErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates optional Tier 2 features (Voice, Reactions, Notifications, Animations)
 * so a failure in any optional subsystem never interrupts Tier 1 core gameplay.
 */
export class FeatureErrorBoundary extends Component<
  FeatureErrorBoundaryProps,
  FeatureErrorBoundaryState
> {
  state: FeatureErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): FeatureErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.warn(`[FailureDomain:${this.props.featureName}] Isolated error:`, error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
