// Defaults for week 1. Admin settings (SPEC.md 2.2 step 15) replace these later.
export const CONFIG = Object.freeze({
  productName: 'Safi',
  productTitle: 'Safi: Payment Verification', // full title: Devpost, app listing, page headings
  contactMinAgeDays: 14, // callbacks use only contacts on file at least this long (rule 4)
  firstPaymentWatchDays: 30, // SPEC.md 2.2 step 11
  recoveryClockHours: 72, // SPEC.md 2.4
  // Jira groups (names) whose members may start and work a recovery clock, besides Jira admins (SPEC.md 2.4,
  // decided by Eddy 2026-11-14). Admin settings (SPEC.md 2.2 step 15) will set these; until then they are
  // empty, so only Jira admins qualify. Membership is checked per user and fails closed.
  groups: Object.freeze({ approver: Object.freeze([]), ap: Object.freeze([]) }),
  agentName: 'Safi Analyst',
  // Judge mode banner, Eddy's wording (2026-11-14). Shown on every Safi surface while demo mode is on.
  demoBanner: "Demo mode. These cases and people are sample data. Safi's rules run exactly as they would for real. Demo mode switches off for good after your first real import.",
  paymentRun: Object.freeze({
    issueTypeName: 'Payment run',
    statuses: Object.freeze({ draft: 'Draft', approved: 'Approved', released: 'Released' })
  }),
  // JSM request type names (SPEC.md 2.2 step 1) mapped to case types.
  requestTypes: Object.freeze({
    'Change supplier bank details': 'VENDOR_BANK_CHANGE',
    'Change supplier contact': 'VENDOR_CONTACT_CHANGE',
    'New supplier': 'NEW_VENDOR',
    'Change my payroll bank account': 'PAYROLL_BANK_CHANGE',
    'Reactivate supplier': 'DORMANT_REACTIVATION'
  })
});

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
