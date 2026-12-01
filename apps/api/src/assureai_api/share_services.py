"""Create and resolve read-only report shares without persisting plaintext tokens."""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from assureai_api.models import (
    Document,
    EvaluationRun,
    EvaluationRunStatus,
    ExtractedField,
    ExtractionRun,
    RagAnswer,
    RagQuestion,
    ReportShare,
    ReviewStatus,
)
from assureai_api.schemas import DocumentResponse, ExtractionEvidenceResponse
from assureai_api.security import record_audit
from assureai_api.share_schemas import (
    ReportShareIndex,
    ReportShareStatus,
    SharedAnswer,
    SharedCitation,
    SharedEvaluationSummary,
    SharedExtraction,
    SharedField,
    SharedReport,
    ShareSections,
)


class ShareNotFoundError(LookupError):
    pass


def hash_share_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _now() -> datetime:
    return datetime.now(UTC)


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _status(
    share: ReportShare, now: datetime | None = None
) -> Literal["ACTIVE", "EXPIRED", "REVOKED"]:
    at = now or _now()
    if share.revoked_at is not None:
        return "REVOKED"
    if _as_utc(share.expires_at) <= _as_utc(at):
        return "EXPIRED"
    return "ACTIVE"


def share_status(share: ReportShare) -> ReportShareStatus:
    return ReportShareStatus(
        id=share.id,
        project_id=share.project_id,
        document_id=share.document_id,
        sections=ShareSections.model_validate(share.sections_json),
        created_at=share.created_at,
        expires_at=share.expires_at,
        revoked_at=share.revoked_at,
        last_accessed_at=share.last_accessed_at,
        status=_status(share),
    )


def create_report_share(
    session: Session,
    *,
    project_id: str,
    document_id: str,
    created_by_user_id: str,
    expires_in_days: int,
    sections: ShareSections,
    request_id: str | None,
    trace_id: str | None,
) -> tuple[ReportShare, str]:
    document = session.scalar(
        select(Document).where(Document.id == document_id, Document.project_id == project_id)
    )
    if document is None:
        raise ShareNotFoundError("Document not found.")
    token = secrets.token_urlsafe(32)
    share = ReportShare(
        project_id=project_id,
        document_id=document_id,
        token_hash=hash_share_token(token),
        created_by_user_id=created_by_user_id,
        sections_json=sections.model_dump(mode="json"),
        expires_at=_now() + timedelta(days=expires_in_days),
    )
    session.add(share)
    session.flush()
    record_audit(
        session,
        project_id=project_id,
        document_id=document_id,
        event_type="report.share_created",
        actor_user_id=created_by_user_id,
        request_id=request_id,
        trace_id=trace_id,
        target_type="report_share",
        target_id=share.id,
        metadata={"expires_at": share.expires_at.isoformat(), "sections": share.sections_json},
    )
    session.commit()
    session.refresh(share)
    return share, token


def list_report_shares(
    session: Session, *, project_id: str, document_id: str, limit: int, offset: int
) -> ReportShareIndex:
    filters = [ReportShare.project_id == project_id, ReportShare.document_id == document_id]
    total = int(session.scalar(select(func.count(ReportShare.id)).where(*filters)) or 0)
    shares = session.scalars(
        select(ReportShare)
        .where(*filters)
        .order_by(ReportShare.created_at.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return ReportShareIndex(
        items=[share_status(share) for share in shares],
        total=total,
        limit=limit,
        offset=offset,
    )


def revoke_report_share(
    session: Session,
    *,
    project_id: str,
    document_id: str,
    share_id: str,
    actor_user_id: str,
    request_id: str | None,
    trace_id: str | None,
) -> ReportShareStatus:
    share = session.scalar(
        select(ReportShare).where(
            ReportShare.id == share_id,
            ReportShare.project_id == project_id,
            ReportShare.document_id == document_id,
        )
    )
    if share is None:
        raise ShareNotFoundError("Share not found.")
    if share.revoked_at is None:
        share.revoked_at = _now()
        record_audit(
            session,
            project_id=project_id,
            document_id=document_id,
            event_type="report.share_revoked",
            actor_user_id=actor_user_id,
            request_id=request_id,
            trace_id=trace_id,
            target_type="report_share",
            target_id=share.id,
        )
        session.commit()
        session.refresh(share)
    return share_status(share)


def resolve_report_share(
    session: Session, *, token: str, request_id: str | None, trace_id: str | None
) -> ReportShare:
    if len(token) < 32 or len(token) > 200:
        raise ShareNotFoundError("Shared report is unavailable.")
    share = session.scalar(
        select(ReportShare).where(ReportShare.token_hash == hash_share_token(token))
    )
    if share is None or _status(share) != "ACTIVE":
        raise ShareNotFoundError("Shared report is unavailable.")
    share.last_accessed_at = _now()
    record_audit(
        session,
        project_id=share.project_id,
        document_id=share.document_id,
        event_type="report.share_accessed",
        actor_user_id=None,
        request_id=request_id,
        trace_id=trace_id,
        target_type="report_share",
        target_id=share.id,
    )
    session.commit()
    session.refresh(share)
    return share


def _shared_extraction(
    session: Session, share: ReportShare, sections: ShareSections
) -> SharedExtraction | None:
    run = session.scalars(
        select(ExtractionRun)
        .options(
            selectinload(ExtractionRun.prompt_version),
            selectinload(ExtractionRun.fields).selectinload(ExtractedField.evidence),
        )
        .where(
            ExtractionRun.project_id == share.project_id,
            ExtractionRun.document_id == share.document_id,
        )
        .order_by(ExtractionRun.created_at.desc())
        .limit(1)
    ).first()
    if run is None:
        return None
    allowed = set()
    if sections.verified_fields:
        allowed.add(ReviewStatus.VERIFIED)
    if sections.corrected_fields:
        allowed.add(ReviewStatus.CORRECTED)
    if sections.rejected_fields:
        allowed.add(ReviewStatus.REJECTED)
    fields = []
    for field in run.fields:
        if field.review_status not in allowed:
            continue
        fields.append(
            SharedField(
                id=field.id,
                field_name=field.field_name,
                field_type=field.field_type,
                ai_value=field.normalized_value,
                human_value=field.corrected_value,
                review_status=field.review_status,
                support_status=field.support_status,
                review_reason=field.review_reason if sections.review_history else None,
                reviewer=field.reviewer if sections.review_history else None,
                reviewed_at=field.reviewed_at if sections.review_history else None,
                evidence=(
                    [ExtractionEvidenceResponse.model_validate(item) for item in field.evidence]
                    if sections.evidence_snippets
                    else []
                ),
            )
        )
    total_tokens = (
        run.input_tokens + run.output_tokens
        if run.input_tokens is not None and run.output_tokens is not None
        else None
    )
    return SharedExtraction(
        id=run.id,
        status=run.status.value,
        provider=run.provider,
        model=run.model,
        prompt_version=run.prompt_version.version,
        latency_ms=run.latency_ms,
        total_tokens=total_tokens,
        fields=fields,
    )


def _shared_answers(
    session: Session, share: ReportShare, include_citations: bool
) -> list[SharedAnswer]:
    questions = session.scalars(
        select(RagQuestion)
        .options(selectinload(RagQuestion.answer).selectinload(RagAnswer.citations))
        .where(
            RagQuestion.project_id == share.project_id,
            RagQuestion.document_id == share.document_id,
            RagQuestion.answer.has(),
        )
        .order_by(RagQuestion.created_at.desc())
        .limit(25)
    ).all()
    result = []
    for question in questions:
        if question.answer is None:
            continue
        result.append(
            SharedAnswer(
                question=question.question,
                answer=question.answer.answer_text,
                support_status=question.answer.support_status.value,
                citations=(
                    [
                        SharedCitation(
                            document_id=item.document_id,
                            document_name=item.document.original_filename,
                            chunk_id=item.chunk_id,
                            page_number=item.page_number,
                            quote=item.quote,
                        )
                        for item in question.answer.citations
                    ]
                    if include_citations
                    else []
                ),
            )
        )
    return result


def _evaluation_summary(session: Session, share: ReportShare) -> list[SharedEvaluationSummary]:
    runs = session.scalars(
        select(EvaluationRun)
        .where(
            EvaluationRun.project_id == share.project_id,
            EvaluationRun.status == EvaluationRunStatus.COMPLETED,
        )
        .order_by(EvaluationRun.created_at.desc())
        .limit(10)
    ).all()
    return [
        SharedEvaluationSummary(
            evaluation_type=run.evaluation_type.value,
            status=run.status.value,
            provider=run.provider,
            model=run.model,
            pass_rate=run.aggregate_metrics_json.get("pass_rate"),
            completed_at=run.completed_at,
        )
        for run in runs
    ]


def build_shared_report(session: Session, share: ReportShare) -> SharedReport:
    sections = ShareSections.model_validate(share.sections_json)
    document = session.scalar(
        select(Document).where(
            Document.id == share.document_id, Document.project_id == share.project_id
        )
    )
    if document is None:
        raise ShareNotFoundError("Shared report is unavailable.")
    return SharedReport(
        share_id=share.id,
        expires_at=share.expires_at,
        generated_at=_now(),
        document=(
            DocumentResponse.model_validate(document) if sections.document_metadata else None
        ),
        extraction=_shared_extraction(session, share, sections),
        rag_answers=(
            _shared_answers(session, share, sections.citations) if sections.rag_answers else None
        ),
        evaluation_summary=(
            _evaluation_summary(session, share) if sections.evaluation_summary else None
        ),
    )
