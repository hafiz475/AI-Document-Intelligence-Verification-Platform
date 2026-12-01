"""Secure, expiring, read-only report share regression tests."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import cast
from urllib.parse import urlparse

from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session

from assureai_api.ai_providers import DevelopmentAIProvider
from assureai_api.extraction_services import process_extraction_run
from assureai_api.models import AuditEvent, ReportShare
from assureai_api.services import process_document
from assureai_api.share_services import hash_share_token
from assureai_api.storage import LocalDocumentStorage

REPORT = b"""SYNTHETIC PUMP INSPECTION
Asset ID: P-204
Manufacturer: Northstar Pumps
Model: CW-40
Inspection date: 2026-11-20
Location: Cooling Water Plant
Finding: Drive-end bearing vibration measured 8.4 mm/s RMS.
Inspector: Morgan Lee
"""


def prepared_report(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> tuple[str, str]:
    upload = client.post(
        f"/api/v1/projects/{project_id}/documents",
        files={"file": ("share-report.txt", REPORT, "text/plain")},
    )
    assert upload.status_code == 202
    document_id = str(upload.json()["id"])
    with Session(engine) as session:
        process_document(session, LocalDocumentStorage(tmp_path / "documents"), document_id)
    extraction = client.post(f"/api/v1/projects/{project_id}/documents/{document_id}/extractions")
    assert extraction.status_code == 202
    run_id = str(extraction.json()["id"])
    with Session(engine) as session:
        process_extraction_run(session, provider=DevelopmentAIProvider(), run_id=run_id)
    run = client.get(
        f"/api/v1/projects/{project_id}/documents/{document_id}/extractions/{run_id}"
    ).json()
    field = next(item for item in run["fields"] if item["field_name"] == "asset_id")
    reviewed = client.patch(
        f"/api/v1/projects/{project_id}/documents/{document_id}/extractions/{run_id}/fields/{field['id']}/review",
        json={"decision": "VERIFIED"},
    )
    assert reviewed.status_code == 200
    return document_id, str(field["id"])


def create_share(client: TestClient, project_id: str, document_id: str) -> dict[str, object]:
    response = client.post(
        f"/api/v1/projects/{project_id}/documents/{document_id}/report-shares",
        json={"expires_in_days": 7},
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


def token_from_url(url: str) -> str:
    return urlparse(url).path.rsplit("/", 1)[-1]


def test_share_token_is_one_time_hashed_and_public_content_is_conservative(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> None:
    document_id, field_id = prepared_report(client, project_id, engine, tmp_path)
    created = create_share(client, project_id, document_id)
    token = token_from_url(str(created["url"]))
    assert len(token) >= 32
    with Session(engine) as session:
        stored = session.scalar(select(ReportShare))
        assert stored is not None
        assert stored.token_hash == hash_share_token(token)
        assert stored.token_hash != token
        assert token not in repr(stored.sections_json)

    client.post("/api/v1/auth/logout")
    shared = client.get(f"/api/v1/share/report/{token}")
    assert shared.status_code == 200
    payload = shared.json()
    assert payload["read_only"] is True
    assert payload["document"]["id"] == document_id
    assert [field["id"] for field in payload["extraction"]["fields"]] == [field_id]
    assert payload["rag_answers"] is None
    assert payload["evaluation_summary"] is None
    assert "storage_key" not in shared.text


def test_invalid_expired_and_revoked_tokens_are_indistinguishable(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> None:
    document_id, _ = prepared_report(client, project_id, engine, tmp_path)
    created = create_share(client, project_id, document_id)
    token = token_from_url(str(created["url"]))
    share_id = str(cast(dict[str, object], created["share"])["id"])
    invalid = client.get("/api/v1/share/report/not-a-valid-share-token")
    assert invalid.status_code == 404

    with Session(engine) as session:
        stored = session.get(ReportShare, share_id)
        assert stored is not None
        stored.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        session.commit()
    assert client.get(f"/api/v1/share/report/{token}").status_code == 404

    with Session(engine) as session:
        stored = session.get(ReportShare, share_id)
        assert stored is not None
        stored.expires_at = datetime.now(UTC) + timedelta(days=7)
        session.commit()
    revoked = client.delete(
        f"/api/v1/projects/{project_id}/documents/{document_id}/report-shares/{share_id}"
    )
    assert revoked.status_code == 200
    assert revoked.json()["status"] == "REVOKED"
    assert client.get(f"/api/v1/share/report/{token}").status_code == 404


def test_share_sections_exclude_metadata_evidence_and_history(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> None:
    document_id, _ = prepared_report(client, project_id, engine, tmp_path)
    response = client.post(
        f"/api/v1/projects/{project_id}/documents/{document_id}/report-shares",
        json={
            "expires_in_days": 1,
            "sections": {
                "document_metadata": False,
                "verified_fields": True,
                "corrected_fields": False,
                "rejected_fields": False,
                "evidence_snippets": False,
                "review_history": False,
                "rag_answers": False,
                "citations": False,
                "evaluation_summary": False,
            },
        },
    )
    assert response.status_code == 201
    token = token_from_url(response.json()["url"])
    client.post("/api/v1/auth/logout")
    payload = client.get(f"/api/v1/share/report/{token}").json()
    assert payload["document"] is None
    field = payload["extraction"]["fields"][0]
    assert field["evidence"] == []
    assert field["reviewer"] is None
    assert field["review_reason"] is None


def test_viewer_cannot_create_share_and_cross_project_document_is_hidden(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> None:
    document_id, _ = prepared_report(client, project_id, engine, tmp_path)
    other = client.post("/api/v1/projects", json={"name": "Share boundary"}).json()["id"]
    cross = client.post(
        f"/api/v1/projects/{other}/documents/{document_id}/report-shares",
        json={"expires_in_days": 1},
    )
    assert cross.status_code == 404
    added = client.post(
        f"/api/v1/projects/{project_id}/members",
        json={"external_subject": "share-viewer", "role": "VIEWER"},
    )
    assert added.status_code == 201
    client.post("/api/v1/auth/development/login", json={"subject": "share-viewer"})
    denied = client.post(
        f"/api/v1/projects/{project_id}/documents/{document_id}/report-shares",
        json={"expires_in_days": 1},
    )
    assert denied.status_code == 403


def test_share_access_revoke_and_export_are_audited_without_raw_token(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> None:
    document_id, _ = prepared_report(client, project_id, engine, tmp_path)
    created = create_share(client, project_id, document_id)
    token = token_from_url(str(created["url"]))
    share_id = str(cast(dict[str, object], created["share"])["id"])
    client.post("/api/v1/auth/logout")
    assert client.get(f"/api/v1/share/report/{token}").status_code == 200
    exported = client.get(f"/api/v1/share/report/{token}/export.json")
    assert exported.status_code == 200
    assert exported.headers["content-disposition"].endswith('assureai-shared-report.json"')
    client.post("/api/v1/auth/development/login", json={})
    assert (
        client.delete(
            f"/api/v1/projects/{project_id}/documents/{document_id}/report-shares/{share_id}"
        ).status_code
        == 200
    )
    with Session(engine) as session:
        events = session.scalars(select(AuditEvent).where(AuditEvent.target_id == share_id)).all()
        assert {event.event_type for event in events} >= {
            "report.share_created",
            "report.share_accessed",
            "report.exported",
            "report.share_revoked",
        }
        assert all(token not in repr(event.event_metadata) for event in events)


def test_share_list_is_paginated_and_shared_surface_has_no_mutation(
    client: TestClient, project_id: str, engine: Engine, tmp_path: Path
) -> None:
    document_id, _ = prepared_report(client, project_id, engine, tmp_path)
    first = create_share(client, project_id, document_id)
    create_share(client, project_id, document_id)
    listing = client.get(
        f"/api/v1/projects/{project_id}/documents/{document_id}/report-shares",
        params={"limit": 1, "offset": 1},
    )
    assert listing.status_code == 200
    assert listing.json()["total"] == 2
    assert len(listing.json()["items"]) == 1
    token = token_from_url(str(first["url"]))
    client.post("/api/v1/auth/logout")
    assert client.post(f"/api/v1/share/report/{token}", json={}).status_code == 401
