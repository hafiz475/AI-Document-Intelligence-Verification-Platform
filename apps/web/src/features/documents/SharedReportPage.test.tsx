import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { useSharedReport } from "../hooks";
import { SharedReportPage } from "./SharedReportPage";

vi.mock("../hooks", () => ({ useSharedReport: vi.fn() }));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/share/report/secret-token"]}>
      <Routes>
        <Route path="/share/report/:token" element={<SharedReportPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

it("renders only configured read-only shared content with trust labels", () => {
  vi.mocked(useSharedReport).mockReturnValue({
    data: {
      share_id: "share-1",
      expires_at: "2026-12-01T00:00:00Z",
      generated_at: "2026-11-27T00:00:00Z",
      document: null,
      extraction: {
        id: "run-1",
        status: "COMPLETED",
        provider: "development",
        model: "demo",
        prompt_version: 1,
        latency_ms: 5,
        total_tokens: 10,
        fields: [
          {
            id: "field-1",
            field_name: "asset_id",
            field_type: "string",
            ai_value: "AI-1",
            human_value: "HUMAN-1",
            review_status: "CORRECTED",
            support_status: "SUPPORTED",
            review_reason: null,
            reviewer: null,
            reviewed_at: null,
            evidence: [],
          },
        ],
      },
      rag_answers: null,
      evaluation_summary: null,
      read_only: true,
    },
    isLoading: false,
    isError: false,
  } as never);
  renderPage();
  expect(screen.getByText("HUMAN-1")).toBeInTheDocument();
  expect(screen.getByText(/Human-corrected value/)).toBeInTheDocument();
  expect(screen.getByText(/external view is read-only/i)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /verify|reject|revoke/i }),
  ).not.toBeInTheDocument();
});

it("shows a safe recovery message for unavailable shares", () => {
  vi.mocked(useSharedReport).mockReturnValue({
    isLoading: false,
    isError: true,
    error: new Error("Shared report is unavailable."),
  } as never);
  renderPage();
  expect(screen.getByText(/invalid, expired, or revoked/i)).toBeInTheDocument();
});
