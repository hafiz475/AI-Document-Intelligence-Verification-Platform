import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";

import type { ExtractedField } from "../../api/types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "../../components/States";
import { useDocumentIndex, useDocumentReport } from "../hooks";

type ComparisonStatus = "SAME" | "CHANGED" | "MISSING_A" | "MISSING_B";

const effectiveValue = (field: ExtractedField) =>
  field.review_status === "CORRECTED"
    ? field.corrected_value
    : field.normalized_value;
const serialized = (value: unknown) => JSON.stringify(value ?? null);
const shown = (value: unknown) =>
  value === null || value === undefined
    ? "Not found"
    : typeof value === "string"
      ? value
      : JSON.stringify(value);

export function DocumentComparisonPage() {
  const { projectId = "" } = useParams();
  const documents = useDocumentIndex(projectId, { limit: 100, offset: 0 });
  const [documentA, setDocumentA] = useState("");
  const [documentB, setDocumentB] = useState("");
  const reportA = useDocumentReport(projectId, documentA, Boolean(documentA));
  const reportB = useDocumentReport(projectId, documentB, Boolean(documentB));
  const rows = useMemo(() => {
    const fieldsA = new Map(
      reportA.data?.latest_extraction?.fields.map((field) => [
        field.field_name,
        field,
      ]) ?? [],
    );
    const fieldsB = new Map(
      reportB.data?.latest_extraction?.fields.map((field) => [
        field.field_name,
        field,
      ]) ?? [],
    );
    return [...new Set([...fieldsA.keys(), ...fieldsB.keys()])]
      .sort()
      .map((name) => {
        const a = fieldsA.get(name);
        const b = fieldsB.get(name);
        const status: ComparisonStatus = !a
          ? "MISSING_A"
          : !b
            ? "MISSING_B"
            : serialized(effectiveValue(a)) === serialized(effectiveValue(b))
              ? "SAME"
              : "CHANGED";
        return { name, a, b, status };
      });
  }, [reportA.data, reportB.data]);

  return (
    <section>
      <div className="page-heading product-heading">
        <div>
          <p className="eyebrow">Deterministic extraction comparison</p>
          <h1>Compare documents</h1>
          <p>
            Compare exact normalized or human-corrected field values. No
            semantic difference is inferred.
          </p>
        </div>
      </div>
      {documents.isLoading && (
        <LoadingState label="Loading document choices…" />
      )}
      {documents.isError && <ErrorState error={documents.error} />}
      <div className="comparison-selectors">
        <label>
          Document A
          <select
            value={documentA}
            onChange={(event) => setDocumentA(event.target.value)}
          >
            <option value="">Choose a document</option>
            {documents.data?.items.map((document) => (
              <option key={document.id} value={document.id}>
                {document.filename}
              </option>
            ))}
          </select>
        </label>
        <label>
          Document B
          <select
            value={documentB}
            onChange={(event) => setDocumentB(event.target.value)}
          >
            <option value="">Choose a document</option>
            {documents.data?.items.map((document) => (
              <option key={document.id} value={document.id}>
                {document.filename}
              </option>
            ))}
          </select>
        </label>
      </div>
      {(reportA.isLoading || reportB.isLoading) && (
        <LoadingState label="Comparing latest extraction results…" />
      )}
      {reportA.isError && <ErrorState error={reportA.error} />}
      {reportB.isError && <ErrorState error={reportB.error} />}
      {documentA &&
        documentB &&
        !rows.length &&
        !reportA.isLoading &&
        !reportB.isLoading && (
          <EmptyState
            title="No comparable fields"
            detail="Run extraction on both documents before comparing them."
          />
        )}
      {rows.length > 0 && (
        <div className="comparison-table-wrap">
          <table className="comparison-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>Document A</th>
                <th>Document B</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ name, a, b, status }) => (
                <tr key={name}>
                  <th scope="row">{name.replaceAll("_", " ")}</th>
                  <td>
                    <span>{a ? shown(effectiveValue(a)) : "—"}</span>
                    {a?.evidence[0] && (
                      <Link
                        to={`/app/projects/${projectId}/documents/${documentA}?tab=evidence&field=${a.id}&evidence=${a.evidence[0].id}&chunk=${a.evidence[0].document_chunk_id}`}
                      >
                        Inspect A evidence
                      </Link>
                    )}
                  </td>
                  <td>
                    <span>{b ? shown(effectiveValue(b)) : "—"}</span>
                    {b?.evidence[0] && (
                      <Link
                        to={`/app/projects/${projectId}/documents/${documentB}?tab=evidence&field=${b.id}&evidence=${b.evidence[0].id}&chunk=${b.evidence[0].document_chunk_id}`}
                      >
                        Inspect B evidence
                      </Link>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
