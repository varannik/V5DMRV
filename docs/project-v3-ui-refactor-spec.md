# MinRV Project V3 — UI Refactor Specification

**Version 3.0 | Greenfield workspace | Isometric-first | Ledger-style UI**

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Scope & Non-Goals](#2-scope--non-goals)
3. [Version Isolation Strategy](#3-version-isolation-strategy)
4. [Architecture Overview](#4-architecture-overview)
5. [Global Chrome — Registry & Project Context](#5-global-chrome--registry--project-context)
6. [Sidebar Navigation (V3 Tabs)](#6-sidebar-navigation-v3-tabs)
7. [Tab Specifications](#7-tab-specifications)
   - [7a. Project Emissions](#7a-project-emissions)
   - [7b. GHG Entry Data](#7b-ghg-entry-data)
   - [7c. GHG Statements](#7c-ghg-statements)
   - [7d. LCA](#7d-lca)
   - [7e. Submissions](#7e-submissions)
     - [7e.1 VVB Issues — Must Resolve Before Submission](#7e1-vvb-issues--must-resolve-before-submission)
8. [GHG Entry Detail — Nested Tabs](#8-ghg-entry-detail--nested-tabs)
9. [Design System & UI Patterns](#9-design-system--ui-patterns)
10. [Routing & URL Schema](#10-routing--url-schema)
11. [State Management](#11-state-management)
12. [Backend & API Mapping](#12-backend--api-mapping)
13. [Component Architecture](#13-component-architecture)
14. [Reuse from Existing Codebase](#14-reuse-from-existing-codebase)
15. [Implementation Phases](#15-implementation-phases)
16. [Testing & Acceptance Criteria](#16-testing--acceptance-criteria)
17. [Open Questions & Decisions](#17-open-questions--decisions)
18. [File Change Index (Planned)](#18-file-change-index-planned)

---

## 1. Executive Summary

Project V3 is a **new, isolated workspace** for Isometric-linked carbon accounting. It replaces the linear step-wizard DMRV flow with a **tab-based sidebar** modeled after Isometric Certify and the existing MinRV **Ledger Management** UI.

### Goals

| Goal | Description |
|------|-------------|
| **Isolated refactor** | Ship V3 on a dedicated branch/route without modifying `/process` (V1/V2 DMRV wizard) or `/ledger` (credit lifecycle). |
| **Registry parity** | Reuse the **exact** ledger `RegistrySelector` component and styling at the top of every V3 page. |
| **Isometric-only projects** | Project dropdown shows only projects **imported from Isometric** — no create-project UI in V3. |
| **Certify-aligned UX** | Match the attached Isometric screenshots: clean tables, pill badges, date-range pickers, nested detail tabs. |
| **Full data lifecycle** | Cover project emissions → GHG entries → GHG statements → LCA → submissions in one cohesive workspace. |

### Sidebar tabs (final list)

| # | Tab | Route key | Primary data source |
|---|-----|-----------|---------------------|
| 1 | **Project Emissions** | `project-emissions` | Isometric Certify — project emission components |
| 2 | **GHG Entry Data** | `ghg-entries` | Isometric Certify — removals (GHG entries) grouped by date range |
| 3 | **GHG Statements** | `ghg-statements` | Isometric Certify — GHG statements |
| 4 | **LCA** | `lca` | Isometric Certify — LCA settings & net negativity |
| 5 | **Submissions** | `submissions` | Verification submit flow + **VVB issues inbox** (must resolve before resubmit) |

> **Note on duplicate listing:** The original request listed "Project emissions" twice (items a and d). This spec treats **Project Emissions** as a single sidebar entry. If a second "Project emissions" view was intended (e.g. reporting-period emissions inside GHG Statements), that content lives under **GHG Statement detail → Reporting period emissions** tab (see §7c).

---

## 2. Scope & Non-Goals

### In scope

- New route tree under `/v3/*` (or `/certify/*` — see §17)
- New sidebar menu items for V3 workspace only
- Registry selector (copied/reused, not modified)
- Project selector (new, Isometric-imported projects only)
- All five sidebar tabs and GHG entry detail nested tabs
- Wiring to existing backend Isometric proxy endpoints

### Out of scope (explicit non-goals)

| Non-goal | Rationale |
|----------|-----------|
| Modifying `/process` step wizard | Pre-V3 DMRV flow must remain untouched |
| Modifying `/ledger` pages or sidebar | Ledger credit management is stable and separate |
| Creating projects from V3 UI | Projects are created/imported in Isometric or via existing `/process` Project Setup |
| Puro.earth / Verra registry support in V3 | V3 is Isometric-first; registry selector shows Puro as "Coming soon" (same as ledger) |
| Subproject hierarchy in V3 sidebar | V3 operates at **project** level (Isometric project = one selectable row) |
| Rewriting backend Isometric integration | Reuse `isometricCertifyService`, existing routes under `/api/isometric/*` |

---

## 3. Version Isolation Strategy

### Branch & directory layout

```
Frontend/src/app/
├── process/          ← DO NOT MODIFY (V1/V2 DMRV)
├── ledger/           ← DO NOT MODIFY (credit lifecycle)
└── v3/               ← NEW — entire V3 workspace
    ├── layout.tsx
    ├── page.tsx                    → redirect to default tab
    ├── V3Shell.tsx                 → registry + project toolbar + tab outlet
    ├── v3.module.css               → extends ledger design tokens
    ├── components/
    │   ├── ProjectSelector.tsx     → new
    │   ├── V3PageHeader.tsx
    │   ├── V3DataTable.tsx
    │   ├── V3StatusBadge.tsx
    │   ├── V3DateRangePicker.tsx
    │   └── V3EmptyState.tsx
    ├── hooks/
    │   ├── useV3ProjectContext.ts
    │   ├── useIsometricProjects.ts
    │   └── useConnectedRegistries.ts  → re-export from ledger
    ├── types/
    │   └── v3.ts
    ├── project-emissions/
    ├── ghg-entries/
    │   ├── GhgEntriesList.tsx
    │   ├── GhgEntryDetail.tsx
    │   ├── ComponentsTab.tsx
    │   ├── CalculationViewTab.tsx
    │   └── DatapointsTab.tsx
    ├── ghg-statements/
    ├── lca/
    └── submissions/
```

### Sidebar integration

Add a third workspace mode to `AppContext`:

```typescript
workspaceMode: 'dmrv' | 'ledger' | 'v3'
```

The existing `SidebarMenu.tsx` gains a **V3 menu block** that only renders when `workspaceMode === 'v3'`. The DMRV and Ledger menu blocks are unchanged.

Alternatively (cleaner isolation): V3 ships its own `V3Sidebar.tsx` mounted from `v3/layout.tsx`, avoiding any edits to `SidebarMenu.tsx`. **Recommended:** separate layout to guarantee zero regression on V1/V2.

### Feature flag / entry point

- Add sidebar segmented control: `DMRV | Certify (V3) | Ledger` — or a dedicated nav link from dashboard.
- V3 entry requires Isometric registry connection (same guard as ledger).

---

## 4. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Browser — /v3?tab=ghg-entries&registry=isometric&project=<iso-id>      │
├─────────────────────────────────────────────────────────────────────────┤
│  V3Shell                                                                │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │  Toolbar: [Registry ▾]  [Project ▾]     (ledger-style pill bar)  │   │
│  └──────────────────────────────────────────────────────────────────┘   │
│  ┌──────────────┐  ┌───────────────────────────────────────────────┐   │
│  │  V3 Sidebar  │  │  Tab Content (project-scoped)                 │   │
│  │  • Proj Emis │  │  • Tables, wizards, detail views              │   │
│  │  • GHG Entry │  │  • All API calls scoped to selected project   │   │
│  │  • GHG Stmt  │  └───────────────────────────────────────────────┘   │
│  │  • LCA       │                                                       │
│  │  • Submit    │                                                       │
│  └──────────────┘                                                       │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Express Backend — /api/isometric/*  (existing proxy, no V3-specific)   │
│  isometricCertifyService → Isometric Certify API v0                     │
└─────────────────────────────────────────────────────────────────────────┘
```

### Key design decisions

1. **Project context is URL-driven** — `?project=<isometric_project_id>` is the source of truth; localStorage mirrors for API convenience.
2. **Registry selector is read-only for V3** — only Isometric is active (identical to ledger today).
3. **No local project CRUD** — project list = `isometric_project_mapping` rows where `linked_via = 'import'` OR projects with `certify_link_status = 'linked'`.
4. **Date ranges are user-defined views** — GHG Entry Data tab lets users define reporting periods; entries are filtered client-side or via API date params.

---

## 5. Global Chrome — Registry & Project Context

### 5.1 Registry selector (must not change)

Reuse **verbatim** from ledger:

| Asset | Path |
|-------|------|
| Component | `Frontend/src/app/ledger/components/RegistrySelector.tsx` |
| Styles | `Frontend/src/app/ledger/ledger.module.css` (`.registryToolbar`, `.registrySelect`, etc.) |
| Types | `Frontend/src/app/ledger/types/normalizedCredit.ts` |
| Connection hook | `Frontend/src/app/ledger/hooks/useConnectedRegistries.ts` |

**Implementation:** Import `RegistrySelector` into `V3Shell.tsx`. Do not fork or restyle. The pill toolbar with orange accent, globe icon, and "Coming soon" Puro tag must match ledger pixel-for-pixel.

```tsx
// V3Shell.tsx — toolbar composition
<div className={styles.contextToolbar}>
  <RegistrySelector
    value="isometric"
    loading={registryLoading}
    onChange={handleRegistryChange}  // no-op except isometric
  />
  <ProjectSelector
    value={activeProjectId}
    loading={projectsLoading}
    projects={importedProjects}
    onChange={handleProjectChange}
  />
</div>
```

### 5.2 Project selector (new)

Placed **immediately to the right** of the registry selector in the same toolbar row.

| Requirement | Detail |
|-------------|--------|
| Data source | Projects linked via Isometric import (`getIsometricProjectMappings` + `getIsometricCertifyProjects`) |
| Display field | Isometric project name (fallback: local `projects.name`) |
| Value | `isometric_project_id` (Certify ID, e.g. used in all Certify API calls) |
| Empty state | "No imported projects — import a project in DMRV Setup" with link to `/process` |
| Disabled actions | No "+ Create project", no "Import" button in V3 |
| Persistence | URL param `project` + `localStorage.isometricProjectId` |

**Visual spec:** Mirror registry selector styling — same pill height (28px), label prefix "Project", chevron suffix, orange border on focus.

```tsx
interface ProjectSelectorProps {
  value: string | null;
  loading?: boolean;
  projects: ImportedProject[];
  onChange: (isometricProjectId: string) => void;
}

interface ImportedProject {
  isometricProjectId: string;
  name: string;
  status?: string;
  localProjectId?: string;
  pathway?: string;
}
```

**Fetch logic:**

```typescript
// 1. GET /api/isometric/projects/mappings  → local ↔ isometric map
// 2. GET /api/isometric/certify/projects  → enrich with live Isometric metadata
// 3. Filter: only mappings where isometric_project_id is present
// 4. Sort alphabetically by name
```

### 5.3 Connection guard

If Isometric is not connected, show the same alert pattern as `LedgerShell`:

> "Isometric not connected — Connect Isometric in DMRV → Registry Selection (Step 0) to manage Certify data here."

With CTA button → `/process`.

If connected but no imported projects, show inline empty state in content area (not a blocking alert).

---

## 6. Sidebar Navigation (V3 Tabs)

Replace the V1/V2 Isometric step menu with these five items:

| Key | Label | Icon (Ant Design) | Description |
|-----|-------|-------------------|-------------|
| `project-emissions` | Project Emissions | `ThunderboltOutlined` | Establishment & end-of-life emissions |
| `ghg-entries` | GHG Entry Data | `DatabaseOutlined` | Removals / GHG entries by date range |
| `ghg-statements` | GHG Statements | `FileTextOutlined` | Statement periods, draft/submit workflow |
| `lca` | LCA | `ExperimentOutlined` | Life cycle assessment settings |
| `submissions` | Submissions | `SendOutlined` | Submit workflow, lifecycle progress, **VVB issues to resolve** |

**Behavior:**

- Clicking a tab updates URL: `/v3?tab=<key>&registry=isometric&project=<id>`
- Active tab: bold label + left accent bar (match ledger sidebar active state)
- All tabs require a selected project; if none, show centered prompt: "Select a project to continue"

---

## 7. Tab Specifications

### 7a. Project Emissions

**Reference screenshot:** Area-based emissions card, total amount summary, "+ Add" button.

#### Page structure

```
┌─────────────────────────────────────────────────────────────────┐
│  Project emissions                          [Total: 0.040 tCO₂e]│
│  Add emissions from establishment and end-of-life phases.       │
├─────────────────────────────────────────────────────────────────┤
│  ┌─ Description (left) ─────────┐  ┌─ Emission cards (right) ─┐│
│  │ GHGs from project             │  │ Area-based emissions     ││
│  │ establishment and end-of-life.│  │              0.040 tCO₂e ││
│  │ Provide datapoint values and  │  ├──────────────────────────┤│
│  │ choose amortization rule.     │  │ [+ Add]                  ││
│  └───────────────────────────────┘  └──────────────────────────┘│
└─────────────────────────────────────────────────────────────────┘
```

#### Functional requirements

| ID | Requirement |
|----|-------------|
| PE-01 | On mount, fetch existing emission components for selected Isometric project |
| PE-02 | Display total `tCO₂e` in header (sum of component values) |
| PE-03 | Each component renders as a bordered card row: name left, value right |
| PE-04 | "+ Add" opens modal: searchable blueprint list → input fields per blueprint → submit |
| PE-05 | Delete action per component (with confirmation) |
| PE-06 | Pull-to-refresh / sync button to re-fetch from Isometric |
| PE-07 | Values displayed in `tCO₂e` (convert from kg if API returns kg) |

#### API endpoints (existing)

| Action | Frontend function | Backend route |
|--------|-------------------|---------------|
| List blueprints | `getProjectEmissionBlueprints()` | `GET /api/isometric/project-emissions/blueprints` |
| List existing | `getExistingProjectEmissions(projectId)` | `GET /api/isometric/project-emissions/existing/:projectId` |
| Add component | `addProjectEmissionComponent(body)` | `POST /api/isometric/project-emissions/add-component` |
| Delete component | `deleteProjectEmissionComponent(id)` | `DELETE /api/isometric/project-emissions/component/:id` |

#### Reuse

Logic and blueprint handling from `Frontend/src/app/process/ProjectEmissions/ProjectEmissions.tsx` — **extract** shared hooks, **restyle** UI to ledger/V3 design system.

---

### 7b. GHG Entry Data

**Reference screenshots:** GHG Entries table, "Choose a statement period" date picker, expandable period summary.

This tab has **two levels**: (1) date-range list view, (2) entries table per range, (3) entry detail with nested tabs (§8).

#### Level 1 — Date range management

```
┌─────────────────────────────────────────────────────────────────┐
│  GHG Entries                    [Download data] [+ Add GHG entry]│
│  Draft GHG entries are entries part of a draft statement or     │
│  not yet added to any GHG statement.                            │
├─────────────────────────────────────────────────────────────────┤
│  Choose your statement period                                   │
│  ┌ 📅 ────────────────────────────────────────────────────────┐ │
│  │  06/01/2026 — 06/30/2026                                   │ │
│  └────────────────────────────────────────────────────────────┘ │
│                                                                 │
│  1 GHG entry in this period                          0 tCO₂e   │
│  ┌─────────────────────────────────────────────────────────────┐│
│  │ › 01 Jun 2026 to 19 Jun 2026                      0 tCO₂e  ││
│  └─────────────────────────────────────────────────────────────┘│
│  Showing 1 of 1                          ← Previous   Next →   │
└─────────────────────────────────────────────────────────────────┘
```

#### Level 2 — Entries table (within selected range)

When user selects/expands a date range (or views "all entries"):

| Column | Source field | Format |
|--------|--------------|--------|
| **GHG entry ID** | `removal.id` | Link → entry detail. Prefix `rmv_` (Isometric format) |
| **Tonnes removed** | `removal.co2e_net_removed_kg / 1000` | `X tCO₂e` (2–3 decimal places) |
| **GHG Statement ID** | `removal.ghg_statement_id` | Link if present, else `—` |
| **Sequestered date** | `removal.started_on` → `removal.completed_on` | `DD MMM YYYY to DD MMM YYYY` |
| **Credit type** | `removal.type` or constant | Pill badge: `REMOVAL` |

**Example row (from screenshot):**

| GHG entry ID | Tonnes removed | GHG Statement ID | Sequestered date | Credit type |
|--------------|----------------|------------------|------------------|-------------|
| `rmv_1KV4WQ3GHSBXYEJN` | `0 tCO₂e` | `—` | `01 Jun 2026 to 24 Jun 2026` | `REMOVAL` |

#### Functional requirements

| ID | Requirement |
|----|-------------|
| GE-01 | Date range picker: calendar icon left, `mm/dd/yyyy — mm/dd/yyyy` display |
| GE-02 | Validation: start date cannot be after earliest recorded GHG entry |
| GE-03 | Filter removals by selected project + date overlap with range |
| GE-04 | Summary row: count of entries in period + total tCO₂e |
| GE-05 | Expandable chevron rows group entries by sequestered date sub-range |
| GE-06 | "Download data" exports CSV of visible table rows |
| GE-07 | "+ Add GHG entry" navigates to creation flow (template selection → new removal) |
| GE-08 | Click GHG entry ID → entry detail page with nested tabs (§8) |
| GE-09 | Pagination: "Showing X of Y" + Previous/Next (disabled when single page) |
| GE-10 | Draft entries = no `ghg_statement_id` OR statement status is `draft` |

#### API endpoints (existing)

| Action | Function | Route |
|--------|----------|-------|
| List removals | `getIsometricRemovals()` | `GET /api/isometric/certify/removals` |
| Create removal | `createIsometricRemoval(body)` | `POST /api/isometric/certify/removals` |
| Removal templates | `getIsometricRemovalTemplates(projectId)` | `GET .../removal-templates` |
| Update components | `updateIsometricRemovalComponents(id, body)` | `PATCH .../removals/:id/components` |

#### Reuse

- Data fetching from `Frontend/src/app/process/Removals/Removals.tsx`
- Removal creation from `Frontend/src/app/process/Isometric/IsometricSubmission.tsx`

---

### 7c. GHG Statements

**Reference screenshot:** GHG Statement detail with DRAFT badge, tabs (Details, GHG Entries, Monitoring, Reporting period emissions, Sensitivity analysis, Submissions).

#### List view

Table or card list of statements for the selected project:

| Column | Field |
|--------|-------|
| Statement ID | `ggs_*` |
| Status | Pill: `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `VERIFIED` |
| Period | `start_date` – `end_date` |
| Total removed | `co2e_net_removed_kg` → tCO₂e |
| Actions | View, Submit (if draft), Run data checks |

#### Detail view

**Header:**

```
GHG Statement
[DRAFT]  0 tCO₂e • 01 Jun 2026 to 30 Jun 2026
                                    [⋯] [☰] [Run data checks ✨] [Submit]
```

**Detail tabs:**

| Tab | Content |
|-----|---------|
| Details | Key-value list: Statement ID, Total tonnes removed, Supplier allocation, Buffer pool allocation, Project link, Report, Verifier |
| GHG Entries | Table of removals linked to this statement |
| Monitoring | Monitoring requirements checklist (from `getIsometricMonitoringRequirements`) |
| Reporting period emissions | Emissions attributed to this statement period |
| Sensitivity analysis | Placeholder / future — show "Coming soon" card |
| Submissions | Submission history for this statement |

#### Statement creation flow

**Reference screenshot:** "Choose a statement period" — reuse same date picker component as GHG Entry Data.

1. User clicks "+ New statement" or is guided to first statement
2. Select period (validated against entry dates)
3. Preview entries in period + total tCO₂e
4. Confirm → `createIsometricGhgStatement`
5. Redirect to statement detail (draft)

#### API endpoints (existing)

| Action | Function | Route |
|--------|----------|-------|
| List | `getIsometricGhgStatements({ project_id })` | `GET /api/isometric/certify/ghg-statements` |
| Create | `createIsometricGhgStatement(body)` | `POST .../ghg-statements` |
| Submit | `submitIsometricGhgStatement(id)` | `POST .../ghg-statements/:id/submit` |
| Add component | `createIsometricGhgStatementComponent(body)` | `POST .../ghg-statement-components` |

#### Reuse

`Frontend/src/app/process/GHGStatement/GHGStatement.tsx` — extract data layer, rebuild UI.

---

### 7d. LCA

**Reference screenshot:** LCA page with DRAFT badge, Settings card, calculation method radio buttons, net negativity footer bar.

#### Page structure

```
┌─────────────────────────────────────────────────────────────────┐
│  LCA  [DRAFT]              [⬇] [📖] [Run data checks ✨] [Submit]│
├─────────────────────────────────────────────────────────────────┤
│  ▾ Settings                                                     │
│  Configure settings for your LCA...                             │
│  ┌─ Calculation method ─────┐  ┌─ Inputs ────────────────────┐ │
│  │ ○ Net removal per tonne   │  │ Sample tonnes of rock spread│ │
│  │ ● Net removal over period │  │ Sample time period: 1 Year  │ │
│  │                           │  │ Tonnes over lifetime: 10,000│ │
│  └───────────────────────────┘  └─────────────────────────────┘ │
├─────────────────────────────────────────────────────────────────┤
│  Net Negativity          Show full breakdown                    │
│                          Removal efficiency: < 1%               │
│                          Net removal for period: -0.004 tCO₂e   │
└─────────────────────────────────────────────────────────────────┘
```

#### Functional requirements

| ID | Requirement |
|----|-------------|
| LCA-01 | Pull LCA template/settings from Isometric on project select |
| LCA-02 | Radio toggle: per functional unit vs. over time period |
| LCA-03 | Input fields disable/enable based on selected method |
| LCA-04 | Bidirectional sync with Isometric (`syncLCABidirectional`, `syncLCAInputs`) |
| LCA-05 | Sticky footer bar: Net Negativity summary with "Show full breakdown" link |
| LCA-06 | Run data checks → validation pre-check (reuse AIVerificationPreCheck patterns) |
| LCA-07 | Submit for validation (disabled until checks pass) |

#### API endpoints (existing)

| Action | Function |
|--------|----------|
| Sync status | `getLCASyncStatus()` |
| Pull template | `pullIsometricLCATemplate()` |
| Initialize | `ensureIsometricLCAInitialized()` |
| Bidirectional sync | `syncLCABidirectional()` |
| Sync inputs | `syncLCAInputs()` |
| Push entry | `syncLCAToIsometric()` |

#### Reuse

`Frontend/src/app/process/LCA/LCACalculation.tsx` — large component; extract `useLCAState` hook and rebuild presentation layer.

---

### 7e. Submissions

End-to-end verification submission workflow for the selected project, including a **VVB Issues** panel for reviewer findings that **must be resolved** before the project can advance or a GHG statement can be resubmitted.

#### Page structure

The Submissions tab is a **stacked layout** (top = blockers, bottom = actions). Order matters: unresolved VVB issues appear first so they cannot be missed.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Submissions                                                            │
│  Track verification readiness and submit your project for review.       │
├─────────────────────────────────────────────────────────────────────────┤
│  ⚠ VVB ISSUES — MUST RESOLVE (2 open, 1 critical)          [See all →]│
│  ┌─────────────────────────────────────────────────────────────────────┐│
│  │ [CRITICAL] VVB: CO₂ concentration calibration certificate expired  ││
│  │ Raised by VVB Demo Reviewer • awaiting_verification • 12 Jun 2026  ││
│  │ Fix in: GHG Statements                              [View issue →]││
│  ├─────────────────────────────────────────────────────────────────────┤│
│  │ [MAJOR] VVB: Mass flow meter uncertainty exceeds threshold         ││
│  │ Fix in: GHG Entry Data → Datapoints                   [View issue →]││
│  └─────────────────────────────────────────────────────────────────────┘│
│  Submit is disabled until all critical VVB issues are resolved.         │
├─────────────────────────────────────────────────────────────────────────┤
│  Lifecycle progress    Draft ● Pre-screen ○ VVB review ○ Validated …    │
├─────────────────────────────────────────────────────────────────────────┤
│  Readiness checklist                                                    │
│  ☑ LCA complete   ☑ Project emissions   ☐ VVB issues closed (0/1)     │
│  ☐ VVB engagement assigned   ☑ GHG statement draft                      │
├─────────────────────────────────────────────────────────────────────────┤
│  Pre-submission validation (AI pre-check)                               │
├─────────────────────────────────────────────────────────────────────────┤
│  [Run data checks ✨]                              [Submit] (disabled)  │
├─────────────────────────────────────────────────────────────────────────┤
│  Submission history                                                     │
└─────────────────────────────────────────────────────────────────────────┘
```

**Sections (in render order):**

1. **VVB Issues — Must Resolve** — open reviewer issues (primary gate; see §7e.1)
2. **Lifecycle progress** — stage rings: draft → pre_screen → vvb_review → validated → …
3. **Readiness checklist** — includes lifecycle task `vvb_issues` ("VVB issues closed")
4. **Pre-submission validation** — AI verification pre-check
5. **Submit action** — disabled when open critical issues or readiness fails
6. **Status tracking** — submission history: submitted → in review → verified/rejected

#### Functional requirements

| ID | Requirement |
|----|-------------|
| SUB-01 | Show overall readiness score / progress bar (lifecycle + task rollup) |
| SUB-02 | **Block Submit when any open VVB issue has severity `critical` or `high`** |
| SUB-03 | **Block Submit when lifecycle task `vvb_issues` is not `complete`** (any issue with status `open` or `responded`) |
| SUB-04 | Display submission history with timestamps and statuses |
| SUB-05 | Deep-link from each issue to the relevant V3 tab (see §7e.1 task map) |
| SUB-06 | Sandbox mode banner when applicable |
| SUB-07 | Show VVB readiness badge (`getVVBReadiness`) — verifier assigned / self-attested / none |
| SUB-08 | Prominent banner when `open_issues > 0` on lifecycle state (mirrors `ValidationProgress`) |
| SUB-09 | After resolving an issue, refresh lifecycle + re-enable Submit if all gates pass |
| SUB-10 | Ingest issues from Isometric webhooks (`issue.created`) and display in inbox |

#### Submit gate logic (pseudocode)

```typescript
const openIssues = issues.filter(i => i.status === 'open' || i.status === 'pending_reply' || i.status === 'responded');
const blockingIssues = openIssues.filter(i => ['critical', 'high'].includes(i.severity));
const vvbIssuesTaskComplete = lifecycleTasks.find(t => t.key === 'vvb_issues')?.status === 'complete';

const canSubmit =
  blockingIssues.length === 0 &&
  openIssues.length === 0 &&           // all VVB issues resolved (strict mode)
  vvbReadiness.mode !== 'none' &&      // verifier path satisfied
  readinessChecklistPass &&
  aiPreCheckPass;
```

> **Strict vs. severity-only:** Default is **strict** — zero open issues of any severity before Submit. Configurable later to allow `low`/`medium` open issues with a warning banner.

#### Reuse

- `Frontend/src/app/process/Isometric/IsometricSubmission.tsx` — submit flow, error handling
- `Frontend/src/app/process/AIPreCheck/AIVerificationPreCheck.tsx` — pre-check panel
- `Frontend/src/app/process/Issues/IssuesInbox.tsx` — issue list, thread, reply, resolve (restyle for V3)
- `Frontend/src/app/process/Isometric/ValidationProgress.tsx` — lifecycle rings + open-issues alert
- `getVVBReadiness`, `getSandboxStatus`, `listIssues`, `replyToIssue`, `resolveIssue` from `parityAPI.ts`

---

### 7e.1 VVB Issues — Must Resolve Before Submission

VVB (Validation and Verification Body) reviewers raise issues during **pre-screen**, **VVB review**, and **awaiting_verification** stages. These are stored in `registry_issues`, synced from Isometric via webhook, and tracked by the lifecycle task **`vvb_issues`** ("VVB issues closed — All VVB-raised issues resolved").

**User expectation:** When a VVB flags a problem (e.g. expired calibration certificate, uncertainty threshold exceeded), the operator sees it on the **Submissions** tab, fixes the underlying data in the appropriate V3 tab, replies or marks resolved, and only then can resubmit.

#### Data model (`registry_issues`)

| Field | Type | UI usage |
|-------|------|----------|
| `id` | UUID | Internal key |
| `title` | string | Issue headline |
| `body` | text | Full VVB description + remediation steps |
| `severity` | `low` \| `medium` \| `high` \| `critical` | Color tag; `critical`/`high` block Submit |
| `status` | `open` \| `pending_reply` \| `resolved` \| `rejected` | Filter tabs; only `resolved` clears gate |
| `stage` | lifecycle stage | e.g. `vvb_review`, `awaiting_verification` |
| `related_task_key` | string | Maps to "Fix in" deep link (see table below) |
| `raised_by` | string | e.g. `VVB Demo Reviewer` |
| `isometric_issue_id` / `external_id` | string | Certify sync badge |
| `thread` | JSON array | Reply history (author, body, timestamp) |
| `source` | `isometric` \| local | Provenance tag |

**Open issue count** is denormalized on `project_lifecycle_state.open_issues` and refreshed on create/resolve.

#### Issue sources

| Source | How it arrives | Example |
|--------|----------------|---------|
| **Isometric webhook** | `issue.created` / `issue.resolved` events → `certifyWebhookController` | VVB raises issue on Certify |
| **MinRV lifecycle** | Internal review, compliance failures | Methodology rule breach |
| **Demo seed** | `seedStakeholderDemoProjects.js` | Stakeholder demo rework scenarios |

#### UI — Issues panel (embedded in Submissions)

Two-pane layout (ledger style, not DMRV orange cards):

| Pane | Content |
|------|---------|
| **Left — Issue list** | Filter tabs: All \| Open \| Pending reply \| Resolved. Badge count on Open. Critical count chip in header. |
| **Right — Issue detail** | Title, severity, status, stage, raised-by, body, thread, reply textarea, **Mark resolved** |

**Actions per issue:**

| Action | Behavior |
|--------|----------|
| **Send reply** | `POST /api/parity/issues/:id/reply` — posts to thread; status → `pending_reply` / `responded` |
| **Mark resolved** | `POST /api/parity/issues/:id/resolve` — status → `resolved`; decrements `open_issues`; completes `vvb_issues` task when count = 0 |
| **Fix in …** | Deep link to V3 tab derived from `related_task_key` |

**Do not expose "Raise issue" in V3** for operator-created issues — VVB issues are reviewer-originated. (Optional: admin-only create behind role check.)

#### `related_task_key` → V3 tab deep links

| `related_task_key` | Fix location (V3) | URL example |
|--------------------|-------------------|-------------|
| `lca` | LCA tab | `/v3?tab=lca&project=…` |
| `project_emissions` | Project Emissions | `/v3?tab=project-emissions&project=…` |
| `ghg_statement` | GHG Statements | `/v3?tab=ghg-statements&project=…` |
| `data_ingestion` | GHG Entry Data → Datapoints | `/v3?tab=ghg-entries&project=…` |
| `documents` | GHG Entry detail → Sources | `/v3/ghg-entries/[id]?view=sources&project=…` |
| `feedstock` | DMRV Feedstock (link out) | `/process` with step hint (no V3 tab yet) |
| `compliance` | Submissions → Run data checks | in-page scroll |
| `vvb_engagement` | DMRV VVB Manager (link out) | `/process` VVB step |
| *(null)* | Submissions issue detail only | — |

Each issue row shows a **"Fix in: {tab label}"** link using this map.

#### Severity & blocking rules

| Severity | Tag color | Blocks Submit? | Notes |
|----------|-----------|----------------|-------|
| `critical` | Red | **Yes** | e.g. expired calibration, invalid evidence |
| `high` | Orange | **Yes** | e.g. uncertainty exceeds methodology threshold |
| `medium` | Gold | Yes (strict mode) / Warn (lenient) | Default strict |
| `low` | Blue | Yes (strict mode) / Warn (lenient) | Informational |

**Lifecycle integration:** Resolving the last open issue triggers `rollVVBIssuesTask()` → `vvb_issues` task → `complete`, allowing stage advancement via `lifecycleService.computeStage()`.

#### Example VVB issues (from demo seed)

These illustrate the copy and remediation pattern operators will see:

1. **Critical — CO₂ concentration calibration certificate expired**
   - *Fix:* Upload current calibration on Documents / update validated value → link to GHG Entry Sources or DMRV Documents
   - `related_task_key`: `ghg_statement`

2. **Major — Mass flow meter uncertainty exceeds methodology threshold**
   - *Fix:* Revise uncertainty in Carbon Accounting or provide supplementary evidence
   - `related_task_key`: `data_ingestion`

#### API endpoints (existing)

| Action | Frontend function | Backend route |
|--------|-------------------|---------------|
| List issues | `listIssues(projectId, status?)` | `GET /api/parity/issues?projectId=&status=` |
| Reply | `replyToIssue(id, body)` | `POST /api/parity/issues/:id/reply` |
| Resolve | `resolveIssue(id)` | `POST /api/parity/issues/:id/resolve` |
| Lifecycle state | `getLifecycleState(projectId)` | `GET /api/parity/lifecycle/:projectId` |
| VVB readiness | `getVVBReadiness(projectId)` | `GET /api/parity/vvb/readiness?projectId=` |

**Project ID note:** Parity APIs use **local** `project_id` (UUID from `projects` table). V3 `useV3ProjectContext` must expose both `isometricProjectId` (Certify) and `localProjectId` (parity/issues, lifecycle).

#### Component split

```
submissions/
  SubmissionsPage.tsx
  VvbIssuesPanel.tsx       ← extracted from IssuesInbox (list + detail)
  VvbIssueRow.tsx
  VvbIssueDetail.tsx
  SubmissionReadiness.tsx
  SubmissionHistory.tsx
  hooks/useVvbIssues.ts    ← listIssues + open/critical counts + blocking logic
  hooks/useSubmissionGate.ts
```

#### Acceptance (VVB issues)

- [ ] Open VVB issues render at top of Submissions tab with count badge
- [ ] Critical/high open issues disable Submit with explicit reason tooltip
- [ ] "Fix in" link navigates to correct V3 tab per `related_task_key`
- [ ] Reply + Mark resolved work; list refreshes; `open_issues` decrements
- [ ] When last issue resolved, `vvb_issues` checklist item shows complete
- [ ] Webhook-ingested Isometric issues appear without manual refresh (SSE or poll)

---

## 8. GHG Entry Detail — Nested Tabs

When user clicks a GHG entry ID (`rmv_*`), navigate to:

`/v3/ghg-entries/[removalId]?project=<id>&tab=components`

### Header (all nested tabs)

```
GHG entry
[REMOVAL]  0 tCO₂e  •  01 Jun 2026 to 19 Jun 2026  •  rmv_1KV4W5FZZSBXE4HF
                                                      [⋯] [🔗] [☰]
```

### Nested tab bar

| Tab | Route suffix | Reference |
|-----|--------------|-----------|
| **Components** | `components` | Hierarchical Stored/Emitted tree with tags |
| **Calculation view** | `calculation` | Flow diagram: Net CO₂e Removed = Sequestrations − Activities |
| **Datapoints** | `datapoints` | Datapoint values table |
| **Sources** | `sources` | Evidence documents (optional — in screenshot header area) |

### 8.1 Components tab

**Reference screenshot:** Search bar, Sort/Filter buttons, "Convert into a new template", "+ Add" button, collapsible Stored/Emitted groups.

```
┌─ Toolbar ───────────────────────────────────────────────────────┐
│ 🔍 Search    [Sort] [Filter]     [Convert into template ⓘ] [+ Add]│
├─────────────────────────────────────────────────────────────────┤
│ ▾ Stored (1)                                           0 tCO₂e  │
│   ▾ CO2 stored (1)                                     0 tCO₂e  │
│     CO2 stored  [Sequestrations][GHG Entry][Missing inputs] 0   │
│ ▾ Emitted (15)                                         0 tCO₂e  │
│   ▾ Feedstock sourcing (6)                             0 tCO₂e  │
│     Feedstock drying electricity  [Removal activities][Missing] 0 │
└─────────────────────────────────────────────────────────────────┘
```

| ID | Requirement |
|----|-------------|
| COMP-01 | Tree grouped by `Stored` / `Emitted` (from component `scope` or blueprint category) |
| COMP-02 | Tags: activity type, scope, `Missing inputs` (red/pink pill when inputs incomplete) |
| COMP-03 | Search filters component display names |
| COMP-04 | "+ Add" → blueprint picker → create component on removal |
| COMP-05 | Expand/collapse chevrons with counts in parentheses |

**API:** `getIsometricComponents()`, `createIsometricComponent()`, `updateIsometricRemovalComponents()`

### 8.2 Calculation view tab

**Reference screenshot:** Dotted grid canvas, node tree, zoom controls.

| ID | Requirement |
|----|-------------|
| CALC-01 | Render calculation tree from removal component hierarchy |
| CALC-02 | Root node: "Net CO₂e Removed" with kgCO₂e pill |
| CALC-03 | Children: Sequestrations (−) Activities |
| CALC-04 | Expandable nodes with chevrons |
| CALC-05 | Zoom: ⌘+scroll + +/- buttons |
| CALC-06 | "View full screen" button |

**Implementation note:** Use `@xyflow/react` (React Flow) or a lightweight SVG tree. Backend may need a `GET /removals/:id/calculation-tree` endpoint if not already exposed — otherwise build tree client-side from components.

### 8.3 Datapoints tab

Table of all datapoints linked to components on this removal.

| Column | Description |
|--------|-------------|
| Datapoint ID | Isometric ID |
| Name | Display name |
| Value | Magnitude + unit |
| Component | Parent component name |
| Source | Linked source document |
| Status | Complete / Missing |

**API:** `getIsometricDatapoints()` filtered by removal/component scope.

---

## 9. Design System & UI Patterns

V3 adopts the **Ledger Management** visual language, not the orange-gradient DMRV wizard style.

### 9.1 Design tokens (from `ledger.module.css`)

| Token | Value | Usage |
|-------|-------|-------|
| Primary accent | `#ff6b35` / `#e85d2a` | Focus rings, icons, chevrons |
| Text primary | `#0a1622` | Headings, table body |
| Text muted | `rgba(10, 22, 34, 0.45)` | Labels, helper text |
| Border | `rgba(10, 22, 34, 0.08)` | Cards, table dividers |
| Surface | `rgba(255, 255, 255, 0.72)` + blur | Cards |
| Pill radius | `999px` | Badges, toolbar selects |
| Card radius | `16px` | Content panels |

### 9.2 Shared components

| Component | Spec |
|-----------|------|
| **Page header** | H1 24–28px bold, subtitle 13px muted, actions top-right |
| **Primary button** | Black fill, white text, rounded (Isometric style from screenshots) |
| **Secondary button** | Outlined black border, "+ Add" pattern |
| **Status badge** | Pill outline: `DRAFT`, `REMOVAL`, `SUBMITTED` |
| **Missing inputs tag** | Light red/pink background `#FEE2E2`, text `#991B1B` |
| **Data table** | No vertical borders, 1px horizontal dividers, linked first column |
| **Pagination footer** | Left: "Showing X of Y", Right: ← Previous / Next → (muted when disabled) |
| **Run data checks** | Light purple `#F5EBFF` background, purple text, sparkle icon |
| **Date range input** | Calendar icon button (blue outline), monospace date text, em-dash separator |

### 9.3 Typography

- **Headings:** Space Grotesk or system sans (match ledger)
- **Monospace dates:** For date picker display values
- **Units:** Always `tCO₂e` with subscript 2 (Unicode ₂) in UI copy

### 9.4 CSS strategy

```css
/* v3.module.css */
@import '../ledger/ledger.module.css'; /* reuse registry tokens */

.contextToolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.pageTitle {
  font-size: 28px;
  font-weight: 700;
  color: #0a1622;
  margin: 0 0 8px;
}
```

---

## 10. Routing & URL Schema

### Base route

```
/v3?tab=<tab>&registry=isometric&project=<isometric_project_id>
```

### Tab values

`project-emissions` | `ghg-entries` | `ghg-statements` | `lca` | `submissions`

### Nested routes

```
/v3/ghg-entries/[removalId]?project=<id>&view=components|calculation|datapoints|sources
/v3/ghg-statements/[statementId]?project=<id>&view=details|entries|monitoring|emissions|sensitivity|submissions
```

### Defaults & redirects

| Condition | Redirect |
|-----------|----------|
| `/v3` with no params | `/v3?tab=project-emissions&registry=isometric` |
| No `project` param | Show project picker prompt; restore last from `localStorage.isometricProjectId` |
| Invalid tab | `/v3?tab=project-emissions&...` |

### Canonical URL enforcement

Same pattern as `ledger/page.tsx` — `useEffect` + `router.replace` to normalize params.

---

## 11. State Management

### URL params (source of truth)

| Param | Type | Description |
|-------|------|-------------|
| `tab` | `V3Tab` | Active sidebar tab |
| `registry` | `'isometric'` | Always isometric in V3 |
| `project` | `string` | Isometric project ID |

### Context hook: `useV3ProjectContext()`

```typescript
interface V3ProjectContext {
  isometricProjectId: string | null;
  localProjectId: string | null;
  projectName: string;
  isLoading: boolean;
  setProject: (id: string) => void;
}
```

### localStorage keys (mirrored, not primary)

| Key | Purpose |
|-----|---------|
| `isometricProjectId` | Fast restore on reload |
| `selectedRegistry` | Must be `isometric` |
| `v3LastTab` | Last visited tab |

### AppContext extensions

```typescript
// Add to AppContext
v3Tab: V3Tab;
setV3Tab: (tab: V3Tab) => void;
workspaceMode: 'dmrv' | 'ledger' | 'v3';
```

---

## 12. Backend & API Mapping

V3 uses **existing** backend routes. No new backend work required for MVP unless calculation tree endpoint is needed.

### Project & connection

| Need | Route |
|------|-------|
| Connected registries | `GET /api/isometric/connection-status` |
| Project mappings | `GET /api/isometric/projects/mappings` |
| Certify projects | `GET /api/isometric/certify/projects` |

### Certify entities (by tab)

| Tab | Primary entities | Key routes |
|-----|------------------|------------|
| Project Emissions | Project emission components | `/api/isometric/project-emissions/*` |
| GHG Entry Data | Removals | `/api/isometric/certify/removals` |
| GHG Statements | GHG statements | `/api/isometric/certify/ghg-statements` |
| LCA | LCA template & inputs | `/api/isometric/lca/*` |
| Submissions | Sources, monitoring, parity, **VVB issues** | `/api/isometric/certify/*`, `/api/parity/issues`, `/api/parity/lifecycle`, `/api/parity/vvb/readiness` |

### Tenant scoping

All API calls inherit tenant from JWT + `isometric_credentials` — same as today. Project ID passed as query param or request body per existing controller conventions.

---

## 13. Component Architecture

```
V3Layout
└── V3Shell
    ├── RegistrySelector          (from ledger — unchanged)
    ├── ProjectSelector             (new)
    ├── V3Sidebar                   (new)
    └── V3TabOutlet
        ├── ProjectEmissionsPage
        ├── GhgEntriesPage
        │   ├── DateRangePanel
        │   ├── GhgEntriesTable
        │   └── [route] GhgEntryDetailPage
        │       ├── GhgEntryHeader
        │       ├── ComponentsTab
        │       ├── CalculationViewTab
        │       └── DatapointsTab
        ├── GhgStatementsPage
        │   ├── GhgStatementsList
        │   └── [route] GhgStatementDetailPage
        ├── LCAPage
        └── SubmissionsPage
            ├── VvbIssuesPanel          ← must-resolve blockers (top of page)
            ├── LifecycleProgress
            ├── SubmissionReadiness
            ├── SubmissionHistory
            └── SubmitActions
```

### Shared hooks

| Hook | Responsibility |
|------|----------------|
| `useV3ProjectContext` | Selected project, mapping local ID |
| `useIsometricProjects` | Fetch + filter imported projects |
| `useIsometricRemovals` | Removals for project, date filtering |
| `useGhgStatements` | Statements CRUD |
| `useProjectEmissions` | Emission components CRUD |
| `useLCASettings` | LCA sync state |
| `useVvbIssues` | Open/critical issue counts, list/filter, blocking logic |
| `useSubmissionGate` | Combines VVB issues + readiness + AI pre-check → `canSubmit` |

---

## 14. Reuse from Existing Codebase

Extract logic, do not copy-paste entire DMRV components (they carry wizard/orange styling).

| Existing file | Reuse strategy |
|---------------|----------------|
| `ledger/components/RegistrySelector.tsx` | Import directly — zero changes |
| `ledger/ledger.module.css` | Import tokens / toolbar classes |
| `process/ProjectEmissions/ProjectEmissions.tsx` | Extract `useProjectEmissions` hook |
| `process/Removals/Removals.tsx` | Extract removal fetch + status helpers |
| `process/GHGStatement/GHGStatement.tsx` | Extract statement CRUD hook |
| `process/LCA/LCACalculation.tsx` | Extract LCA sync hook |
| `process/Isometric/IsometricSubmission.tsx` | Extract submission steps |
| `process/Issues/IssuesInbox.tsx` | Extract `useVvbIssues` + thread/reply/resolve; restyle as `VvbIssuesPanel` |
| `process/Isometric/ValidationProgress.tsx` | Lifecycle rings + open-issues alert pattern |
| `services/api/isometricAPI.ts` | Use as-is |
| `services/api/parityAPI.ts` | VVB readiness, sandbox |

---

## 15. Implementation Phases

### Phase 0 — Scaffold (1–2 days)

- [ ] Create `/v3` route tree and `V3Shell`
- [ ] Wire `RegistrySelector` (unchanged)
- [ ] Build `ProjectSelector` with imported-projects fetch
- [ ] V3 sidebar + URL routing
- [ ] Connection guard + empty states
- [ ] `v3.module.css` with ledger tokens

### Phase 1 — Project Emissions + GHG Entry list (3–4 days)

- [ ] Project Emissions page (cards, add/delete, total)
- [ ] GHG Entry Data — date range picker + entries table
- [ ] CSV download
- [ ] Pagination footer

### Phase 2 — GHG Entry detail (4–5 days)

- [ ] Entry detail layout + header
- [ ] Components tab (tree, tags, add/search)
- [ ] Datapoints tab
- [ ] Calculation view tab (React Flow or SVG tree)

### Phase 3 — GHG Statements (3–4 days)

- [ ] Statements list
- [ ] Statement creation wizard (choose period)
- [ ] Statement detail with sub-tabs
- [ ] Submit + run data checks actions

### Phase 4 — LCA + Submissions (4–5 days)

- [ ] LCA settings page + net negativity bar
- [ ] **VVB Issues panel** on Submissions (list, detail, reply, resolve)
- [ ] **Submit gate** wired to open issues + `vvb_issues` lifecycle task
- [ ] "Fix in" deep links from issues → V3 tabs
- [ ] Submissions readiness + submit flow
- [ ] Cross-tab deep links ("fix in Project Emissions")

### Phase 5 — Polish & QA (2–3 days)

- [ ] Loading skeletons, error boundaries
- [ ] Responsive layout (tablet minimum)
- [ ] Accessibility: keyboard nav, ARIA on tabs
- [ ] E2E smoke tests

**Estimated total:** 17–24 dev days

---

## 16. Testing & Acceptance Criteria

### Global

- [ ] Registry selector is visually identical to `/ledger`
- [ ] Project dropdown lists **only** Isometric-imported projects
- [ ] No "Create project" action anywhere in V3
- [ ] `/process` and `/ledger` behave exactly as before (regression)
- [ ] Switching projects refetches all tab data

### Per tab

| Tab | Acceptance |
|-----|------------|
| Project Emissions | Total matches sum of cards; add/delete syncs to Isometric |
| GHG Entry Data | Table matches screenshot columns; date filter works; entry link opens detail |
| GHG Entry Detail | All 3 nested tabs render; Missing inputs tag shows when applicable |
| GHG Statements | Create statement from period; DRAFT badge; submit disabled until valid |
| LCA | Settings persist via sync; footer shows net removal |
| Submissions | VVB open issues shown at top; Submit blocked until resolved; "Fix in" links work; lifecycle `vvb_issues` completes when inbox empty |

### Edge cases

- [ ] No imported projects → helpful empty state with DMRV link
- [ ] Isometric disconnected → same alert as ledger
- [ ] API error → toast + retry button
- [ ] Empty removals list → "No GHG entries in this period"
- [ ] VVB issue with `related_task_key: ghg_statement` links to GHG Statements tab
- [ ] Resolving last open issue re-enables Submit (when other gates pass)
- [ ] Critical issue shows red banner; Submit tooltip explains blocker
- [ ] Project deleted in Isometric but still mapped locally → show stale warning

---

## 17. Open Questions & Decisions

| # | Question | Recommendation |
|---|----------|----------------|
| 1 | Route prefix: `/v3` vs `/certify`? | **`/v3`** for clarity during development; alias `/certify` later if product prefers |
| 2 | Separate sidebar file vs edit `SidebarMenu.tsx`? | **Separate `V3Sidebar.tsx`** in v3 layout — zero risk to V1/V2 |
| 3 | Include "Sources" as 4th nested tab on GHG entry? | **Yes** — matches Isometric; use existing sources API |
| 4 | Calculation view: client-side tree or new API? | **Client-side first** from components; add API if performance insufficient |
| 5 | Workspace switcher: 2-way or 3-way? | **3-way:** DMRV \| Certify (V3) \| Ledger |
| 6 | Duplicate "Project emissions" in original list? | **Single sidebar item**; reporting-period emissions live under GHG Statement detail |

---

## 18. File Change Index (Planned)

### New files

```
Frontend/src/app/v3/
  layout.tsx
  page.tsx
  V3Shell.tsx
  V3Sidebar.tsx
  v3.module.css
  components/ProjectSelector.tsx
  components/V3PageHeader.tsx
  components/V3DataTable.tsx
  components/V3StatusBadge.tsx
  components/V3DateRangePicker.tsx
  hooks/useV3ProjectContext.ts
  hooks/useIsometricProjects.ts
  types/v3.ts
  project-emissions/page.tsx
  ghg-entries/page.tsx
  ghg-entries/[removalId]/page.tsx
  ghg-statements/page.tsx
  ghg-statements/[statementId]/page.tsx
  lca/page.tsx
  submissions/page.tsx
  submissions/VvbIssuesPanel.tsx
  submissions/hooks/useVvbIssues.ts
  submissions/hooks/useSubmissionGate.ts
docs/project-v3-ui-refactor-spec.md  (this document)
```

### Modified files (minimal)

```
Frontend/src/context/AppContext.tsx          — add workspaceMode 'v3', v3Tab
Frontend/src/app/components/SidebarMenu.tsx  — ONLY if adding 3-way switcher
                                             — (prefer v3/layout.tsx instead)
```

### Untouched (must remain stable)

```
Frontend/src/app/process/**     — entire DMRV wizard
Frontend/src/app/ledger/**      — entire ledger workspace
Backend/**                      — no changes for MVP
```

---

## Appendix A — Screenshot → Feature Mapping

| Screenshot | Feature area | Spec section |
|------------|--------------|--------------|
| GHG Entries table | GHG Entry Data — entries table | §7b Level 2 |
| Choose statement period (with entries) | GHG Entry Data — date range + summary | §7b Level 1 |
| Choose statement period (empty picker) | GHG Statement creation / range picker | §7b, §7c |
| GHG Statement detail (DRAFT) | GHG Statements — detail view | §7c |
| Project emissions card | Project Emissions tab | §7a |
| GHG entry — Components tab | Entry detail — Components | §8.1 |
| GHG entry — Calculation view | Entry detail — Calculation view | §8.2 |
| LCA settings | LCA tab | §7d |

---

## Appendix B — Example URL Flows

```
# Land on V3, auto-restore last project
/v3?tab=ghg-entries&registry=isometric&project=prj_abc123

# Open specific GHG entry → Components tab
/v3/ghg-entries/rmv_1KV4W5FZZSBXE4HF?project=prj_abc123&view=components

# Open GHG statement detail → Details tab
/v3/ghg-statements/ggs_1KV7YH0QJSBXQFAE?project=prj_abc123&view=details

# Switch tab via sidebar (project preserved)
/v3?tab=lca&registry=isometric&project=prj_abc123
```

---

*Document generated for MinRV Project V3 branch planning. Aligns with existing Isometric integration (`isometricAPI.ts`, `isometricCertifyService`) and Ledger UI patterns (`RegistrySelector`, `ledger.module.css`).*
