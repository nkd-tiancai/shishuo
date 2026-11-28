"use client";

import { Component, ReactNode } from "react";

interface Props { children: ReactNode; }
interface State { hasError: boolean; message?: string; }

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: "100vh", display: "flex", flexDirection: "column",
          alignItems: "center", justifyContent: "center",
          background: "var(--bg-primary)", padding: "2rem",
        }}>
          <div style={{ fontSize: "2.5rem", marginBottom: "1rem" }}>⚠️</div>
          <h1 style={{ fontFamily: "var(--font-display)", fontStyle: "italic", marginBottom: "0.5rem" }}>
            出错了
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", maxWidth: 400, textAlign: "center", marginBottom: "1.5rem" }}>
            {this.state.message || "发生了未知错误。请刷新页面重试。"}
          </p>
          <button
            className="btn-ghost"
            onClick={() => window.location.reload()}
            style={{ fontSize: "0.85rem" }}
          >
            刷新页面
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}