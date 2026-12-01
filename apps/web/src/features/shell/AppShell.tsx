import { Link, NavLink, Outlet, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { ErrorState, LoadingState } from "../../components/States";
import { apiRequest } from "../../api/client";
import { useProject } from "../hooks";

const navItems = [
  ["Overview", "overview"],
  ["Documents", "documents"],
  ["Compare", "compare"],
  ["Search", "search"],
  ["Ask AssureAI", "ask"],
  ["Evaluations", "evaluations"],
  ["Review Queue", "review"],
  ["Audit", "audit"],
  ["Settings", "settings"],
];

export function AppFrame() {
  const runtime = useQuery({
    queryKey: ["runtime-config"],
    queryFn: () =>
      apiRequest<{ demo_mode: boolean; data_notice: string }>(
        "/api/v1/runtime/config",
      ),
  });
  return (
    <div className="app-shell product-shell">
      <header className="topbar product-topbar">
        <nav aria-label="Application navigation">
          <Link className="brand" to="/app">
            <span aria-hidden="true">A</span>AssureAI
          </Link>
          {runtime.data?.demo_mode && (
            <span className="demo-badge" title={runtime.data.data_notice}>
              Demo · synthetic data · development providers
            </span>
          )}
          <div className="topbar-links">
            <Link to="/">Product</Link>
            <Link to="/app">Projects</Link>
          </div>
        </nav>
      </header>
      <Outlet />
      <footer>
        AssureAI · evidence-backed document intelligence · measured, reviewable,
        auditable
      </footer>
    </div>
  );
}

export function ProjectShell() {
  const { projectId = "" } = useParams();
  const project = useProject(projectId);
  if (project.isLoading)
    return (
      <main className="container">
        <LoadingState label="Opening workspace…" />
      </main>
    );
  if (project.isError)
    return (
      <main className="container">
        <ErrorState error={project.error} />
      </main>
    );
  return (
    <div className="workspace-layout">
      <aside className="workspace-sidebar">
        <Link
          className="workspace-project"
          to={`/app/projects/${projectId}/overview`}
        >
          <small>PROJECT</small>
          <strong>{project.data?.name}</strong>
          <span>{project.data?.current_role}</span>
        </Link>
        <nav aria-label="Project workspace">
          {navItems.map(([label, path]) => (
            <NavLink
              key={path}
              to={`/app/projects/${projectId}/${path}`}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <Link className="back-link" to="/app">
          ← All projects
        </Link>
      </aside>
      <main className="workspace-main">
        <Outlet />
      </main>
    </div>
  );
}
