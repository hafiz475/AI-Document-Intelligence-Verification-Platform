# Secure report sharing and exports

## Create and manage a link

Open an authenticated document report as an OWNER or EDITOR. Choose 1, 7, or 30 days
and select the included sections. Defaults include metadata, verified/corrected fields,
and evidence; rejected fields, reviewer history, Q&A/citations, and evaluations are
off. Copy the returned URL immediately. It is not available from share history later.

History is bounded to 25 rows in the UI and shows ACTIVE, EXPIRED, or REVOKED, expiry,
and last access. Revocation requires confirmation and is immediate. VIEWER users may
read authenticated reports but cannot create or revoke shares.

## Security contract

- The 32-byte URL-safe token is returned once; only its SHA-256 hash is stored.
- Invalid, expired, and revoked links are intentionally indistinguishable.
- Public paths permit GET/HEAD only and expose no review, question, evaluation,
  deletion, project-navigation, or raw-document operation.
- The server filters every response from the persisted section policy. Hiding a section
  in the browser is not a security boundary.
- Document text is escaped by React and JSON serialization; no arbitrary URL fetching or
  server-side document HTML rendering occurs.
- Access is bearer-based. Anyone holding an active URL can read its selected content.

## Export

Authenticated and shared reports offer **Print / Save as PDF** and JSON. The JSON route
uses the same RBAC or share policy as the visible report and emits an audited
`report.exported` event. Reports distinguish AI-generated, human-verified,
human-corrected, and rejected fields; corrected values retain the original AI value.

The browser PDF includes the AssureAI header, visible metadata, extraction provenance,
review status, evidence, optional Q&A/citations/evaluations, and generation time. Browser
print engines can vary, so it is not a byte-for-byte server artifact.

## Evidence limitation

PDF evidence is linked by one-based page number, exact validated quote, and source chunk.
The parser does not expose trustworthy bounding boxes. AssureAI therefore does not infer
coordinates from substring positions or claim overlay highlighting.
