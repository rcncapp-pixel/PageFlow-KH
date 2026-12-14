import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'មានបញ្ហាបច្ចេកទេសបានកើតឡើង។',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Uncaught application error:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      let friendlyText =
        'ប្រព័ន្ធជួបប្រទះបញ្ហាក្នុងការទាញទិន្នន័យ ឬសិទ្ធិប្រើប្រាស់។ សូមព្យាយាមម្តងទៀត។';
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed.error?.includes('Missing or insufficient permissions')) {
          friendlyText =
            'គណនីរបស់អ្នកមិនមានសិទ្ធិគ្រប់គ្រាន់សម្រាប់ប្រតិបត្តិការនេះទេ។ សូមទាក់ទង Admin ដើម្បីកំណត់តួនាទី។';
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
          <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              មានបញ្ហាក្នុងការដំណើរការ
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {friendlyText}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              ផ្ទុកទំព័រឡើងវិញ
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
