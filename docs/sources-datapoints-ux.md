# Sources ↔ Datapoints (Isometric first, Puro-ready)

## Purpose

Certify verification requires **evidence sources** attached to **datapoints**. MinRV Evidence syncs documents to Isometric sources; Monitoring creates datapoints and must pass `source_ids`.

## User flow

1. **Evidence** — upload required docs → **Sync to Isometric** (creates `src_…`).
2. **Monitoring** — open GHG entry → component → **Add input** → select sources → create datapoint with `source_ids`.
3. Entry **Datapoints** / **Sources** tabs show linked provenance; **Edit sources** patches `source_ids`.
4. **Evidence → Library** (`?view=library`) browses project sources and datapoints.
5. **Submissions / Pre-flight** soft-warn when datapoints have empty `source_ids`.

## Multi-registry

| Capability | Isometric | Puro |
|------------|-----------|------|
| `supports.documentSync` | true | false |
| `supports.datapointSourceLink` | true | false |
| Adapter `listEvidenceArtifacts` | Certify sources | stub (empty) |
| Adapter `createMeasuredValue` | Certify datapoints | throws until epic |

Canonical nouns live on `RegistryManifest.terminology` (`evidence`, `measuredValue`). Puro will map evidence-requests / field values later without cloning Certify Sources UI.

## Related

- [registry-submission-vs-ledger.md](./registry-submission-vs-ledger.md)
- Isometric: [Uploading sources](https://docs.isometric.com/api-reference/certify/uploading-sources), [Post Datapoint](https://docs.isometric.com/api-reference/certify/post-datapoint)
