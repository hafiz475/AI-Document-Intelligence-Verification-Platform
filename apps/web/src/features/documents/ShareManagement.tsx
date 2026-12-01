import { useState } from "react";

import { DEFAULT_SHARE_SECTIONS } from "../../api/shares";
import type { ShareSections } from "../../api/types";
import { ErrorState, LoadingState, StatusBadge } from "../../components/States";
import {
  useCreateReportShare,
  useReportShares,
  useRevokeReportShare,
} from "../hooks";

const sectionLabels: Array<[keyof ShareSections, string]> = [
  ["document_metadata", "Document metadata"],
  ["verified_fields", "Human-verified fields"],
  ["corrected_fields", "Human-corrected fields"],
  ["rejected_fields", "Rejected fields"],
  ["evidence_snippets", "Evidence snippets"],
  ["review_history", "Reviewer names and history"],
  ["rag_answers", "Grounded Q&A answers"],
  ["citations", "Q&A citations"],
  ["evaluation_summary", "Evaluation summary"],
];

export function ShareManagement({
  projectId,
  documentId,
  canManage,
}: {
  projectId: string;
  documentId: string;
  canManage: boolean;
}) {
  const shares = useReportShares(projectId, documentId);
  const create = useCreateReportShare(projectId, documentId);
  const revoke = useRevokeReportShare(projectId, documentId);
  const [expiresInDays, setExpiresInDays] = useState<1 | 7 | 30>(7);
  const [sections, setSections] = useState<ShareSections>({
    ...DEFAULT_SHARE_SECTIONS,
  });
  const [oneTimeUrl, setOneTimeUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const createShare = () => {
    create.mutate(
      { expiresInDays, sections },
      {
        onSuccess: (created) => {
          setOneTimeUrl(created.url);
          setCopied(false);
        },
      },
    );
  };

  return (
    <section className="report-section share-management">
      <h2>Secure sharing</h2>
      <p>
        Links are read-only, expire automatically, and can be revoked. The
        secret URL is shown only once after creation.
      </p>
      {!canManage ? (
        <p className="notice">
          Viewer access cannot create or revoke share links.
        </p>
      ) : (
        <div className="share-builder">
          <label>
            Expires after
            <select
              value={expiresInDays}
              onChange={(event) =>
                setExpiresInDays(Number(event.target.value) as 1 | 7 | 30)
              }
            >
              <option value={1}>1 day</option>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
            </select>
          </label>
          <fieldset>
            <legend>Included content</legend>
            <div className="share-options">
              {sectionLabels.map(([key, label]) => (
                <label key={key}>
                  <input
                    checked={sections[key]}
                    type="checkbox"
                    onChange={(event) =>
                      setSections((current) => ({
                        ...current,
                        [key]: event.target.checked,
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <button disabled={create.isPending} onClick={createShare}>
            {create.isPending ? "Creating secure link…" : "Create secure link"}
          </button>
          {create.isError && <ErrorState error={create.error} />}
          {oneTimeUrl && (
            <div className="one-time-share" role="status">
              <strong>Copy this URL now—it will not be shown again.</strong>
              <code>{oneTimeUrl}</code>
              <button
                className="button secondary"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(oneTimeUrl)
                    .then(() => setCopied(true));
                }}
              >
                {copied ? "Copied" : "Copy URL"}
              </button>
            </div>
          )}
        </div>
      )}
      <h3>Share history</h3>
      {shares.isLoading && <LoadingState label="Loading share history…" />}
      {shares.isError && <ErrorState error={shares.error} />}
      <div className="share-list">
        {shares.data?.items.map((share) => (
          <article key={share.id}>
            <div>
              <StatusBadge status={share.status} />
              <strong>
                Expires {new Date(share.expires_at).toLocaleString()}
              </strong>
              <small>
                {share.last_accessed_at
                  ? `Last opened ${new Date(share.last_accessed_at).toLocaleString()}`
                  : "Not opened"}
              </small>
            </div>
            {canManage && share.status === "ACTIVE" && (
              <button
                className="button danger"
                disabled={revoke.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Revoke this share link? Anyone using it will lose access.",
                    )
                  )
                    revoke.mutate(share.id);
                }}
              >
                Revoke
              </button>
            )}
          </article>
        ))}
      </div>
      {revoke.isError && <ErrorState error={revoke.error} />}
    </section>
  );
}
