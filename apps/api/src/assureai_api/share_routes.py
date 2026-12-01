"""Authenticated share management and unauthenticated read-only report access."""

import json
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from assureai_api.database import get_db
from assureai_api.security import record_audit
from assureai_api.share_schemas import (
    ReportShareCreate,
    ReportShareCreated,
    ReportShareIndex,
    ReportShareStatus,
    SharedReport,
)
from assureai_api.share_services import (
    ShareNotFoundError,
    build_shared_report,
    create_report_share,
    list_report_shares,
    resolve_report_share,
    revoke_report_share,
    share_status,
)

router = APIRouter(prefix="/api/v1")
DbSession = Annotated[Session, Depends(get_db)]


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Shared report is unavailable."
    )


@router.post(
    "/projects/{project_id}/documents/{document_id}/report-shares",
    response_model=ReportShareCreated,
    status_code=status.HTTP_201_CREATED,
)
def create_share(
    project_id: str,
    document_id: str,
    payload: ReportShareCreate,
    request: Request,
    session: DbSession,
) -> ReportShareCreated:
    try:
        share, token = create_report_share(
            session,
            project_id=project_id,
            document_id=document_id,
            created_by_user_id=request.state.user.id,
            expires_in_days=payload.expires_in_days,
            sections=payload.sections,
            request_id=request.state.request_id,
            trace_id=request.state.trace_id,
        )
    except ShareNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    origin = request.app.state.settings.public_origin or str(request.base_url).rstrip("/")
    return ReportShareCreated(share=share_status(share), url=f"{origin}/share/report/{token}")


@router.get(
    "/projects/{project_id}/documents/{document_id}/report-shares",
    response_model=ReportShareIndex,
)
def list_shares(
    project_id: str,
    document_id: str,
    session: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ReportShareIndex:
    return list_report_shares(
        session, project_id=project_id, document_id=document_id, limit=limit, offset=offset
    )


@router.delete(
    "/projects/{project_id}/documents/{document_id}/report-shares/{share_id}",
    response_model=ReportShareStatus,
)
def revoke_share(
    project_id: str,
    document_id: str,
    share_id: str,
    request: Request,
    session: DbSession,
) -> ReportShareStatus:
    try:
        return revoke_report_share(
            session,
            project_id=project_id,
            document_id=document_id,
            share_id=share_id,
            actor_user_id=request.state.user.id,
            request_id=request.state.request_id,
            trace_id=request.state.trace_id,
        )
    except ShareNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/share/report/{token}", response_model=SharedReport)
def shared_report(token: str, request: Request, session: DbSession) -> SharedReport:
    try:
        share = resolve_report_share(
            session,
            token=token,
            request_id=request.state.request_id,
            trace_id=request.state.trace_id,
        )
        return build_shared_report(session, share)
    except ShareNotFoundError as exc:
        raise _not_found() from exc


@router.get("/share/report/{token}/export.json")
def shared_report_json(token: str, request: Request, session: DbSession) -> Response:
    try:
        share = resolve_report_share(
            session,
            token=token,
            request_id=request.state.request_id,
            trace_id=request.state.trace_id,
        )
        report = build_shared_report(session, share)
    except ShareNotFoundError as exc:
        raise _not_found() from exc
    record_audit(
        session,
        project_id=share.project_id,
        document_id=share.document_id,
        event_type="report.exported",
        actor_user_id=None,
        request_id=request.state.request_id,
        trace_id=request.state.trace_id,
        target_type="report_share",
        target_id=share.id,
        metadata={"format": "json", "shared": True},
    )
    session.commit()
    payload = json.dumps(report.model_dump(mode="json"), ensure_ascii=False, indent=2)
    return Response(
        payload,
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="assureai-shared-report.json"'},
    )
