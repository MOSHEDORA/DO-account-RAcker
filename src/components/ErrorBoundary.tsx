import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
    isPermissionError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    let parsedMessage = error.message;
    let isPermissionError = false;
    try {
      const json = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (json.error) {
        parsedMessage = `${json.error}${json.path ? ` (${json.operationType ?? 'op'} on ${json.path})` : ''}`;
        isPermissionError = json.error.toLowerCase().includes('permission');
      }
    } catch {
      // Plain error message
    }
    return {
      hasError: true,
      errorMessage: parsedMessage,
      isPermissionError,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('DO-account-RAcker Boundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-3 text-red-700 mb-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-lg font-semibold font-display">
                {this.state.isPermissionError ? 'Access Restricted' : 'Unexpected Application Error'}
              </h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              {this.state.errorMessage || 'An unexpected state occurred while syncing data.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
