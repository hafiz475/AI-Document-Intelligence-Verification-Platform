"""Safe public contracts for expiring read-only report shares."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from assureai_api.models import ReviewStatus, SupportStatus
from assureai_api.schemas import DocumentResponse, ExtractionEvidenceResponse


class ShareSections(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_metadata: bool = True
    verified_fields: bool = True
    corrected_fields: bool = True
    rejected_fields: bool = False
    evidence_snippets: bool = True
    review_history: bool = False
    rag_answers: bool = False
    citations: bool = False
    evaluation_summary: bool = False


class ReportShareCreate(BaseModel):
    expires_in_days: Literal[1, 7, 30]
    sections: ShareSections = Field(default_factory=ShareSections)


class ReportShareStatus(BaseModel):
    id: str
    project_id: str
    document_id: str
    sections: ShareSections
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None
    last_accessed_at: datetime | None
    status: Literal["ACTIVE", "EXPIRED", "REVOKED"]


class ReportShareCreated(BaseModel):
    share: ReportShareStatus
    url: str


class ReportShareIndex(BaseModel):
    items: list[ReportShareStatus]
    total: int
    limit: int
    offset: int


class SharedField(BaseModel):
    id: str
    field_name: str
    field_type: str
    ai_value: Any | None
    human_value: Any | None
    review_status: ReviewStatus
    support_status: SupportStatus
    review_reason: str | None
    reviewer: str | None
    reviewed_at: datetime | None
    evidence: list[ExtractionEvidenceResponse]


class SharedExtraction(BaseModel):
    id: str
    status: str
    provider: str
    model: str
    prompt_version: int
    latency_ms: int | None
    total_tokens: int | None
    fields: list[SharedField]


class SharedCitation(BaseModel):
    document_id: str
    document_name: str
    chunk_id: str
    page_number: int | None
    quote: str


class SharedAnswer(BaseModel):
    question: str
    answer: str
    support_status: str
    citations: list[SharedCitation]


class SharedEvaluationSummary(BaseModel):
    evaluation_type: str
    status: str
    provider: str
    model: str
    pass_rate: float | None
    completed_at: datetime | None


class SharedReport(BaseModel):
    share_id: str
    expires_at: datetime
    generated_at: datetime
    document: DocumentResponse | None
    extraction: SharedExtraction | None
    rag_answers: list[SharedAnswer] | None
    evaluation_summary: list[SharedEvaluationSummary] | None
    read_only: Literal[True] = True
