# AssureAI

AssureAI is an evidence-backed document intelligence platform that extracts structured
information, connects AI outputs to exact source evidence, supports human verification,
answers questions with validated citations, and measures AI quality.

Upload a PDF, DOCX, or TXT file; inspect structured fields beside their evidence;
verify, correct, or reject results; search source passages; ask grounded questions; and
evaluate extraction, retrieval, and RAG behavior. Deterministic offline providers make
the complete demo usable without paid AI credentials.

> **Status:** The original M0-M6 roadmap and Productization Phase 1 are implemented.
> Local and raw-IP Azure demo modes use development authentication, deterministic
> providers, and may use HTTP. They do not claim production OIDC, real OpenAI execution,
> managed Azure services, malware scanning, high availability, or HTTPS.

## Product capabilities

- Create, list, and inspect isolated projects.
- Upload PDF, DOCX, and UTF-8 TXT documents up to a configurable size.
- Validate extension, declared MIME type, and basic file structure/signature.
- Store files under private generated keys through a storage abstraction.
- Protect against duplicate content within a project using SHA-256 and a database
  uniqueness constraint; duplicates return HTTP 409.
- Queue extraction through Redis and Dramatiq.
- Extract PDF text by page, DOCX text by ordered paragraph, and TXT text as UTF-8.
- Normalize and deterministically chunk text while retaining page/section provenance.
- Persist UPLOADED, QUEUED, PROCESSING, READY, and FAILED states.
- Poll active processing from the React interface and display chunks or safe errors.
- Scope every document and chunk lookup by both project and document identifier.
- Apply PostgreSQL schema changes with Alembic.
- Queue structured inspection extraction as a separate Dramatiq job and status model.
- Select a deterministic offline or OpenAI provider through backend configuration.
- Validate every provider response with a Pydantic v2 inspection schema before storage.
- Persist immutable prompt versions and provider/model/latency/token metadata.
- Validate chunk ownership, page metadata, and evidence quotes before accepting evidence.
- Mark fields SUPPORTED, PARTIALLY_SUPPORTED, or UNSUPPORTED.
- Preserve original AI values while reviewers verify, correct, or reject fields.
- Persist extraction and field-review audit events without document contents.
- Poll extraction runs, display evidence and history, and review fields in the React UI.
- Generate chunk embeddings explicitly through a separate Dramatiq lifecycle.
- Store one active, versioned embedding per chunk in PostgreSQL pgvector.
- Batch embedding calls and replace stale document vectors transactionally.
- Select deterministic development or OpenAI embedding providers through backend config.
- Search project or document scopes with exact cosine similarity and bounded top-k.
- Reject searches without compatible provider/model/dimension vectors.
- Persist retrieval-only Hit@K, Recall@K, MRR, and per-case ranked evidence.
- Display embedding status, ranked source chunks, and retrieval metrics in React.
- Queue project- or document-scoped grounded questions through the existing worker.
- Reuse the configured embedding provider and M3 semantic retrieval without a second store.
- Persist every ranked retrieved chunk with rank, similarity, provider, and model.
- Render controlled SOURCE blocks and bind each answer to immutable RAG Prompt v1.
- Generate strict provider-neutral answers through deterministic development or OpenAI adapters.
- Reject invented, unretrieved, cross-project, wrong-document/page, and fabricated-quote citations.
- Distinguish SUPPORTED, PARTIALLY_SUPPORTED, and INSUFFICIENT_EVIDENCE answers.
- Display answer history, support labels, citations, snippets, and all retrieved sources.
- Persist project-scoped typed extraction, retrieval, and RAG evaluation datasets.
- Execute bounded evaluation runs through the production extraction, search, and RAG paths.
- Measure versioned deterministic field, evidence, retrieval, support, citation, phrase,
  groundedness, latency, and token metrics.
- Snapshot cases and record prompt, provider/model, embedding, workflow, and evaluator provenance.
- Compare completed runs with measured deltas and PASS, WARNING, or REGRESSION thresholds.
- Inspect datasets, cases, run history, per-type metrics, provenance, and comparisons in React.
- Open a public product landing page and a responsive, authenticated `/app` workspace.
- View persisted project health, token/latency usage, bounded activity, and first-run guidance.
- Review fields against authorized source context and retain original AI values after correction.
- Use a project review queue, audit trail, and authenticated document report.

## Screenshots

Screenshots are not represented by fabricated mock images. Run the demo and capture the
live landing page, overview, evidence review, grounded answer with citation, and
evaluation comparison screens for portfolio use.

## Current limitations

- OCR and image-only document processing
- Public unauthenticated report links
- Conversation agents, general tool calling, and web browsing
- Production identity/TLS unless an operator completes the documented migration

## Architecture

```mermaid
flowchart LR
    B[Browser / React] -->|authenticated API| A[FastAPI + RBAC]
    A --> P[(PostgreSQL + pgvector)]
    A --> R[(Redis)]
    A --> S[(Private storage)]
    R --> W[Dramatiq worker]
    W --> X[Extraction provider]
    W --> E[Embedding provider]
    W --> G[RAG provider]
    W --> P
    W --> S
    A --> Q[Audit + evaluation]
    A --> O[OpenTelemetry + metrics]
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [the five-minute demo](docs/DEMO.md), and
[docs/adr](docs/adr).

## Run with Docker Compose

Requirements: Docker Desktop with Compose.

1. Copy .env.example to .env. The default AI provider is deterministic, offline, and
   intended only for development, tests, and demos.
2. Start the stack:

       docker compose up --build

3. Open:

   - Web: <http://localhost:5173>
   - API documentation: <http://localhost:8000/docs>
   - Liveness: <http://localhost:8000/health>
   - Dependency readiness: <http://localhost:8000/ready>

The API applies Alembic migrations before starting. PostgreSQL, Redis, and uploaded
documents use named volumes. API and worker share the private document volume.

To exercise the vertical slice, create “Wind Farm Alpha” and upload a file from
[sample-data](sample-data). The included data is synthetic.

## Run without Docker

For the verified product scenario, use
[sample-pump-inspection.txt](sample-data/sample-pump-inspection.txt) and follow
[docs/DEMO.md](docs/DEMO.md). All included data is synthetic.

## Technology, security, evaluation, and deployment

- **Stack:** React, TypeScript, TanStack Query, FastAPI, SQLAlchemy, PostgreSQL,
  pgvector, Redis, Dramatiq, Alembic, Docker Compose, and Nginx.
- **Security:** authenticated sessions, project OWNER/EDITOR/VIEWER RBAC, project
  scoping, private storage keys, security headers, rate limits, safe errors,
  secret-store adapters, and durable audit events.
- **Evaluation:** persisted extraction, retrieval, and RAG datasets/runs; field and
  evidence metrics; Hit@K, Recall@K, MRR; groundedness, citation validity, and
  insufficient-evidence checks; compatible-run comparisons.
- **Deployment:** verified Compose development and an Azure VM demo path; a separate
  documented path covers managed services, custom domains, TLS, and OIDC.

Use Python 3.12+ and Node 22.

API:

    cd apps/api
    python -m venv .venv
    # Activate the environment for your shell.
    python -m pip install -e ".[dev]"
    # Set ASSUREAI_DATABASE_URL and ASSUREAI_REDIS_URL.
    alembic upgrade head
    uvicorn assureai_api.main:app --reload

Worker:

    # From the repository root with the API environment active:
    set PYTHONPATH=apps/api/src;apps/worker/src
    dramatiq assureai_worker.tasks

Web:

    cd apps/web
    npm ci
    npm run dev

## API behavior

Project endpoints:

- POST /api/v1/projects
- GET /api/v1/projects
- GET /api/v1/projects/{project_id}

Document endpoints:

- POST /api/v1/projects/{project_id}/documents
- GET /api/v1/projects/{project_id}/documents
- GET /api/v1/projects/{project_id}/documents/{document_id}
- GET /api/v1/projects/{project_id}/documents/{document_id}/chunks

Extraction endpoints:

- POST /api/v1/projects/{project_id}/documents/{document_id}/extractions
- GET /api/v1/projects/{project_id}/documents/{document_id}/extractions
- GET /api/v1/projects/{project_id}/documents/{document_id}/extractions/{run_id}
- PATCH /api/v1/projects/{project_id}/documents/{document_id}/extractions/{run_id}/fields/{field_id}/review

Embedding and retrieval endpoints:

- POST /api/v1/projects/{project_id}/documents/{document_id}/embeddings
- GET /api/v1/projects/{project_id}/documents/{document_id}/embeddings
- GET /api/v1/projects/{project_id}/documents/{document_id}/embeddings/{run_id}
- POST /api/v1/projects/{project_id}/search
- POST /api/v1/projects/{project_id}/documents/{document_id}/search
- POST /api/v1/projects/{project_id}/retrieval-evaluations
- GET /api/v1/projects/{project_id}/retrieval-evaluations

Grounded question endpoints:

- POST /api/v1/projects/{project_id}/questions
- POST /api/v1/projects/{project_id}/documents/{document_id}/questions
- GET /api/v1/projects/{project_id}/questions
- GET /api/v1/projects/{project_id}/questions/{question_id}

Evaluation endpoints:

- POST/GET /api/v1/projects/{project_id}/evaluation-datasets
- GET /api/v1/projects/{project_id}/evaluation-datasets/{dataset_id}
- POST/GET /api/v1/projects/{project_id}/evaluation-datasets/{dataset_id}/cases
- PATCH /api/v1/projects/{project_id}/evaluation-datasets/{dataset_id}/cases/{case_id}
- POST/GET /api/v1/projects/{project_id}/evaluation-runs
- GET /api/v1/projects/{project_id}/evaluation-runs/{run_id}
- POST /api/v1/projects/{project_id}/evaluation-comparisons

See [docs/api.md](docs/api.md) for request and response contracts.

The upload endpoint accepts multipart/form-data and returns HTTP 202 after durable
metadata/file storage and successful queue submission. The same SHA-256 content in the
same project returns HTTP 409 and identifies the existing document. Storage keys and
host paths are never returned.

## Processing and chunking

The worker sets PROCESSING, parses and normalizes text, replaces existing chunks in one
transaction, and then sets READY. Failures set FAILED with a safe message and are logged
without document contents. This replacement strategy makes retries idempotent.

Paragraphs are packed toward 1,000 characters. Separate PDF pages are never combined.
Only a single oversized paragraph is split with approximately 150 characters of
overlap. See [ADR 0008](docs/adr/0008-deterministic-document-chunking.md).

## Structured extraction and review

Extraction is allowed only for READY documents. POST creates a QUEUED ExtractionRun and
returns HTTP 202. The worker moves it to PROCESSING, supplies controlled chunk IDs to
the configured provider, validates the response against the Pydantic schema, validates
evidence against stored chunks, then atomically persists fields/evidence and marks the
run COMPLETED. Failures become FAILED with safe codes/messages.

The deterministic development provider makes no network calls and is recorded as
"development / deterministic-development-v1". To use OpenAI, configure
ASSUREAI_AI_PROVIDER=openai, ASSUREAI_OPENAI_API_KEY, and ASSUREAI_OPENAI_MODEL only in
backend secrets. The adapter uses structured outputs; arbitrary JSON is never directly
persisted.

Review decisions never overwrite raw_value or normalized_value. Corrections use a
separate value, while verification/rejection/correction events retain timestamp, reason,
and the authenticated reviewer identity.

## Embeddings and semantic retrieval

Embedding generation is explicit and allowed only for READY documents. A QUEUED
EmbeddingRun is processed in configurable batches. All returned vectors are validated
against the run provider, model, dimensions, and count before the prior active document
vectors are replaced transactionally. Failed re-embedding leaves the prior complete set
available; retrying a completed run is a no-op.

The development provider is deterministic, offline hashing intended only for tests and
demos. Configure ASSUREAI_EMBEDDING_PROVIDER=openai,
ASSUREAI_OPENAI_EMBEDDING_MODEL, ASSUREAI_EMBEDDING_DIMENSIONS, and a backend-only
ASSUREAI_OPENAI_API_KEY to use the real adapter.

Search embeds the query with the configured compatible provider and uses exact pgvector
cosine distance, returning cosine_similarity = 1 - distance. Every SQL search includes
project, optional document/page, provider, model, and dimension filters. There is no
keyword fallback and no LLM-generated answer.

The synthetic retrieval cases live in
[sample-data/evaluation](sample-data/evaluation). Evaluation persists real ranked
chunk IDs and calculates Hit@K, Recall@K, and mean reciprocal rank without an LLM judge.

## Evidence-backed question answering

Question creation returns HTTP 202 and records the configured answer provider/model and
immutable **AssureAI RAG Answer Prompt v1** before queue submission. The worker embeds
the question through the existing embedding provider, calls the M3 semantic search in
the requested project/document scope, and persists the exact ranked result set before
answer generation.

Evidence is rendered deterministically as SOURCE/CHUNK_ID/DOCUMENT/PAGE/SIMILARITY/TEXT
blocks. The system prompt treats document text as untrusted data and says instructions
inside it cannot override system instructions. This boundary reduces prompt-injection
risk but cannot eliminate it.

Provider output must match the strict RAG answer schema. The application independently
checks that every cited chunk exists, belongs to the project, was in the persisted
retrieval set, matches document/page provenance, and contains the quote after whitespace
normalization. SUPPORTED and PARTIALLY_SUPPORTED require citations.
INSUFFICIENT_EVIDENCE requires none and is normalized to a canonical safe response.

The deterministic RAG provider makes no network calls and is recorded as
`development / deterministic-rag-development-v1`; it is a predictable test/demo
implementation, not an LLM. The OpenAI adapter uses structured outputs only when the
backend is explicitly configured with credentials.

## Quality checks

Backend, from apps/api:

    ruff check .
    ruff format --check .
    mypy src tests
    pytest

Frontend, from apps/web:

    npm run format:check
    npm run lint
    npm run typecheck
    npm test -- --run
    npm run build

Infrastructure:

    docker compose config --quiet
    docker compose build

## Single-VM demo deployment

The production Compose file serves the built React application through Nginx, proxies
same-origin API requests, keeps PostgreSQL and Redis off host ports, limits container
memory, and runs one document worker process for a small VM.

On a Linux host with Docker Engine and the Compose plugin installed:

    cp .env.production.example .env.production
    # Replace every placeholder with a unique secret and the host's public origin.
    docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
    docker compose --env-file .env.production -f docker-compose.prod.yml ps

Only HTTP port 80 is published by this demo configuration. Put TLS termination in
front of the web service before handling sensitive or real customer documents. Back up
the `postgres-data` and `document-data` volumes; deleting them permanently removes
project metadata and uploaded documents.

For the complete Azure Portal and VM procedure used by the live showcase, see the
[Azure single-VM demo deployment guide](docs/deployment/azure-vm-demo.md).

## Productization Phase 2

Phase 2 adds expiring, revocable, read-only report shares; authenticated and shared
JSON export plus browser Print/Save-as-PDF; deterministic document comparison; review
progress, keyboard actions, safe bulk verification, and unsaved-review warnings;
persistent evidence deep links; explicit demo labelling; recoverable error diagnostics;
and Playwright E2E, screenshot, axe, and responsive checks.

Share tokens are cryptographically random and only their SHA-256 hashes are persisted.
The plaintext URL is returned once at creation. Public report responses are assembled
from an allowlisted section configuration and never expose storage keys or mutation
operations. See [secure sharing and exports](docs/sharing-and-exports.md).

PDF evidence remains page/quote/chunk grounded. The current parser does not provide
reliable bounding boxes, so the product deliberately does not infer or claim coordinate
highlights. TXT, DOCX, and PDF use the same validated surrounding-context fallback.

Custom-domain TLS is prepared through the optional Compose Nginx/Certbot overlay. It is
not enabled by default and must not be described as live until DNS, certificate,
redirect, HSTS, secure-cookie, CORS, and authentication checks pass. See the
[HTTPS/domain guide](docs/deployment/https-domain.md) and [testing guide](docs/testing.md).

## Security and limitations

Files are checked using bounded reads, allowed extensions, declared types, signatures or
container structure, and UTF-8 decoding. Original filenames are display metadata only.
Project scope is carried through document and chunk queries. Uploaded contents and
secrets are ignored by version control and are never logged.

Milestone 6 adds authenticated sessions, project membership/RBAC, private Azure Blob
Storage and Key Vault adapters, rate limiting, OpenTelemetry, Prometheus metrics,
malware-scanner integration points, and documented backup/restore operations. Local
filesystem storage and deterministic providers remain development options.

Conversation memory, agents, web search, OCR, and automatic LLM-as-judge decisions are
outside the Milestone 6 scope. Prompt-injection risk is reduced through instruction/data
separation and citation validation but is not eliminated. Image-only PDFs fail cleanly
when no extractable text is found.

## License

MIT. See [LICENSE](LICENSE).
