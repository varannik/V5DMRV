# DMRV → Certify: UI/UX Architecture Diagrams

**Presentation companion to [`dmrv-certify-product-redesign.md`](./dmrv-certify-product-redesign.md)**

Version 1.0 · Visual reference for product, design, and engineering stakeholders

---

## How to use this document

These diagrams distill the full product spec into **presentation-ready visuals**. Use them in reviews, onboarding, and roadmap discussions. Each section maps to a chapter in the source document.

| Section | Best for |
|---------|----------|
| [1. Vision at a glance](#1-vision-at-a-glance) | Executive / stakeholder kickoff |
| [2. Before → After](#2-before--after-transformation) | Why we are redesigning |
| [3. Information architecture](#3-information-architecture) | IA reviews, nav planning |
| [4. App shell & navigation](#4-app-shell--navigation) | Layout and chrome design |
| [5. Personas & journeys](#5-personas--journeys) | User research, UX walkthroughs |
| [6. Core MRV loop](#6-core-mrv-loop) | End-to-end workflow |
| [7. Submission lifecycle](#7-submission-lifecycle) | State model, badges, gates |
| [8. Differentiators as gates](#8-differentiators-as-gates) | AI + document validation UX |
| [9. Registry feedback loop](#9-registry-feedback-loop) | Post-submit experience |
| [10. Multi-registry architecture](#10-multi-registry-architecture) | Platform / adapter design |
| [11. Component map](#11-component-map) | Engineering handoff |
| [12. URL & deep-linking](#12-url--deep-linking) | Routing, support, triage |

---

## 1. Vision at a glance

**Thesis:** One MRV product. Registry as context. AI + validation as guardrails. Lifecycle as the spine.

```mermaid
flowchart LR
    subgraph TODAY["Today — fragmented"]
        direction TB
        W["/process<br/>13-step wizard"]
        V["/v3 Certify tabs"]
        L1["/ledger"]
        W -.->|"duplicate work"| V
    end

    subgraph TARGET["Target — unified"]
        direction TB
        MRV["MRV Workspace<br/>monitor → prove → submit → fix"]
        L2["Ledger<br/>deliver · transfer · retire"]
        MRV -->|"credits issued"| L2
    end

    TODAY ==>|"collapse & promote"| TARGET

    style TODAY fill:#fff5f5,stroke:#e53e3e
    style TARGET fill:#f0fff4,stroke:#38a169
```

---

## 2. Before → After transformation

### 2.1 Problem map (why the current UX fails)

```mermaid
mindmap
  root((UX Problems))
    Two UIs
      DMRV wizard
      Certify tabs
      Same backend twice
    Wrong mental model
      Linear 0→12 steps
      Non-linear real work
      Memory nav not URL
    Hidden value
      AI buried in step 7
      Doc validation late
    Fragmented feedback
      Issues across 4 screens
      No lifecycle spine
    Won't scale
      Isometric hardcoded
      No multi-tenant UX
```

### 2.2 Capability migration (nothing lost, wizard deleted)

```mermaid
flowchart LR
    subgraph LEGACY["Legacy /process steps"]
        S0[Registry Selection]
        S1[Project Setup]
        S2[LCA]
        S3[Emissions]
        S4[Data + Validation]
        S5[Documents]
        S6[VVB + GHG + Submit]
        S7[Registry Hub]
    end

    subgraph NEW["New project workspace"]
        OS[Org Settings · Registries]
        NP[Projects · New project]
        Q[Quantification]
        PE[Project Emissions]
        MD[Monitoring Data]
        EV[Evidence & Documents]
        PF[Pre-flight AI]
        ST[Statements]
        SS[Submissions & Status]
        LD[Ledger]
    end

    S0 --> OS
    S1 --> NP
    S2 --> Q
    S3 --> PE
    S4 --> MD
    S4 --> PF
    S5 --> EV
    S6 --> ST
    S6 --> SS
    S7 --> SS
    S7 --> LD

    style LEGACY fill:#fff5f5,stroke:#c53030
    style NEW fill:#ebf8ff,stroke:#3182ce
```

---

## 3. Information architecture

Three nested scopes replace the flat `DMRV | Certify | Ledger` switcher.

```mermaid
flowchart TB
    ORG["🏢 Organization (tenant)"]

    ORG --> HOME["Home / Portfolio<br/><i>David — cross-project dashboard</i>"]
    ORG --> PROJ_LIST["Projects<br/><i>each bound to one registry</i>"]
    ORG --> LEDGER["Ledger<br/><i>post-issuance credits</i>"]
    ORG --> SETTINGS["Settings<br/><i>Liang — registries · members · audit</i>"]

    PROJ_LIST --> WS["📁 Project Workspace<br/><i>Maya — core surface</i>"]

    WS --> OV["Overview<br/>lifecycle · next action · health"]
    WS --> MON["Monitoring Data<br/>entries by reporting period"]
    WS --> QUANT["Quantification<br/>LCA · methodology"]
    WS --> EM["Project Emissions<br/>establishment · EOL"]
    WS --> DOC["Evidence & Documents<br/>doc validation center"]
    WS --> AI["Pre-flight ✨<br/>AI anomaly detection"]
    WS --> STM["Statements<br/>reporting-period submission unit"]
    WS --> SUB["Submissions & Status<br/>lifecycle · findings · resubmit"]

    MON --> ENT["Entry detail<br/>components · calc · datapoints · evidence"]
    STM --> STD["Statement detail<br/>entries · monitoring · emissions · submit"]

    style WS fill:#fffaf0,stroke:#dd6b20,stroke-width:2px
    style AI fill:#faf5ff,stroke:#805ad5
    style DOC fill:#faf5ff,stroke:#805ad5
    style SUB fill:#fffaf0,stroke:#dd6b20
```

---

## 4. App shell & navigation

### 4.1 Chrome layout

```mermaid
block-beta
    columns 1
    block:TOP["Top bar"]
        ORG_SW["Org picker"]
        PROJ_SW["Project picker"]
        REG_CHIP["Registry chip · Sandbox flag"]
        USER["User · Help"]
    end
    block:BODY
        columns 2
        block:SIDEBAR["Project sidebar"]
            NAV1["● Overview"]
            NAV2["○ Monitoring"]
            NAV3["○ Quantification"]
            NAV4["○ Emissions"]
            NAV5["○ Evidence"]
            NAV6["○ Pre-flight ✨"]
            NAV7["○ Statements"]
            NAV8["○ Submissions ⚠2"]
            NAV9["───"]
            NAV10["↩ Projects"]
            NAV11["◫ Ledger"]
            NAV12["⚙ Settings"]
        end
        block:CONTENT["Active surface"]
            HEADER["Page header + primary actions"]
            BANNER["Gate / health banners"]
            BODY["Surface body"]
        end
    end

    TOP --> BODY
```

### 4.2 Navigation principles

```mermaid
flowchart TD
    A["User opens app"] --> B{Org selected?}
    B -->|no| C["Org picker"]
    B -->|yes| D{Project selected?}
    D -->|no| E["Portfolio / Projects list"]
    D -->|yes| F["Project workspace"]
    F --> G["Registry shown as context chip<br/>not as a nav destination"]
    F --> H["Sidebar = project-scoped IA"]
    F --> I["Every view URL-addressable"]
    F --> J["Badges = live state<br/>findings · failed checks"]

    style G fill:#ebf8ff
    style I fill:#f0fff4
    style J fill:#fffaf0
```

---

## 5. Personas & journeys

### 5.1 Persona map

```mermaid
quadrantChart
    title Persona priority vs. touch frequency
    x-axis Low touch --> High touch
    y-axis Secondary --> Primary design target
    quadrant-1 Power users
    quadrant-2 Core loop owners
    quadrant-3 External / read-only
    quadrant-4 Admin / oversight
    Maya: [0.85, 0.92]
    David: [0.55, 0.70]
    Sofia: [0.65, 0.60]
    Liang: [0.35, 0.55]
    Ravi: [0.40, 0.25]
    Eva: [0.20, 0.15]
```

### 5.2 Maya — first credit issuance (primary journey)

```mermaid
journey
    title Maya issues her first credits
    section Setup one-time
      Connect registry admin: 3
      Create project pre-screen: 4
      Build LCA quantification: 3
    section Each reporting period
      Import monitoring data: 4
      Add evidence documents: 4
      Run AI plus document checks: 5
      Assemble statement: 4
      Submit to registry: 5
    section Feedback loop
      Receive status updates: 4
      Resolve VVB findings: 2
      Resubmit corrected data: 4
      Credits issued: 5
```

### 5.3 Cross-persona flows

```mermaid
flowchart TB
    subgraph MAYA["Maya — Analyst"]
        M1[Open project Overview] --> M2[Monitoring → Evidence → Pre-flight]
        M2 --> M3[Statements → Submit]
        M3 --> M4[Resolve findings → Resubmit]
    end

    subgraph DAVID["David — Program Manager"]
        D1[Portfolio dashboard] --> D2[Needs attention list]
        D2 --> D3[Deep-link to finding]
    end

    subgraph LIANG["Liang — Org Admin"]
        L1[Settings → Registry connections] --> L2[Connect Puro sandbox]
        L2 --> L3[Same UI new manifest]
    end

    subgraph SOFIA["Sofia — QA Lead"]
        S1[Evidence center] --> S2[Doc validation gate]
        S2 --> S3[Audit log review]
    end

    M4 --> LEDGER[Ledger deliver transfer retire]
```

---

## 6. Core MRV loop

The nine-step domain loop replaces the 13-step wizard.

```mermaid
flowchart TD
    subgraph SETUP["One-time setup"]
        A1[Connect registry<br/>sandbox or live] --> A2[Onboard project]
        A2 --> A3[Pre-screen eligibility]
        A3 --> A4[Validate PDD plus LCA]
    end

    subgraph PERIOD["Each reporting period — continuous"]
        B1[Monitor quantify attach evidence] --> B2{Pre-submission gate}
        B2 --> B3[Document validation]
        B2 --> B4[AI anomaly scan]
        B3 -->|fail| B1
        B4 -->|fail| B1
        B3 -->|pass| B5[Assemble statement]
        B4 -->|pass| B5
        B5 --> B6[Submit to registry]
    end

    subgraph FEEDBACK["Registry feedback loop"]
        B6 --> C1[(Registry)]
        C1 -->|I2 status| C2[Lifecycle advances]
        C1 -->|I5 findings| C3[Issues inbox]
        C3 --> C4[Fix data or docs]
        C4 --> B2
        C3 --> C5[Resubmit]
        C5 --> C1
        C2 --> C6[Verified → Issued]
    end

    A4 --> B1
    C6 --> D1[[Ledger]]

    style B2 fill:#faf5ff,stroke:#805ad5,stroke-width:2px
    style B3 fill:#faf5ff,stroke:#805ad5
    style B4 fill:#faf5ff,stroke:#805ad5
```

---

## 7. Submission lifecycle

### 7.1 Normalized lifecycle spine

Shown on **Overview** and **Submissions & Status**. Labels come from the registry manifest.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> PreScreen: project created
    PreScreen --> Validation: eligibility pass
    Validation --> Monitoring: PDD LCA approved
    Monitoring --> Submitted: gate pass + submit
    Submitted --> InReview: registry accepts
    InReview --> Findings: VVB raises issues
    Findings --> InReview: resubmit
    InReview --> Verified: audit pass
    Verified --> Issued: credits minted
    Issued --> Monitoring: start next period
    Issued --> [*]: hand off to Ledger

    note right of Findings
        Badge on sidebar
        Portfolio needs attention
    end note

    note right of Submitted
        Submit gate enforces
        AI docs findings readiness
    end note
```

### 7.2 Submit gate (canonical conditions)

```mermaid
flowchart TD
    SUB["User clicks Submit"] --> G{Submit gate}

    G --> G1["AI: high risk = 0"]
    G --> G2["Docs: missing = 0"]
    G --> G3["Docs: invalid = 0"]
    G --> G4["Findings: critical open = 0"]
    G --> G5["Readiness: complete"]
    G --> G6["Registry connection OK"]

    G1 -->|fail| BLOCK["Blocked + link to Pre-flight"]
    G2 -->|fail| BLOCK2["Blocked + link to Evidence"]
    G3 -->|fail| BLOCK2
    G4 -->|fail| BLOCK3["Blocked + link to Finding"]
    G5 -->|fail| BLOCK4["Blocked + link to Overview"]
    G6 -->|fail| BLOCK5["Blocked + link to Settings"]

    G1 & G2 & G3 & G4 & G5 & G6 -->|all pass| OK["Submit enabled → Registry"]

    style G fill:#faf5ff,stroke:#805ad5,stroke-width:2px
    style OK fill:#f0fff4,stroke:#38a169
```

---

## 8. Differentiators as gates

AI anomaly detection and document validation are **continuous guardrails**, not buried wizard steps.

```mermaid
flowchart LR
    subgraph CONTINUOUS["Always on"]
        E1[Data edits] --> E2[Debounced AI scan]
        E3[Doc upload] --> E4[Validation checks]
        E2 --> HC[Overview Health card]
        E4 --> HC
    end

    subgraph SURFACES["Dedicated surfaces"]
        PF[Pre-flight panel<br/>severity groups · fix links]
        EV[Evidence center<br/>required checklist · consistency]
    end

    subgraph GATE["Hard gate at submit"]
        SG[useSubmitGate]
    end

    E2 --> PF
    E4 --> EV
    PF --> SG
    EV --> SG
    HC --> SG

    style PF fill:#faf5ff,stroke:#805ad5
    style EV fill:#faf5ff,stroke:#805ad5
    style SG fill:#fffaf0,stroke:#dd6b20,stroke-width:2px
```

### 8.1 AI anomaly flow

```mermaid
flowchart LR
    A[Period data changes] --> B[Trigger scan]
    B --> C[Risk model scores entries]
    C --> D{Findings?}
    D -->|none| E[Green 0 high risk]
    D -->|some| F[List by severity]
    F --> G[What · Why · Confidence · Where]
    G --> H[Fix in deep link]
    H --> A
    E & F --> I[Submit gate input]

    style F fill:#fffaf0,stroke:#dd6b20
```

### 8.2 Document validation flow

```mermaid
flowchart LR
    A[Upload document] --> B[Classify type]
    B --> C[Run checks]
    C --> D{Status}
    D -->|ok| E[Valid]
    D -->|gap| F[Required missing]
    D -->|bad| G[Expired mismatch unreadable]
    F & G --> H[Actionable feedback + CTA]
    E & F & G --> I[Submit gate input]

    style G fill:#fff5f5,stroke:#e53e3e
```

---

## 9. Registry feedback loop

### 9.1 Five registry interaction types

```mermaid
flowchart TB
    UI["Certify UI<br/>canonical nouns"]

    UI -->|I1| SUB["Data submission<br/>Platform → Registry"]
    UI <-->|I3| VAL["Validation<br/>Platform ⇄ Registry"]
    REG[(Registry API)] -->|I2| STAT["Status updates<br/>Registry → Platform"]
    REG -->|I4| VER["Verification<br/>Registry VVB → Platform"]
    REG <-->|I5| ISS["Issue management<br/>Registry VVB ⇄ Platform"]

    AD["RegistryAdapter"] --- UI
    AD --- REG

    style UI fill:#ebf8ff,stroke:#3182ce
    style AD fill:#fffaf0,stroke:#dd6b20
```

### 9.2 Submission sequence (adapter layer)

```mermaid
sequenceDiagram
    autonumber
    actor Maya as User Maya
    participant UI as MRV UI
    participant Gate as Submit gate
    participant AD as RegistryAdapter
    participant REG as Registry API

    Maya->>UI: Submit statement
    UI->>Gate: Check AI docs findings readiness
    alt gate fails
        Gate-->>Maya: Block + fix links
    else gate passes
        UI->>AD: submit statementId
        AD->>AD: Map canonical to registry payload
        AD->>REG: I1 create and submit
        REG-->>AD: accepted external_id
        AD-->>UI: Normalized submission
        UI-->>Maya: Lifecycle Submitted
    end

    Note over REG,AD: Async feedback
    REG-->>AD: I2 webhook in_review verified issued
    REG-->>AD: I5 finding created
    AD-->>UI: Status plus findings inbox
    UI-->>Maya: Badge sidebar portfolio
```

### 9.3 Findings → fix → resubmit

```mermaid
flowchart TD
    A[Finding received] --> B[Open finding detail]
    B --> C[Fix in deep link]
    C --> D[Correct data or replace doc]
    D --> E[Re-run AI plus doc checks]
    E --> F{All gates pass?}
    F -->|no| C
    F -->|yes| G[Reply or mark resolved]
    G --> H{Critical findings = 0?}
    H -->|no| B
    H -->|yes| I[Resubmit enabled]
    I --> J[Resubmit to registry]
    J --> K[(Registry re-reviews)]
```

---

## 10. Multi-registry architecture

### 10.1 Three-layer model

```mermaid
flowchart TB
    subgraph EXPERIENCE["Experience layer — registry agnostic"]
        N1[Project]
        N2[Reporting Period]
        N3[Entry]
        N4[Statement]
        N5[Evidence]
        N6[Submission]
        N7[Finding]
        N8[Credit]
    end

    subgraph ADAPTER["Adapter layer — one per registry"]
        IF["RegistryAdapter interface"]
        ISO[IsometricAdapter]
        PURO[PuroAdapter]
        VERRA[VerraGuardianAdapter]
        GS[GoldStandardAdapter]
        MAN["RegistryManifest<br/>terminology · lifecycle · capabilities"]
    end

    subgraph EXTERNAL["Registry APIs"]
        API1[Isometric Certify]
        API2[Puro dMRV Connect]
        API3[Hedera Guardian]
    end

    EXPERIENCE --> IF
    IF --> ISO & PURO & VERRA & GS
    MAN -.-> EXPERIENCE
    ISO --> API1
    PURO --> API2
    VERRA & GS --> API3

    style EXPERIENCE fill:#ebf8ff,stroke:#3182ce
    style ADAPTER fill:#fffaf0,stroke:#dd6b20
    style EXTERNAL fill:#f0fff4,stroke:#38a169
```

### 10.2 Tenancy model

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBER : has
    ORGANIZATION ||--o{ REGISTRY_CONNECTION : owns
    ORGANIZATION ||--o{ PROJECT : contains
    REGISTRY_CONNECTION ||--o{ PROJECT : binds
    PROJECT ||--o{ REPORTING_PERIOD : has
    REPORTING_PERIOD ||--o{ ENTRY : contains
    PROJECT ||--o{ STATEMENT : has
    STATEMENT ||--o{ SUBMISSION : generates
    SUBMISSION ||--o{ FINDING : receives

    ORGANIZATION {
        uuid tenant_id
        string name
    }
    REGISTRY_CONNECTION {
        string registry_id
        boolean sandbox
        string status
    }
    PROJECT {
        uuid registry_connection_id
        string lifecycle_stage
    }
```

---

## 11. Component map

React component hierarchy for the target experience. Extends existing V3 shell and Ledger design tokens.

```mermaid
flowchart TB
    APP["AppShell"]

    APP --> OSW[OrgSwitcher]
    APP --> PSW[ProjectSwitcher]
    APP --> RCC[RegistryContextChip]
    APP --> ROUTES[Routed surfaces]

    ROUTES --> PORT[PortfolioDashboard]
    PORT --> KPI[KpiCards]
    PORT --> NA[NeedsAttentionList]
    PORT --> PT[ProjectsTable]

    ROUTES --> PWS[ProjectWorkspace]
    PWS --> PSB[ProjectSidebar]
    PWS --> PO[ProjectOverview]
    PO --> LS[LifecycleStrip]
    PO --> NAB[NextActionBanner]
    PO --> HC[HealthCard]
    PO --> CPC[CurrentPeriodCard]

    PWS --> MON[MonitoringData]
    MON --> ETD[EntryDetail tabs]

    PWS --> QUANT[Quantification]
    PWS --> PEM[ProjectEmissions]
    PWS --> EC[EvidenceCenter]
    PWS --> PFP[PreflightPanel]
    PWS --> STMT[Statements]
    PWS --> SUBS[SubmissionsStatus]

    SUBS --> SGP[SubmitGatePanel]
    SUBS --> FIN[FindingsInbox]
    SUBS --> SH[SubmissionHistory]

    ROUTES --> LED[LedgerWorkspace]
    ROUTES --> SET[OrgSettings]

    subgraph HOOKS["Cross-cutting hooks"]
        H1[useRegistryManifest]
        H2[useSubmitGate]
        H3[useAnomalyScan]
        H4[useDocumentValidation]
        H5[useFindings]
        H6[useLifecycle]
    end

    PFP -.-> H3
    EC -.-> H4
    SUBS -.-> H2 & H5 & H6
    RCC -.-> H1

    style EC fill:#faf5ff,stroke:#805ad5
    style PFP fill:#faf5ff,stroke:#805ad5
    style SUBS fill:#fffaf0,stroke:#dd6b20
```

---

## 12. URL & deep-linking

Every surface is bookmarkable. Findings and blockers deep-link from Portfolio.

```mermaid
flowchart LR
    subgraph ORG_ROUTES["/o/:orgId"]
        R1["/projects → Portfolio"]
        R2["/p/:projectId/overview"]
        R3["/p/:projectId/monitoring?period="]
        R4["/p/:projectId/evidence"]
        R5["/p/:projectId/preflight"]
        R6["/p/:projectId/statements/:id"]
        R7["/p/:projectId/submissions?finding="]
        R8["/settings/registries"]
        R9["/ledger"]
    end

    PORT[Portfolio Needs attention] -->|Open| R7
    R7 --> FIND[Finding detail two-pane]
    FIND -->|Fix in| R4
    FIND -->|Fix in| R3

    style R7 fill:#fffaf0,stroke:#dd6b20,stroke-width:2px
```

---

## 13. Dashboard wireframe logic

How the two primary dashboards answer user questions.

```mermaid
flowchart TB
    subgraph PORTFOLIO["Portfolio — David"]
        P_Q1["How many projects blocked?"]
        P_Q2["What needs attention first?"]
        P_KPI["KPI cards"]
        P_ATT["Needs attention sorted by severity"]
        P_TBL["Projects table registry agnostic"]
        P_Q1 --> P_KPI
        P_Q2 --> P_ATT
        P_ATT --> P_TBL
    end

    subgraph OVERVIEW["Project Overview — Maya"]
        O_Q1["Where am I?"]
        O_Q2["What's wrong?"]
        O_Q3["What do I do next?"]
        O_LIFE["Lifecycle strip"]
        O_HEALTH["Health card AI docs methodology"]
        O_NEXT["Next action banner"]
        O_PERIOD["Current reporting period"]
        O_Q1 --> O_LIFE
        O_Q2 --> O_HEALTH
        O_Q3 --> O_NEXT
        O_LIFE --- O_PERIOD
    end

    PORTFOLIO -->|click project or finding| OVERVIEW
```

---

## 14. Implementation phases (visual roadmap)

```mermaid
gantt
    title Legacy removal and rollout
    dateFormat YYYY-MM-DD
    axisFormat %b %Y

    section Foundations
    RegistryAdapter plus manifest           :p0, 2026-07-01, 45d
    Tenant scoping registry_connections     :p0b, 2026-07-15, 30d

    section Promote workspace
    Certify as default landing              :p1, 2026-08-15, 30d
    Registry connect in Org Settings        :p1b, 2026-08-15, 30d

    section Differentiators
    Evidence Center doc validation          :p2, 2026-09-15, 30d
    Pre-flight AI gate                      :p2b, 2026-09-15, 30d

    section Close loop
    Submissions Status consolidated         :p3, 2026-10-15, 30d
    Webhook status ingestion                :p3b, 2026-10-15, 30d

    section Remove legacy
    Delete process wizard                   :milestone, p4, 2026-11-15, 0d

    section Scale
    Second registry PuroAdapter             :p5, 2026-11-15, 45d
```

---

## 15. Design system anchor

Visual consistency: reuse Ledger / V3 tokens across all new surfaces.

```mermaid
flowchart LR
    DS["Design system"]
    DS --> T1["Accent #ff6b35"]
    DS --> T2["Glass surfaces · 16px radius"]
    DS --> T3["V3PageHeader · V3DataTable"]
    DS --> T4["V3StatusBadge · V3EmptyState"]
    DS --> T5["Run checks sparkle CTA"]

    T1 & T2 & T3 & T4 & T5 --> ALL["All project workspace surfaces"]

    style DS fill:#fffaf0,stroke:#dd6b20,stroke-width:2px
```

---

## Appendix — diagram index

| # | Diagram | Mermaid type | Source § |
|---|---------|--------------|----------|
| 1 | Vision at a glance | flowchart | §1, §8 |
| 2 | Problem mind map | mindmap | §3 |
| 3 | Capability migration | flowchart | §10 |
| 4 | Information architecture | flowchart | §10 |
| 5 | App shell layout | block-beta | §11 |
| 6 | Nav guard states | flowchart | §11.2 |
| 7 | Persona quadrant | quadrantChart | §9 |
| 8 | Maya journey | journey | §13.1 |
| 9 | Cross-persona flows | flowchart | §13.3–13.4 |
| 10 | Core MRV loop | flowchart | §6, §14 |
| 11 | Lifecycle state machine | stateDiagram | §18.1 |
| 12 | Submit gate | flowchart | §18.4 |
| 13 | Differentiators | flowchart | §16–17 |
| 14 | Registry interactions | flowchart + sequence | §6–7, §15 |
| 15 | Findings resubmit | flowchart | §18.3 |
| 16 | Multi-registry layers | flowchart + erDiagram | §7, §19 |
| 17 | Component hierarchy | flowchart | §21 |
| 18 | URL deep links | flowchart | §19.3 |
| 19 | Dashboard logic | flowchart | §12 |
| 20 | Implementation Gantt | gantt | §23 |

---

*Generated from [`dmrv-certify-product-redesign.md`](./dmrv-certify-product-redesign.md). Render in any Mermaid-compatible viewer (GitHub, VS Code, Notion, Mermaid Live Editor).*
