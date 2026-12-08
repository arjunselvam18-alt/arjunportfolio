import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF8F3] text-[#2C1E16] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#E3DACD] bg-[#FFFDF9] rounded-2xl p-8 space-y-4 shadow-[0_8px_30px_rgba(44,30,22,0.05)]">
            <h1 className="text-xl font-semibold text-[#2C1E16]">Application Error</h1>
            <p className="text-sm text-[#726155] leading-relaxed">
              Something went wrong while loading or updating portfolio data.
            </p>
            <pre className="text-xs font-mono text-rose-900 bg-[#F3EDE2] border border-[#E3DACD] rounded-lg p-3 overflow-auto max-h-40">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
