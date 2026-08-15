---
name: Orval codegen pitfalls
description: Constraints when authoring the OpenAPI spec / api-zod codegen in this workspace
---
1. Generated api-zod code targets the zod v4 API while the workspace pins zod 3.x; the codegen pipeline already compensates — do not remove that step from the api-spec codegen script.

2. An operation with BOTH a path param and a query param makes orval export `<OperationId>Params` twice (zod const + TS type), causing TS2308 even with `export type *` barrels.

**How to apply:** when authoring the OpenAPI spec, give an operation either path params or query params, never both.
