# Phase 0 — Module capability matrix
Date: 2026-11-30. Status: static inspection only. Live Odoo reuse/configure/extend/new decisions are unknown until D01/D02 are resolved. Severity is prospective business impact, not proof of a production defect.

| Domain | Local evidence | Disposition / classification | Severity | Proposed business owner |
| --- | --- | --- | --- | --- |
| Sales/demand | orders and forecasting services, shared contracts | Local extension candidate; live capability unknown / unverified concern | High | Sales Manager |
| Procurement/Finance approvals | procurement service, budget decisions | Local reuse candidate; Odoo configuration unknown / unverified concern | High | Procurement + Finance |
| Incoming QC | incoming.service.ts; materials/incoming.ts | Extend candidate: single lot-wide review lacks separate physical/lab and partial QA release / local new enhancement | Critical | QA + Warehouse |
| Production QC | manufacturing/gates.ts; quality.service.ts | Local reuse candidate; live gate behavior unknown / unverified concern | Critical | Production + QA |
| Final QA | release.service.ts | Local reuse candidate; CoA enhancement needed locally / new enhancement | Critical | QA Manager |
| Shelf life and delivery QA | shipping/eligibility.ts checks released receipts; no shelf-life model found | New locally; installed Odoo capability unknown / new enhancement | Critical | QA + Dispatch |
| Rework | ReworkAuthorization, disposition, retest source | Extend locally for quantity-bearing multi-source genealogy / new enhancement | High | QA + Production |
| CAPA/complaints/documents/calibration | No complete lifecycle found in schema/module inventory | New locally; Odoo unknown / new enhancement | High | QA Manager |
| GL/AR/AP/banking/treasury | No authoritative accounting models/services identified; budget approval is not GL | Unknown; reuse native Odoo after verification / unverified concern | Critical | Finance Manager |
| Maintenance | WorkCenter/planning capacity inputs | Full maintenance lifecycle unknown / unverified concern | High | Maintenance Manager |
| HR/payroll | attendance menu permission does not establish implementation | Unknown / unverified concern | High | HR + Finance |
| Automation | No supported Windows gateway identified | Unknown; new integration only after vendor evidence / unverified concern | Critical | Plant Engineer |
| Notifications | policy/service and HTTP suite; dirty current work | Local reuse candidate; live delivery unknown / unverified concern | High | IT + department heads |
| Dashboards/reports | dashboard module, EnterpriseUI; reporting WIP | Extend candidate, financial reconciliation unknown / unverified concern | High | CEO + Finance |
| Company security/audit | AccessGuard, role policy, AuditEntry; no company model found | Extend locally; Odoo ACLs unknown / unverified concern | Critical | Company IT owner |

Source paths are under apps/api/src, apps/api/prisma/schema.prisma, apps/web/src and packages/shared/src. Test presence does not equal executed verification. No verified live defect, configuration gap or usability gap is assigned without reproduction evidence. Unknowns and decision dates are tracked in the central register.

