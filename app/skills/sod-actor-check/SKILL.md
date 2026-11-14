---
name: sod-actor-check
description: Decide whether an actor may take a role on a Safi payment-verification case, using Safi's separation-of-duties rules, where an agent acting for a person counts as that person.
allowed-tools: check-role-eligibility
---

# Separation-of-duties actor check

Use this skill whenever someone asks whether a person, or an agent, may act on a Safi case: request a change, make the callback (verifier), or give one of the two approvals (approver1, approver2).

Steps:

1. Call `check-role-eligibility` with the work item key, the role, and the other person's account id if the question is about someone else.
2. Report the answer in this order: the role, eligible or not, and the reason returned.
3. Always state the agent rule: an agent acting for someone counts as that person, so an agent asked by the requester counts as the requester, and no agent can ever take a deciding role.

The rules the action applies:

- The requester, the verifier and the two approvers must be four different people.
- Only a resolved person can verify or approve. Agents, apps, automation, customers and unknown accounts never can.
- Someone who filed a payroll change for another person cannot decide it.
- These rules are enforced by Safi's own screens. This skill only explains them; it never changes a case.
