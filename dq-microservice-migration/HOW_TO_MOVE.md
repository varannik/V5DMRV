# How to move this pack into another repository

## 1. Copy the folder

```bash
# From this workspace
cp -R dq-microservice-migration /path/to/your-repo/docs/dq-microservice-migration
```

Or add as a git subtree / submodule if you want upstream sync later. For most teams, a **vendored copy** plus periodic OpenAPI refresh is enough.

## 2. Wire the host README

Add to your repo `README.md`:

```markdown
## Data Quality (DataSentinel)

Integration source of truth: [docs/dq-microservice-migration/](./docs/dq-microservice-migration/)
```

## 3. Protect ownership

```
# CODEOWNERS example
/docs/dq-microservice-migration/  @your-org/platform-or-dq-owners
```

## 4. Use the contract in CI

- Import `docs/dq-microservice-migration/03-api-contract/openapi/datasentinel-platform-api.openapi.json`
- Generate clients or run spectral/openapi-diff against staging `/openapi.json`

## 5. Implement

Follow [`04-integration/CHECKLIST.md`](./04-integration/CHECKLIST.md) and the migration path that matches you under [`06-migration/`](./06-migration/).

## 6. Keep in sync

When Platform API changes:

1. Replace the OpenAPI JSON  
2. Bump contract version in `03-api-contract/README.md`  
3. Re-run codegen / fix compile errors  
4. Update feature docs only if product surfaces changed  

Do **not** edit engine internals in the host repo — open a change against the platform monorepo instead.
