/**
 * What is on screen when the screen itself fails.
 *
 * A drawing error in React unmounts the whole tree. Skrin's window is
 * transparent so mpv can render behind it, which means an empty tree is not a
 * blank window but the desktop showing through, with nothing to say what
 * happened or how to leave. This catches the error, writes it to `app.log`, and
 * puts an opaque screen up in its place with three ways out.
 *
 * The buttons here are deliberately plain `<button>`s, the one place in the app
 * where that is right. The spatial navigation that `FocusButton` depends on
 * lives inside the tree that has just failed; a control that needed it could be
 * dead for exactly the reason this screen exists. Native focus, Enter, and the
 * arrow keys handled below work whatever went wrong above.
 */
import {
  Component,
  Fragment,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { openLogFolder } from '../metadata/api';
import { powerAction } from './api';
import { capabilitiesNow } from '../capabilities';
import { makeReport, openReportForm, reportSaved, showReport, type Report } from './report';
import { rawError } from './errors';
import { t } from '../i18n';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  /** Bumped by Try again, so the children are built from scratch. */
  attempt: number;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // console.error is forwarded to app.log by devlog.ts.
    console.error('the screen failed to draw:', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) {
      return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
    }
    return (
      <CrashScreen
        onRetry={() => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))}
      />
    );
  }
}

function CrashScreen({ onRetry }: { onRetry: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  /** Send a report's outcome, said on this screen: it used to fail without a word. */
  const [report, setReport] = useState<{ made?: Report; text: string } | null>(null);
  const pack = () => {
    makeReport().then(
      (made) => setReport({ made, text: reportSaved(made) }),
      (e: unknown) => {
        console.error('Send a report from the crash screen failed:', e);
        setReport({
          text: t('common.crash.reportFailed', { error: rawError(e) }),
        });
      }
    );
  };

  // Arrow keys step between the buttons, so a remote can use them.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const buttons = Array.from(row.current?.querySelectorAll('button') ?? []);
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? 1
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? -1
            : 0;
      if (step === 0 || buttons.length === 0) return;
      e.preventDefault();
      buttons[(at + step + buttons.length) % buttons.length].focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="crash-screen" role="alert">
      <h1>{t('common.crash.title')}</h1>
      <p>{t('common.crash.text')}</p>
      <div className="crash-actions" ref={row}>
        <button type="button" className="btn-primary" autoFocus onClick={onRetry}>
          {t('common.tryAgain')}
        </button>
        {/* Desktop only: Android has no folder to save into (Share the log, in Settings). */}
        {capabilitiesNow()?.opens_folders && (
          <button type="button" className="btn-secondary" onClick={pack}>
            {t('common.crash.report')}
          </button>
        )}
        {report && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void openReportForm().catch(() => undefined)}
          >
            {t('common.crash.form')}
          </button>
        )}
        {report?.made && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void showReport(report.made!.path).catch(() => undefined)}
          >
            {t('common.crash.showFile')}
          </button>
        )}
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void openLogFolder().catch(() => undefined)}
        >
          {t('common.crash.logs')}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void powerAction('close').catch(() => undefined)}
        >
          {t('common.closeApp')}
        </button>
      </div>
      {report && <p className="crash-report">{report.text}</p>}
    </div>
  );
}
