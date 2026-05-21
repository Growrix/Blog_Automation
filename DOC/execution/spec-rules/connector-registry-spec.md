# Connector Registry Spec

## Purpose
Define the canonical registry contract for multi-client site connectors in `BLOG-AUTOMATION/`.

## Goal
Allow one central BLOG-AUTOMATION service to target many separate client sites without embedding automation runtime code into the client repositories.

## Registry Responsibility
The connector registry is the single source of truth for:
- which client sites are onboarded
- which CMS adapter each site uses
- which publish mode each site uses
- which credentials and secrets are required per site
- which revalidation or publish callbacks must run after publish
- which editorial and approval rules apply per site

## Non-Goals
- storing raw secrets in versioned docs
- replacing CMS schemas inside client repos
- replacing n8n workflow definitions
- storing transient workflow run data

## Required Connector Fields
Each connector entry must define at minimum:
- `connector_id`
- `site_slug`
- `client_name`
- `status`
- `target_cms`
- `publish_mode`
- `content_type_map`
- `credentials_ref`
- `revalidation`
- `editorial_policy`
- `quality_profile`

## Canonical Connector Shape
```json
{
  "connector_id": "growrixos",
  "site_slug": "growrixos",
  "client_name": "Growrixos",
  "status": "draft",
  "target_cms": "sanity",
  "publish_mode": "draft_with_human_media_review",
  "content_type_map": {
    "post": {
      "document_type": "blogPost",
      "required_fields": [
        "title",
        "slug",
        "excerpt",
        "publishedAt",
        "categoryRef",
        "authorRef",
        "body"
      ]
    }
  },
  "credentials_ref": {
    "cms_env": ["SANITY_PROJECT_ID", "SANITY_DATASET", "SANITY_API_TOKEN"],
    "revalidate_env": ["REVALIDATE_SECRET"]
  },
  "revalidation": {
    "mode": "http_callback",
    "url_env": "CLIENT_REVALIDATE_URL",
    "secret_env": "REVALIDATE_SECRET",
    "document_type_param": "blogPost"
  },
  "editorial_policy": {
    "requires_human_approval": true,
    "requires_manual_media_review": true
  },
  "quality_profile": {
    "niche": "agency_marketing",
    "risk_level": "standard"
  }
}
```

## Status Values
Allowed connector status values:
- `draft`
- `active`
- `paused`
- `disabled`

Rules:
- `draft` connectors are not publishable targets for production workflows
- `active` connectors may receive scheduled and approved workflow runs
- `paused` connectors keep config but must not receive new publish jobs
- `disabled` connectors are retained only for audit or historical reasons

## Publish Modes
Allowed publish modes:
- `draft_only`
- `draft_with_human_media_review`
- `scheduled_publish_after_approval`
- `auto_publish_low_risk`

Default for first-time client onboarding:
- `draft_with_human_media_review`

## Credential Rules
- secrets must never be hardcoded in connector docs or registry entries
- connectors may reference env var names, vault paths, or secret keys only
- every connector must explicitly list required secrets before activation
- missing required secrets force connector status to remain `draft` or `paused`

## Revalidation Rules
- each connector must define whether post-publish invalidation is required
- HTTP callback revalidation must be idempotent and retry-safe
- revalidation failures must be recorded separately from CMS write failures
- revalidation retries must be bounded

## Editorial Policy Rules
Each connector must define:
- approval requirement
- media handling requirement
- category mapping strategy
- author mapping strategy
- niche risk profile
- optional no-index defaults or canonical rules

## Quality Profile Rules
A quality profile should define:
- niche or content family
- risk level
- citation strictness
- duplicate threshold policy
- auto-publish eligibility

## Registry Storage Rule
The connector registry must live inside `BLOG-AUTOMATION/`.

It must not depend on files stored in client-site repos as its source of truth.

## Activation Checklist
A connector is activation-ready only when:
- required env vars are enumerated
- CMS document type mapping is explicit
- publish mode is explicit
- revalidation rule is explicit
- editorial policy is explicit
- a human-approved onboarding record exists

## Failure Modes
- `CONNECTOR_ID_MISSING`
- `CONNECTOR_CMS_UNSUPPORTED`
- `CONNECTOR_PUBLISH_MODE_INVALID`
- `CONNECTOR_SECRET_REFERENCE_MISSING`
- `CONNECTOR_REVALIDATION_UNDEFINED`
- `CONNECTOR_EDITORIAL_POLICY_UNDEFINED`
