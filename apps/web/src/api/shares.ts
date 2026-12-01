import { apiRequest, apiUrl } from "./client";
import type {
  ReportShareCreated,
  ReportShareIndex,
  ReportShareStatus,
  ShareSections,
  SharedReport,
} from "./types";

export const DEFAULT_SHARE_SECTIONS: ShareSections = {
  document_metadata: true,
  verified_fields: true,
  corrected_fields: true,
  rejected_fields: false,
  evidence_snippets: true,
  review_history: false,
  rag_answers: false,
  citations: false,
  evaluation_summary: false,
};

const root = (projectId: string, documentId: string) =>
  `/api/v1/projects/${projectId}/documents/${documentId}/report-shares`;

export function listReportShares(projectId: string, documentId: string) {
  return apiRequest<ReportShareIndex>(
    `${root(projectId, documentId)}?limit=25&offset=0`,
  );
}

export function createReportShare(
  projectId: string,
  documentId: string,
  expiresInDays: 1 | 7 | 30,
  sections: ShareSections,
) {
  return apiRequest<ReportShareCreated>(root(projectId, documentId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expires_in_days: expiresInDays, sections }),
  });
}

export function revokeReportShare(
  projectId: string,
  documentId: string,
  shareId: string,
) {
  return apiRequest<ReportShareStatus>(
    `${root(projectId, documentId)}/${shareId}`,
    { method: "DELETE" },
  );
}

export function getSharedReport(token: string) {
  return apiRequest<SharedReport>(
    `/api/v1/share/report/${encodeURIComponent(token)}`,
  );
}

export const authenticatedReportExportUrl = (
  projectId: string,
  documentId: string,
) =>
  apiUrl(
    `/api/v1/projects/${projectId}/documents/${documentId}/report/export.json`,
  );

export const sharedReportExportUrl = (token: string) =>
  apiUrl(`/api/v1/share/report/${encodeURIComponent(token)}/export.json`);
