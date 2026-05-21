# BLOG-AUTOMATION Multi-Client Operating Model

## Purpose
Define how BLOG-AUTOMATION is reused across many client sites without embedding automation runtime code into each client repository.

## Canonical Model
BLOG-AUTOMATION is operated as a central reusable service.

It owns:
- workflow orchestration
- keyword, brief, draft, SEO, and quality stages
- workflow durability and audit logs
- CMS adapter execution
- publish and refresh decisions

Client sites own:
- frontend rendering
- their own repository, runtime, and deployment
- their own CMS project or content database
- their own cache invalidation endpoint
- their own brand, editorial rules, media, and approval policy

## Reuse Boundary
The reusable boundary is not source-code inclusion into the client site.

The reusable boundary is:
- BLOG-AUTOMATION API
- workflow contracts
- adapter contracts
- per-site connector configuration
- per-site publish credentials and routing rules

## Default Topology
```text
central BLOG-AUTOMATION service
-> per-site connector registry
-> site-specific CMS adapter execution
-> site-specific cache invalidation or publish callback
-> client site renders published content normally
```

## Connector Concept
Each client site gets a connector profile.

A connector profile defines:
- connector id
- site slug
- client name
- target CMS type
- credentials source
- document type mapping
- required field mapping
- author/category/reference strategy
- media handling policy
- publish mode
- revalidation endpoint and auth
- analytics identity mapping
- quality or niche-specific approval rules

## Connector Responsibilities
A connector is responsible for translating the generic BLOG-AUTOMATION output into the client site's publish contract.

Examples:
- map generic post payload into Sanity `blogPost`
- map generic categories into client-specific category references
- decide whether publication creates a draft, schedules a future publish, or publishes immediately
- trigger the client site's revalidation endpoint after publish succeeds

## What Must Stay Outside Client Repos
Do not put these inside every client site by default:
- keyword engine runtime
- draft generation runtime
- quality gate engine
- n8n workflow internals
- workflow state store
- provider API orchestration

Those stay in BLOG-AUTOMATION.

## When Per-Client Deployment Is Allowed
Per-client BLOG-AUTOMATION deployment is allowed when needed for:
- stronger credential isolation
- client-owned infrastructure requirements
- regulated or higher-risk content niches
- custom connectors that should not live in the shared fleet
- contractual separation for enterprise clients

Even then, the deployment remains a separate automation project or service. It should still not be merged into the client site's application repo unless an explicit exception is approved.

## Default Publish Modes
Supported connector publish modes:
- `draft_only`
- `draft_with_human_media_review`
- `scheduled_publish_after_approval`
- `auto_publish_low_risk`

Default recommendation for new clients:
- start with `draft_with_human_media_review`

## Multi-Client Operations Rules
- each client gets unique API credentials, CMS credentials, and revalidation secrets
- workflow runs must always be attributable to one connector id and one target site
- failures must be isolated per connector and must not block the entire fleet
- analytics and refresh evaluations must stay site-scoped
- content governance rules may differ per site and must not be hardcoded globally

## Delivery Model
For agency delivery:
- deliver the client site as its own separate project
- deliver BLOG-AUTOMATION as a reusable automation product/service
- wire the client site to BLOG-AUTOMATION through a connector onboarding step

This keeps the factory separate from the product and keeps the product separate from the client site.

## Recommended Next Implementation Slice
To realize this model in code, the next product-facing planning slice should define:
- connector registry contract
- connector configuration schema
- Sanity connector implementation contract
- publish result callback contract
- client onboarding runbook
