"""Product-facing aggregate, queue, report, and bounded index endpoints."""

import json
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from assureai_api.database import get_db
from assureai_api.models import (
    Document,
    DocumentStatus,
    ExtractedField,
    ExtractionRun,
    RagAnswer,
    RagQuestion,
    RagSupportStatus,
    ReviewStatus,
)
from assureai_api.product_schemas import (
    AuditIndexResponse,
    BulkVerifyRequest,
    BulkVerifyResponse,
    DocumentIndexResponse,
    DocumentReportResponse,
    ProjectOverviewResponse,
    ReviewQueueResponse,
)
from assureai_api.product_services import (
    get_project_overview,
    list_audit_index,
    list_document_index,
    list_review_queue,
)
from assureai_api.schemas import DocumentResponse, ExtractionRunResponse
from assureai_api.security import record_audit
from assureai_api.services import NotFoundError

router = APIRouter(prefix="/api/v1")
DbSession = Annotated[Session, Depends(get_db)]


def _not_found(exc: NotFoundError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.get("/projects/{project_id}/overview", response_model=ProjectOverviewResponse)
def project_overview(project_id: str, session: DbSession) -> ProjectOverviewResponse:
    try:
        return get_project_overview(session, project_id)
    except NotFoundError as exc:
        raise _not_found(exc) from exc


@router.get("/projects/{project_id}/document-index", response_model=DocumentIndexResponse)
def document_index(
    project_id: str,
    session: DbSession,
    document_status: Annotated[DocumentStatus | None, Query(alias="status")] = None,
    mime_type: str | None = None,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> DocumentIndexResponse:
    try:
        return list_document_index(
            session,
            project_id,
            status=document_status,
            mime_type=mime_type,
            created_from=created_from,
            created_to=created_to,
            limit=limit,
            offset=offset,
        )
    except NotFoundError as exc:
        raise _not_found(exc) from exc


@router.get("/projects/{project_id}/review-queue", response_model=ReviewQueueResponse)
def review_queue(
    project_id: str,
    session: DbSession,
    review_status: Annotated[ReviewStatus | None, Query(alias="status")] = None,
    document_id: str | None = None,
    field_name: str | None = None,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ReviewQueueResponse:
    try:
        return list_review_queue(
            session,
            project_id,
            status=review_status,
            document_id=document_id,
            field_name=field_name,
            created_from=created_from,
            created_to=created_to,
            limit=limit,
            offset=offset,
        )
    except NotFoundError as exc:
        raise _not_found(exc) from exc


@router.post(
    "/projects/{project_id}/review-queue/bulk-verify",
    response_model=BulkVerifyResponse,
)
def bulk_verify_review_fields(
    project_id: str,
    payload: BulkVerifyRequest,
    request: Request,
    session: DbSession,
) -> BulkVerifyResponse:
    requested_ids = list(dict.fromkeys(payload.field_ids))
    fields = session.scalars(
        select(ExtractedField)
        .join(ExtractionRun, ExtractionRun.id == ExtractedField.extraction_run_id)
        .where(
            ExtractionRun.project_id == project_id,
            ExtractedField.id.in_(requested_ids),
        )
    ).all()
    if len(fields) != len(requested_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Field not found.")
    if any(field.review_status != ReviewStatus.UNREVIEWED for field in fields):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only unreviewed fields can be bulk verified.",
        )
    reviewed_at = datetime.now(UTC)
    for field in fields:
        field.review_status = ReviewStatus.VERIFIED
        field.reviewer = request.state.user.display_name or request.state.user.email
        field.reviewed_at = reviewed_at
    record_audit(
        session,
        project_id=project_id,
        event_type="review.bulk_verified",
        actor_user_id=request.state.user.id,
        request_id=request.state.request_id,
        trace_id=request.state.trace_id,
        target_type="extracted_fields",
        metadata={"field_ids": requested_ids, "count": len(requested_ids)},
    )
    session.commit()
    return BulkVerifyResponse(verified_count=len(requested_ids), field_ids=requested_ids)


@router.get("/projects/{project_id}/audit-events", response_model=AuditIndexResponse)
def audit_index(
    project_id: str,
    session: DbSession,
    event_type: str | None = None,
    actor_user_id: str | None = None,
    document_id: str | None = None,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> AuditIndexResponse:
    try:
        return list_audit_index(
            session,
            project_id,
            event_type=event_type,
            actor_user_id=actor_user_id,
            document_id=document_id,
            created_from=created_from,
            created_to=created_to,
            limit=limit,
            offset=offset,
        )
    except NotFoundError as exc:
        raise _not_found(exc) from exc


@router.get(
    "/projects/{project_id}/documents/{document_id}/report",
    response_model=DocumentReportResponse,
)
def document_report(
    project_id: str, document_id: str, session: DbSession
) -> DocumentReportResponse:
    document = session.scalar(
        select(Document).where(Document.id == document_id, Document.project_id == project_id)
    )
    if document is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    extraction = session.scalars(
        select(ExtractionRun)
        .options(
            selectinload(ExtractionRun.prompt_version),
            selectinload(ExtractionRun.fields).selectinload(ExtractedField.evidence),
            selectinload(ExtractionRun.audit_events),
        )
        .where(ExtractionRun.project_id == project_id, ExtractionRun.document_id == document_id)
        .order_by(ExtractionRun.created_at.desc())
        .limit(1)
    ).first()
    question_count = int(
        session.scalar(
            select(func.count(RagQuestion.id)).where(
                RagQuestion.project_id == project_id, RagQuestion.document_id == document_id
            )
        )
        or 0
    )
    supported = int(
        session.scalar(
            select(func.count(RagAnswer.id))
            .join(RagQuestion, RagQuestion.id == RagAnswer.question_id)
            .where(
                RagQuestion.project_id == project_id,
                RagQuestion.document_id == document_id,
                RagAnswer.support_status == RagSupportStatus.SUPPORTED,
            )
        )
        or 0
    )
    insufficient = int(
        session.scalar(
            select(func.count(RagAnswer.id))
            .join(RagQuestion, RagQuestion.id == RagAnswer.question_id)
            .where(
                RagQuestion.project_id == project_id,
                RagQuestion.document_id == document_id,
                RagAnswer.support_status == RagSupportStatus.INSUFFICIENT_EVIDENCE,
            )
        )
        or 0
    )
    return DocumentReportResponse(
        document=DocumentResponse.model_validate(document),
        latest_extraction=(
            ExtractionRunResponse.model_validate(extraction) if extraction is not None else None
        ),
        question_count=question_count,
        supported_answer_count=supported,
        insufficient_answer_count=insufficient,
    )


@router.get("/projects/{project_id}/documents/{document_id}/report/export.json")
def export_document_report(
    project_id: str,
    document_id: str,
    request: Request,
    session: DbSession,
) -> Response:
    report = document_report(project_id, document_id, session)
    record_audit(
        session,
        project_id=project_id,
        document_id=document_id,
        event_type="report.exported",
        actor_user_id=request.state.user.id,
        request_id=request.state.request_id,
        trace_id=request.state.trace_id,
        target_type="document",
        target_id=document_id,
        metadata={"format": "json", "shared": False},
    )
    session.commit()
    payload = json.dumps(report.model_dump(mode="json"), ensure_ascii=False, indent=2)
    return Response(
        payload,
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="assureai-report.json"'},
    )
