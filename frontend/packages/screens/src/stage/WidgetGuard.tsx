import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { id: string; label: string; children: ReactNode };
type State = { failed: boolean };

/** One broken widget shows a placeholder; the rest of the screen keeps running. */
export class WidgetGuard extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Widget ${this.props.id} failed`, error, info.componentStack);
  }

  componentDidUpdate(previous: Props) {
    if (previous.id !== this.props.id && this.state.failed) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="sb-face danger" role="alert">
        {this.props.label || "Widget"} failed · the rest of the screen is still live
      </div>
    );
  }
}
