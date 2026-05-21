# Central Service vs Per-Client Clone Comparison

## Purpose
Compare the possible operating models for BLOG-AUTOMATION and choose the one that best matches the reusable agency product goal.

## Option A: Central Reusable Service with Per-Site Connectors
Definition:
- one shared BLOG-AUTOMATION service
- each client site is integrated through a connector profile
- client sites remain separate repos and deployments

Strengths:
- strongest product reuse
- no source-code lock-in to one client site
- easier to evolve the automation engine once for many clients
- clear separation between factory, product, and delivered client site
- best fit for adapter-based CMS architecture already planned

Risks:
- needs a proper connector registry and client onboarding model
- cross-client credential isolation must be handled carefully
- fleet-level observability becomes important as client count grows

Best for:
- agency productization
- repeatable delivery across many sites
- central operations model

## Option B: Per-Client BLOG-AUTOMATION Clone
Definition:
- clone BLOG-AUTOMATION into a separate automation project per client
- each client gets a dedicated automation deployment
- still separate from the client site repo

Strengths:
- strong isolation per client
- easier to meet client-specific security or compliance requirements
- lower blast radius between clients

Risks:
- weaker reuse at the operations level
- version drift across clients if not governed tightly
- every improvement needs backport or release management across many deployments

Best for:
- enterprise isolation
- special contractual or regulated clients
- exceptions, not default flow

## Option C: Embed BLOG-AUTOMATION Inside Each Client Site Repo
Definition:
- move or copy automation runtime into the client site's repository and runtime

Strengths:
- short-term convenience for one site

Risks:
- destroys product boundary
- creates lock-in to one site codebase
- makes future reuse harder
- couples content operations runtime to frontend deployments
- contradicts the isolated-root design of BLOG-AUTOMATION

Best for:
- not recommended

## Decision
Choose Option A as the default.

Allow Option B only when a client explicitly requires stronger runtime or credential isolation.

Reject Option C as the normal architecture.

## Why This Matches The Canonical BLOG-AUTOMATION Rules
This choice aligns with the existing canonical rules because:
- BLOG-AUTOMATION is already defined as an isolated root
- the system is already API-first
- CMS publishing is already planned through adapter contracts
- n8n is already treated as an orchestrator calling stable application contracts

## Recommendation For Growrixos
Use Growrixos as:
- first connector target
- not the embedded home of the automation runtime

That means:
- keep Growrixos as its own separate website project
- keep BLOG-AUTOMATION as its own separate automation product
- implement a Growrixos connector profile and Sanity publish mapping

## Next Architectural Consequence
If we accept the central-service model, the next implementation planning slice should introduce:
- connector registry
- connector config schema
- connector-specific credential loading
- connector-scoped publish adapter contracts
- connector onboarding checklist
