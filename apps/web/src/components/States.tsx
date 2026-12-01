import { ApiError } from "../api/client";

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="state-card loading-state" role="status">
      <span className="skeleton-line" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ error }: { error: unknown }) {
  const message =
    error instanceof Error ? error.message : "Something went wrong.";
  if (error instanceof ApiError) {
    return (
      <div className="state-card error" role="alert">
        <h2>{error.category.replaceAll("_", " ")}</h2>
        <p>{message}</p>
        <small>
          Request ID: {error.requestId ?? "Not available"} ·{" "}
          {new Date(error.timestamp).toLocaleString()}
        </small>
        <p>
          Recommended next step: verify access and input, then retry. Contact an
          operator with the request ID if the failure persists.
        </p>
        <div className="error-actions">
          <button
            className="button secondary"
            onClick={() =>
              void navigator.clipboard.writeText(
                `AssureAI ${error.category}; request=${error.requestId ?? "unavailable"}; time=${error.timestamp}; status=${error.status}`,
              )
            }
          >
            Copy diagnostics
          </button>
          {error.status === 401 && (
            <a className="button" href="/app">
              Re-login
            </a>
          )}
        </div>
      </div>
    );
  }
  return (
    <p className="state-card error" role="alert">
      {message}
    </p>
  );
}

export function EmptyState({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <div className="state-card">
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status status-${status.toLowerCase()}`}>{status}</span>
  );
}
