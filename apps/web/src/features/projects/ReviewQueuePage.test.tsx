import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { useBulkVerifyFields, useReviewField, useReviewQueue } from "../hooks";
import { ReviewQueuePage } from "./ReviewQueuePage";

vi.mock("../hooks", () => ({
  useBulkVerifyFields: vi.fn(),
  useReviewField: vi.fn(),
  useReviewQueue: vi.fn(),
}));

const reviewMutate = vi.fn();
const bulkMutate = vi.fn();
let confirmCalls = 0;

beforeEach(() => {
  vi.clearAllMocks();
  confirmCalls = 0;
  vi.mocked(useReviewField).mockReturnValue({
    mutate: reviewMutate,
    isPending: false,
    isError: false,
  } as never);
  vi.mocked(useBulkVerifyFields).mockReturnValue({
    mutate: bulkMutate,
    isPending: false,
    isError: false,
  } as never);
  vi.mocked(useReviewQueue).mockReturnValue({
    data: {
      items: [
        {
          document_id: "doc-1",
          document_name: "report.txt",
          extraction_run_id: "run-1",
          provider: "development",
          model: "demo",
          field: {
            id: "field-1",
            field_name: "asset_id",
            normalized_value: "P-204",
            review_status: "UNREVIEWED",
            support_status: "SUPPORTED",
            evidence: [],
          },
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
      progress: {
        total: 3,
        reviewed: 2,
        verified: 1,
        corrected: 1,
        rejected: 0,
        remaining: 1,
      },
    },
    isLoading: false,
    isError: false,
  } as never);
  vi.spyOn(window, "confirm").mockImplementation(() => {
    confirmCalls += 1;
    return true;
  });
});

afterEach(() => vi.restoreAllMocks());

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/app/projects/p/review"]}>
      <Routes>
        <Route
          path="/app/projects/:projectId/review"
          element={<ReviewQueuePage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

it("shows project review progress and supports guarded keyboard verification", () => {
  const view = renderPage();
  expect(screen.getByText("Reviewed 2 / 3")).toBeInTheDocument();
  const card = view.container.querySelector<HTMLElement>(".review-queue-card")!;
  fireEvent.keyDown(card, { key: "v" });
  expect(reviewMutate).toHaveBeenCalledWith(
    expect.objectContaining({ review: { decision: "VERIFIED" } }),
  );
});

it("confirms and submits only selected fields for bulk verify", () => {
  renderPage();
  fireEvent.click(screen.getByLabelText(/Select asset_id/));
  fireEvent.click(screen.getByRole("button", { name: "Verify selected (1)" }));
  expect(confirmCalls).toBe(1);
  expect(bulkMutate).toHaveBeenCalledWith(["field-1"], expect.any(Object));
});

it("registers a navigation warning when correction text is unsaved", () => {
  const add = vi.spyOn(window, "addEventListener");
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: "Correct" }));
  fireEvent.change(screen.getByLabelText("Corrected value"), {
    target: { value: "P-205" },
  });
  expect(add).toHaveBeenCalledWith("beforeunload", expect.any(Function));
});
