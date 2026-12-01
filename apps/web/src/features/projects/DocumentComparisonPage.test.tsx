import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import { useDocumentIndex, useDocumentReport } from "../hooks";
import { DocumentComparisonPage } from "./DocumentComparisonPage";

vi.mock("../hooks", () => ({
  useDocumentIndex: vi.fn(),
  useDocumentReport: vi.fn(),
}));

const field = (id: string, value: string) => ({
  id,
  field_name: "asset_id",
  normalized_value: value,
  corrected_value: null,
  review_status: "VERIFIED",
  evidence: [{ id: `e-${id}`, document_chunk_id: `c-${id}` }],
});

it("compares exact effective values and links both evidence sides", () => {
  vi.mocked(useDocumentIndex).mockReturnValue({
    data: {
      items: [
        { id: "a", filename: "A.txt" },
        { id: "b", filename: "B.txt" },
      ],
      total: 2,
    },
    isLoading: false,
    isError: false,
  } as never);
  vi.mocked(useDocumentReport).mockImplementation(
    (_project, document) =>
      ({
        data: document
          ? {
              latest_extraction: {
                fields: [
                  field(`field-${document}`, document === "a" ? "A-1" : "B-2"),
                ],
              },
            }
          : undefined,
        isLoading: false,
        isError: false,
      }) as never,
  );
  render(
    <MemoryRouter initialEntries={["/app/projects/p/compare"]}>
      <Routes>
        <Route
          path="/app/projects/:projectId/compare"
          element={<DocumentComparisonPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("Document A"), {
    target: { value: "a" },
  });
  fireEvent.change(screen.getByLabelText("Document B"), {
    target: { value: "b" },
  });
  expect(screen.getByText("CHANGED")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Inspect A evidence" }),
  ).toHaveAttribute("href", expect.stringContaining("field-a"));
  expect(
    screen.getByRole("link", { name: "Inspect B evidence" }),
  ).toHaveAttribute("href", expect.stringContaining("field-b"));
});
