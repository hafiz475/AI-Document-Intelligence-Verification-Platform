import { useParams } from "react-router-dom";

import { sharedReportExportUrl } from "../../api/shares";
import type { SharedField } from "../../api/types";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "../../components/States";
import { useSharedReport } from "../hooks";

const show = (value: unknown) => {
  if (value === null || value === undefined) return "Not found";
  return typeof value === "string" ? value : JSON.stringify(value);
};

function SharedFieldCard({ field }: { field: SharedField }) {
  const displayed =
    field.review_status === "CORRECTED" ? field.human_value : field.ai_value;
  return (
    <article className="report-field">
      <header>
        <div>
          <small>{field.field_name.replaceAll("_", " ")}</small>
          <strong>{show(displayed)}</strong>
        </div>
        <div className="badge-group">
          <StatusBadge status={field.review_status} />
          <StatusBadge status={field.support_status} />
        </div>
      </header>
      <p className="trust-label">
        {field.review_status === "CORRECTED"
          ? "Human-corrected value (original AI value retained below)."
          : field.review_status === "VERIFIED"
            ? "AI-generated value, human-verified."
            : "AI-generated value, human-rejected."}
      </p>
      {field.review_status === "CORRECTED" && (
        <p>
          <b>Original AI value:</b> {show(field.ai_value)}
        </p>
      )}
      {field.review_reason && (
        <p>
          <b>Review reason:</b> {field.review_reason}
        </p>
      )}
      {field.evidence.map((evidence) => (
        <blockquote key={evidence.id}>
          {evidence.page_number ? `Page ${evidence.page_number}: ` : ""}
          {evidence.quote}
        </blockquote>
      ))}
    </article>
  );
}

export function SharedReportPage() {
  const { token = "" } = useParams();
  const report = useSharedReport(token);
  if (report.isLoading)
    return (
      <main className="public-report">
        <LoadingState label="Opening secure report…" />
      </main>
    );
  if (report.isError)
    return (
      <main className="public-report">
        <div className="shared-report-brand">AssureAI</div>
        <ErrorState error={report.error} />
        <p>
          This link may be invalid, expired, or revoked. Ask the sender for a
          new link.
        </p>
      </main>
    );
  if (!report.data) return null;
  return (
    <main className="public-report report-page">
      <header className="report-header">
        <div>
          <p className="eyebrow">AssureAI · read-only shared report</p>
          <h1>{report.data.document?.filename ?? "Document review report"}</h1>
          <p>
            Generated {new Date(report.data.generated_at).toLocaleString()} ·
            Expires {new Date(report.data.expires_at).toLocaleString()}
          </p>
        </div>
        <div className="report-actions">
          <a className="button secondary" href={sharedReportExportUrl(token)}>
            Download JSON
          </a>
          <button onClick={() => window.print()}>Print / Save as PDF</button>
        </div>
      </header>
      <p className="notice">
        This external view is read-only. It cannot modify reviews, documents,
        questions, evaluations, or project settings.
      </p>
      {report.data.document && (
        <dl className="metadata-grid">
          <div>
            <dt>Type</dt>
            <dd>{report.data.document.mime_type}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={report.data.document.status} />
            </dd>
          </div>
          <div>
            <dt>Pages</dt>
            <dd>{report.data.document.page_count ?? "Not available"}</dd>
          </div>
          <div>
            <dt>Uploaded</dt>
            <dd>
              {new Date(report.data.document.created_at).toLocaleString()}
            </dd>
          </div>
        </dl>
      )}
      <section className="report-section">
        <h2>Reviewed fields and evidence</h2>
        {report.data.extraction?.fields.length ? (
          report.data.extraction.fields.map((field) => (
            <SharedFieldCard field={field} key={field.id} />
          ))
        ) : (
          <EmptyState
            title="No fields included"
            detail="The sender did not include reviewed fields in this share."
          />
        )}
      </section>
      {report.data.rag_answers && (
        <section className="report-section">
          <h2>Grounded Q&A</h2>
          {report.data.rag_answers.map((answer, index) => (
            <article
              className="report-field"
              key={`${answer.question}-${index}`}
            >
              <h3>{answer.question}</h3>
              <StatusBadge status={answer.support_status} />
              <p>{answer.answer}</p>
              {answer.citations.map((citation) => (
                <blockquote key={citation.chunk_id}>
                  {citation.document_name}
                  {citation.page_number ? `, page ${citation.page_number}` : ""}
                  : {citation.quote}
                </blockquote>
              ))}
            </article>
          ))}
        </section>
      )}
      {report.data.evaluation_summary && (
        <section className="report-section">
          <h2>Evaluation summary</h2>
          {report.data.evaluation_summary.map((item, index) => (
            <p key={`${item.evaluation_type}-${index}`}>
              <b>{item.evaluation_type}</b> · {item.status} · pass rate{" "}
              {item.pass_rate === null
                ? "not available"
                : `${Math.round(item.pass_rate * 100)}%`}
            </p>
          ))}
        </section>
      )}
      <footer>
        AssureAI · AI output remains reviewable; included human decisions are
        shown explicitly.
      </footer>
    </main>
  );
}
