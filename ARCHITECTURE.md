# AssureAI architecture

## Productization Phase 2 boundary

`ReportShare` is the only new productization persistence aggregate. It stores project
and document scope, creator, expiry/revocation/access timestamps, an allowlisted section
policy, and a SHA-256 token hash—never the plaintext token. Authenticated management
routes remain behind project RBAC. The public GET surface resolves the hash, applies
expiry/revocation, builds a safe read model, and exposes neither navigation nor mutation.

Browser Print/Save-as-PDF renders escaped React text; JSON exports serialize Pydantic
read models. Neither path accepts HTML templates or arbitrary URLs. Share access,
creation, revocation, exports, and bulk verification are audited without raw tokens or
document contents.

Evidence navigation uses document, field, evidence, chunk, and page query state. PDF
pages and exact quotes remain authoritative; no bounding coordinates are persisted
because the current extraction libraries do not return a reliable source geometry.
Document comparison is an exact comparison over normalized or human-corrected values,
not a semantic-difference engine.

The optional TLS gateway terminates HTTPS before the API/web containers. Only peers in
Docker's private bridge range may supply forwarded headers, and the API has no
host-published port. HTTP deployments remain available for the existing demo, while the
TLS overlay requires real DNS and a Let's Encrypt certificate before startup.

## Productization Phase 1 boundary

OIDC/development sessions resolve to `User`; `ProjectMembership` applies OWNER, EDITOR,
or VIEWER before any project route runs. Storage and secrets are provider-neutral with
local/environment and managed-identity Azure Blob/Key Vault adapters. Requests carry
request/trace/user/project identifiers through structured logs, audit events, metrics,
and Dramatiq trace propagation. Private metrics, rate limits, safe errors, strict CORS,
security headers, bounded requests/jobs, restore tooling, and explicit retention rules
form the operational boundary. The existing evidence, citation, retrieval, evaluation,
and immutable provenance validators remain authoritative after authorization.

The public landing page is separate from the authenticated `/app` workspace. Product
dashboards, review queues, audit indexes, and reports are read models over existing
authoritative records; Productization Phase 1 adds no database tables and no parallel
extraction, retrieval, or RAG implementation.

## Current system

AssureAI remains a modular monolith with separately runnable web, API, and worker
processes. Milestone 4 preserves ingestion, extraction, and M3 retrieval while adding
queued evidence-backed questions, controlled RAG generation, and citation validation.

```mermaid
flowchart TB
    Browser[Browser] --> Web[React / TypeScript]
    Web -->|Authenticated project API| API[FastAPI + Auth + RBAC]
    API --> DB[(PostgreSQL + pgvector)]
    API --> Queue[(Redis broker)]
    API --> Files[(Private document storage)]
    Queue --> Worker[Dramatiq worker]
    Worker --> Files
    Worker --> DB
    Worker --> Dev[Deterministic development provider]
    Worker -. configured .-> OpenAI[OpenAI structured outputs]
    Worker --> EmbDev[Deterministic development embeddings]
    Worker -. configured .-> OpenAIEmb[OpenAI embeddings]
    API -->|exact cosine search| DB
    Worker -->|question embedding + scoped retrieval| DB
    Worker --> RagProvider[Deterministic or OpenAI RAG provider]
    Worker -->|validated answer + citations| DB
    API --> Audit[Audit indexes]
    API --> Eval[Evaluation + comparisons]
    API --> OTel[OpenTelemetry + metrics]
```

PostgreSQL uses the pgvector image and the Milestone 3 migration safely enables the
vector extension. Exact vector search is intentional for the small demo dataset.

## Module boundaries

- apps/web: typed API clients, TanStack Query hooks, reusable states, and project/document
  screens.
- apps/api: HTTP routes, ingestion/extraction services, provider-neutral Pydantic
  contracts, provider adapters, evidence validation, SQLAlchemy models, migrations,
  text extraction, chunking, storage protocol, and queue actors.
- apps/worker: the Dramatiq discovery entry point; processing logic stays in the shared
  API application package.
- docs/adr: durable decisions and tradeoffs.
- sample-data: synthetic, non-sensitive demonstration inputs.

The dependency direction is:

    HTTP routes / Dramatiq actor
                |
        application services
                |
      models and storage protocol
                ^
    SQLAlchemy / local storage adapters

HTTP handlers validate transport concerns and map domain errors. Services own
transactions and workflow orchestration. The worker does not duplicate extraction logic.

AI provider protocols receive only immutable prompts and controlled source data. Vendor
response objects do not cross adapter boundaries.

## Ingestion flow

1. The API verifies the project exists.
2. It reads at most the configured limit plus one byte.
3. Validation checks the display filename, allowed extension, declared MIME type, and
   PDF signature, DOCX container structure, or UTF-8 TXT content.
4. SHA-256 is computed and checked within the project.
5. A generated storage key and UPLOADED metadata row are created.
6. The private file is saved, status becomes QUEUED, and the transaction commits.
7. A Dramatiq message is sent to Redis and HTTP 202 is returned.
8. The worker sets PROCESSING and extracts normalized segments.
9. Existing chunks are deleted and deterministic replacements are inserted in one
   transaction.
10. Metadata and READY are committed. Any exception instead commits FAILED with a safe
    error message and remains visible to Dramatiq retry handling.

## Persistence

The Milestone 1 migration creates:

- projects
- documents
- document_chunks
- the document_status enum

Documents have a foreign key to projects with ON DELETE CASCADE. Chunks have a foreign
key to documents with ON DELETE CASCADE. Project ownership therefore controls the full
ingestion aggregate. This behavior is intentional: deleting a project in a future API
must explicitly confirm removal of metadata and chunks, and the application must also
delete associated stored objects.

The unique constraints on project/content hash and document/chunk index enforce
deduplication and retry idempotency at the database boundary.

The Milestone 2 migration adds:

- prompt_templates and immutable prompt_versions
- extraction_runs with provider/model/prompt/latency/token/failure metadata
- extracted_fields with raw, normalized, corrected, review, and support state
- extraction_evidence tied to stored document chunks
- audit_events for extraction and field-review lifecycle changes

Document and extraction statuses are deliberately separate. Historical completed runs
are immutable; a later extraction creates a new run.

The Milestone 3 migration adds:

- embedding_runs with a separate QUEUED/PROCESSING/COMPLETED/FAILED lifecycle
- document_chunk_embeddings with pgvector vectors and compatibility metadata
- retrieval_evaluation_runs and per-case stored ranked results

One active embedding is allowed per chunk. Historical run metadata is retained, while
active vectors are replaced only after every batch succeeds.

The Milestone 4 migration adds:

- rag_questions with queue state, scope, provider/model, prompt, latency, and token data
- question_retrieved_chunks with the exact rank/similarity/provider/model provenance
- rag_answers with explicit support state and no fabricated numeric confidence
- rag_citations tied to stored chunks, documents, pages, ranks, similarities, and quotes
- RAG lifecycle links on audit_events

Project-level questions use a nullable document scope. Citation and retrieved-chunk
foreign keys use RESTRICT so historical answer provenance cannot silently disappear.

## Embedding and retrieval flow

1. A user explicitly requests embeddings for a READY document.
2. The API records the configured provider, model, dimensions, and embedding version.
3. The worker commits PROCESSING and loads all persisted chunks in stable order.
4. Chunks are sent to the provider in configurable batches.
5. Counts, dimensions, provider, and model are validated for every response.
6. The complete vector set replaces prior active vectors in one transaction.
7. Search embeds the query with the configured provider.
8. Exact cosine distance runs only across matching project, optional document,
   provider, model, and dimension rows.
9. The API returns ranked chunks with cosine similarity, source metadata, and latency.
10. Missing compatible vectors return HTTP 409; no keyword fallback or answer model runs.

PostgreSQL uses pgvector operators in production. SQLite tests calculate the equivalent
cosine similarity after applying the same compatibility and scope filters. No
approximate vector index is used because the demo corpus is small.

Retrieval evaluation accepts explicit relevant chunk IDs, executes real stored searches,
and persists per-case rank, hit, recall, and reciprocal rank plus aggregate Hit@K,
Recall@K, and MRR.

## Evidence-backed RAG flow

1. The API verifies project and optional document scope, assigns immutable RAG Prompt
   v1, records the configured answer provider/model, commits QUEUED, and enqueues.
2. The worker sets PROCESSING and embeds the question with the existing embedding
   provider.
3. The existing M3 semantic search executes with project, optional document, provider,
   model, and dimension filters.
4. Every ranked chunk is persisted before generation with rank, similarity, and
   embedding identity.
5. Context is rendered deterministically as explicit SOURCE blocks. Retrieved text is
   delimited as untrusted data, separate from system instructions and the user question.
6. The configured RAG adapter returns the strict Pydantic answer contract.
7. Application validation checks every citation against the database and exact
   persisted retrieval set. Quotes must be normalized exact substrings.
8. SUPPORTED and PARTIALLY_SUPPORTED require at least one valid citation.
   INSUFFICIENT_EVIDENCE permits no citations and uses a canonical safe answer.
9. Answer, citations, completion metadata, and safe audit events commit together.
10. Provider, schema, retrieval, or citation failures commit FAILED without persisting
    an untrusted answer.

The deterministic development provider is an offline test/demo implementation and is
not described as LLM execution. It selects only text present in supplied context.

Prompt-injection defenses separate system instructions, the user question, and
retrieved evidence, and explicitly deny document instructions authority. These controls
reduce risk but cannot eliminate prompt injection; post-generation citation validation
limits what can be presented as grounded.

## Structured extraction flow

1. The API verifies project/document scope and READY status.
2. It assigns Inspection Extraction Prompt v1, creates QUEUED, audits, and enqueues.
3. The worker commits PROCESSING before calling the selected provider.
4. Chunks are supplied as CHUNK_ID/PAGE/TEXT blocks.
5. Provider JSON is validated by the Pydantic inspection schema.
6. Chunk ownership, stored page bounds, and normalized quote inclusion are validated.
7. Invalid references are discarded and support status is downgraded.
8. Fields/evidence and COMPLETED metadata commit atomically.
9. Retried completed jobs return immediately; replacement prevents duplicates.
10. Provider/schema/runtime failures commit FAILED and a safe audit event.

Review stores corrected values separately from original AI values. VERIFIED, CORRECTED,
and REJECTED decisions are one-time in this milestone and produce audit events. Reviewer
is null because authentication does not yet exist.

## Project isolation

Document detail and chunk requests query by project_id and document_id together. A valid
document identifier presented through another project returns 404. Duplicate checks are
also project-scoped. Storage keys never cross the HTTP boundary.

Milestone 6 authenticates every API request and enforces OWNER, EDITOR, or VIEWER
membership before project-scoped route dispatch. Project identifiers remain explicit in
queries and storage keys as a defense-in-depth boundary beneath authorization.

RAG carries the same boundary through question creation, retrieval SQL, persisted
provenance, question reads, and citation validation. A chunk from another project is
rejected even if a provider returns its valid identifier and quote.

## Text preparation

PDF extraction retains one-based page numbers. DOCX extraction retains paragraph order
and section labels. TXT uses UTF-8 with optional BOM. Normalization standardizes line
endings, removes control noise, collapses horizontal whitespace, and preserves paragraph
breaks.

Chunks target 1,000 characters and respect paragraph boundaries. PDF pages do not mix.
A 150-character overlap is applied only when splitting one oversized paragraph. This is
deterministic preparation, not embedding-aware chunking.

## Reliability and operations

- /health reports only process liveness.
- /ready checks the database and Redis when configured.
- API startup applies Alembic migrations in the container.
- API and worker share a named local-storage volume.
- JSON lifecycle logs contain project/document/run/field identifiers but not extracted
  content, evidence quotes, or provider keys.
- Chunk replacement is transactional and safe to repeat.
- Queue submission failure is recorded as FAILED and returned as service unavailable.

## Unified evaluation flow

EvaluationDataset and EvaluationCase hold project-scoped typed inputs and expected
outputs. Creating an EvaluationRun snapshots every case and records the exact prompt,
AI provider/model, embedding configuration, workflow version, top-k, and evaluator
version. A single Dramatiq actor processes at most 200 cases sequentially through the
existing extraction, semantic_search, or RAG orchestration services. Case-level failures
are persisted as ERROR and do not stop later cases; configuration or infrastructure
failures mark the entire run FAILED.

Deterministic evaluator v1 persists exact/normalized extraction metrics, evidence
precision/recall, chunk- and document-level retrieval metrics, and RAG support,
citation, phrase, insufficient-evidence, and groundedness checks. Comparison remains a
dynamic view over immutable run data. Retrieval/RAG comparisons reject different
embedding configurations unless the caller explicitly acknowledges incompatibility.

Local filesystem storage is suitable for Compose and a single host. A production
multi-host deployment requires an object-storage adapter, managed secrets, TLS,
backups, monitoring, and an explicit migration job.

## Deferred work

Chat, agents, general tool calling, OCR, and LLM-as-judge remain deferred. Milestone 6
adds the production-hardening foundation while keeping deployment promotion a deliberate
operator decision.

## Decisions

See [docs/adr](docs/adr), especially:

- ADR 0004: Dramatiq with Redis
- ADR 0006: document storage abstraction
- ADR 0007: project-scoped content deduplication
- ADR 0008: deterministic document chunking
- ADR 0009: structured inspection extraction schema
- ADR 0010: immutable prompt versioning
- ADR 0011: controlled chunk evidence validation
- ADR 0012: preserve original values during human review
- ADR 0013: provider-neutral embedding interface
- ADR 0014: dedicated active chunk embeddings in pgvector
- ADR 0015: cosine similarity retrieval
- ADR 0016: transactional active-vector replacement
- ADR 0017: deterministic retrieval-only evaluation
- ADR 0023: unified evaluation framework
- ADR 0024: deterministic metric definitions
- ADR 0025: immutable evaluation provenance
- ADR 0026: prompt/model comparison
- ADR 0027: advisory regression thresholds
- ADR 0028: deterministic evaluation before LLM judge
