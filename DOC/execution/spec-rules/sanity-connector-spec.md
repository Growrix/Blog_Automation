# Sanity Connector Spec

## Purpose
Define the implementation contract for client sites that receive BLOG-AUTOMATION publish output through Sanity CMS.

## Scope
This spec governs the connector behavior between BLOG-AUTOMATION and a client-owned Sanity project.

It does not govern:
- client frontend rendering implementation
- Sanity Studio UI customization inside the client repo
- non-Sanity CMS targets

## Required Inputs
A Sanity connector must receive:
- connector registry entry
- site-specific Sanity project id
- dataset
- write-capable token
- target document type mapping
- author/category resolution rules
- publish mode
- revalidation callback contract

## Required Outputs
A Sanity connector must be able to:
- create or update target documents deterministically
- avoid duplicate publish records for the same workflow intent
- preserve source workflow metadata for auditability
- return a stable publish result contract to the automation runtime
- trigger configured revalidation after successful publish-state change

## Core Rules
- the connector must not assume the client repo is checked out locally
- the connector must not modify client frontend code as part of publish flow
- the connector must treat the client Sanity project as the source of truth for published editorial content
- the connector must support draft-first publish modes
- the connector must keep CMS write and revalidation steps separately observable

## Required Connector Inputs
- `SANITY_PROJECT_ID`
- `SANITY_DATASET`
- `SANITY_API_TOKEN`
- target document type
- field mapping definition
- publish mode
- revalidation URL or callback rule
- revalidation secret reference when required

## Minimum Publish Contract
The connector must return at minimum:
```json
{
  "connector_id": "growrixos",
  "target_cms": "sanity",
  "document_type": "blogPost",
  "document_id": "blogPost.example-post",
  "slug": "example-post",
  "publish_state": "draft_created",
  "revalidation_state": "pending",
  "workflow_run_id": "uuid",
  "correlation_id": "uuid"
}
```

## Supported Publish States
- `draft_created`
- `draft_updated`
- `scheduled`
- `published`
- `publish_failed`

## Field Mapping Rules
A Sanity connector must use an explicit site mapping for:
- title
- slug
- excerpt
- body
- published date
- scheduled publish date
- author reference or fallback object
- category reference or fallback label
- tags
- SEO fields
- optional media placeholders

No site-specific field names may be guessed.

## Idempotency Rules
- the same workflow intent must not create duplicate content documents
- repeat execution must resolve target document identity deterministically
- a retry after a successful CMS write but failed revalidation must not duplicate the document

## Metadata Rules
The connector should persist or attach enough metadata to answer:
- which connector published the content
- which workflow run produced the content
- which publish mode was used
- when the content was written
- whether revalidation succeeded

## Revalidation Rules
After a successful publish-state transition that should affect the frontend:
- call the site revalidation callback if configured
- pass the expected document type or path mapping
- handle retry separately from CMS document write retry
- record callback success or failure explicitly

## Media Rules For V1
- media upload is not required for release readiness
- connector may create draft-ready content that still requires human media completion
- if the target schema requires an image before public publish, default recommendation is `draft_with_human_media_review`

## Error Classification
- `SANITY_CONNECTOR_CONFIG_INVALID`
- `SANITY_CONNECTOR_AUTH_FAILED`
- `SANITY_CONNECTOR_MAPPING_INVALID`
- `SANITY_CONNECTOR_DOCUMENT_WRITE_FAILED`
- `SANITY_CONNECTOR_REVALIDATION_FAILED`
- `SANITY_CONNECTOR_UNSUPPORTED_PUBLISH_MODE`

## Growrixos V1 Implication
For Growrixos specifically, the first Sanity connector should target:
- document type `blogPost`
- publish mode `draft_with_human_media_review`
- callback path `/api/revalidate`
- callback document type `blogPost`
