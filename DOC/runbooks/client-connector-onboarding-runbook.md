# Client Connector Onboarding Runbook

## Purpose
Describe the standard onboarding flow for adding a new client site to the central BLOG-AUTOMATION service.

## Outcome
At the end of this runbook, the new site should have:
- a connector registry entry
- explicit CMS mapping
- known secrets and callback requirements
- a safe publish mode
- a validated first publish path

## Rules
- onboard the site as a connector, not as embedded runtime code inside the client repo
- do not begin implementation until the required connector inputs are explicit
- if the site requires human-supplied external items, request them in Bangla with exact acquisition steps
- start new sites in the safest valid publish mode unless explicitly approved otherwise

## Standard Onboarding Steps
1. Identify the client site and repository boundary.
2. Identify the target CMS and publish callback surface.
3. Confirm the site's content type and schema contract.
4. Choose the initial connector publish mode.
5. Enumerate required credentials and secrets.
6. Create the connector registry entry.
7. Validate the connector against one sample content contract.
8. Run one first-publish dry path before any production publish.

## Required Inputs Checklist
Every new connector needs:
- client name
- site slug
- target CMS type
- CMS project identifier
- dataset or database target
- write-capable credentials
- revalidation URL
- revalidation secret reference when required
- document type mapping
- category strategy
- author strategy
- publish mode
- media handling rule

## Human Tasks During Onboarding
The human operator is responsible for providing:
- account access or credentials
- production-safe secret placement
- client-specific approval policy
- client-specific media policy
- final sign-off before moving from draft to active connector status

## Bangla External Input Request Template
When something is missing from the user, ask in Bangla with this structure:
- exact item name
- why it is needed
- whether it is secret or safe to paste
- exact site/dashboard path to visit
- what value to copy
- what to do if they do not have access

## Safe Default Decisions
If the site is new and no stricter rule is approved yet:
- target the existing CMS rather than changing the site's architecture
- choose `draft_with_human_media_review`
- keep media manual
- require explicit revalidation contract
- keep site-specific credentials fully isolated from other connectors

## First Validation Pass
Before marking onboarding as ready:
- confirm the connector registry entry exists
- confirm required env vars are listed
- confirm field mapping is explicit
- confirm the target document type exists on the client CMS
- confirm the revalidation path or callback exists
- confirm the first test payload can be mapped without guessing

## Activation Gate
A connector should not move from `draft` to `active` until:
- required secrets are present
- mapping is explicit
- the first sample publish path is validated
- the human approval policy is recorded
- the callback or revalidation behavior is confirmed

## Growrixos First-Connector Path
For Growrixos, the onboarding order should be:
1. confirm Sanity project and dataset
2. confirm write token
3. confirm default author strategy
4. confirm category strategy for automation posts
5. confirm `/api/revalidate` secret
6. register connector as `growrixos`
7. validate one draft-ready blog payload against `blogPost`
8. keep initial mode as `draft_with_human_media_review`
