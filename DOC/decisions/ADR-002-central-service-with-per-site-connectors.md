# ADR-002: BLOG-AUTOMATION Runs as a Central Reusable Service with Per-Site Connectors

## Status
Accepted

## Decision
`BLOG-AUTOMATION/` is a reusable product-level automation system, not a client-site code module.

The default operating model is:
- one central BLOG-AUTOMATION service
- one connector profile per client site
- client sites remain separate repos/projects
- publish and refresh flows integrate through external contracts, not source-code embedding

A client connector may target:
- Sanity CMS
- WordPress
- another supported CMS adapter
- site-specific cache invalidation or publish webhooks

## Consequences
- BLOG-AUTOMATION stays independent from the factory workspace and from client-site repos
- new client projects should not copy BLOG-AUTOMATION internals into the site codebase by default
- the reusable boundary is API plus adapter plus connector configuration, not shared runtime source files inside the client app
- Growrixos is treated as the first client connector target, not as the permanent home of the automation runtime
- per-client isolated BLOG-AUTOMATION deployments remain allowed when a client requires stronger isolation, but that is an exception path rather than the default architecture
