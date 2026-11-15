// Shared by the admin page and the Safi page (UI Kit): the reason-plus-button control and the recovery clock.
// Recovery (SPEC.md 2.4): Jira admins and members of the configured approver and AP groups.
import React, { useState } from 'react';
import { Box, Button, CodeBlock, EmptyState, Inline, Lozenge, Stack, Text, Textfield, xcss } from '@forge/react';

const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });

// A reason field plus one button: every admin decision here is recorded with a reason.
export const ReasonAction = ({ label, placeholder, appearance = 'primary', onSubmit, disabled = false }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Inline space="space.100" alignBlock="end" shouldWrap>
      <Textfield name={label} placeholder={placeholder} onChange={(e) => setReason(e.target.value)} />
      <Button appearance={appearance} isDisabled={disabled || busy || !reason.trim()} onClick={() => { setBusy(true); onSubmit(reason).finally(() => setBusy(false)); }}>{busy ? 'Saving...' : label}</Button>
    </Inline>
  );
};

// Recovery clock (SPEC.md 2.4): a payment already sent to a wrong account. Safi drafts; a person sends.
export const Recovery = ({ recoveries, act }) => {
  const [f, setF] = useState({ reference: '', amount: '', currency: '', sentOn: '', wrongAccountLast4: '', payeeName: '', reason: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ready = f.reference && f.amount && f.currency && f.sentOn && f.reason.trim();
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">If a payment was already sent to a wrong account, every hour counts. Start the 72-hour clock: Safi drafts the bank recall request, the IC3 complaint checklist and an internal notice. Safi sends nothing; you send each one and mark it done. The 72 hours is Safi's internal deadline, not an IC3 rule.</Text>
      <Box xcss={card}>
        <Stack space="space.100">
          <Inline space="space.100" shouldWrap>
            <Textfield name="reference" placeholder="Work item key, e.g. MC-42" onChange={set('reference')} />
            <Textfield name="payeeName" placeholder="Intended payee" onChange={set('payeeName')} />
          </Inline>
          <Inline space="space.100" shouldWrap>
            <Textfield name="amount" placeholder="Amount, e.g. 48250.00" onChange={set('amount')} />
            <Textfield name="currency" placeholder="Currency, e.g. GBP" onChange={set('currency')} />
            <Textfield name="sentOn" placeholder="Sent on YYYY-MM-DD" onChange={set('sentOn')} />
            <Textfield name="wrongAccountLast4" placeholder="Last 4 digits only" onChange={set('wrongAccountLast4')} />
          </Inline>
          <Textfield name="reason" placeholder="How it was found, e.g. the supplier says they never received it" onChange={set('reason')} />
          <Inline><Button appearance="danger" isDisabled={!ready} onClick={() => act('startRecovery', f)}>Start 72-hour recovery clock</Button></Inline>
        </Stack>
      </Box>
      {recoveries.length === 0 && <EmptyState header="No recoveries" description="Nothing has been reported as sent to a wrong account." />}
      {recoveries.map((r) => (
        <Box key={r.id} xcss={card}>
          <Stack space="space.150">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Lozenge appearance={r.closed ? 'success' : r.overdue ? 'removed' : 'inprogress'} isBold>{r.closed ? 'Closed' : r.overdue ? 'Deadline passed' : `${r.hoursLeft} hours left`}</Lozenge>
              <Text weight="semibold">{r.reference}: {r.amount}, sent {r.sentOn}{r.account ? `, to ${r.account}` : ''}</Text>
            </Inline>
            <Text size="small" color="color.text.subtle">Started {r.startedAt}. Deadline {r.deadline}.</Text>
            {r.steps.map((s) => (
              <Stack key={s.step} space="space.050">
                <Inline space="space.100" alignBlock="center"><Lozenge appearance={s.done ? 'success' : 'default'}>{s.done ? 'Done' : 'To do'}</Lozenge><Text weight="medium">{s.label}</Text></Inline>
                {!s.done && !r.closed && (
                  <Stack space="space.050">
                    <CodeBlock language="text" text={r.drafts[s.step]} />
                    <ReasonAction label="Mark done" placeholder="What you did, e.g. the bank's reference" onSubmit={(note) => act('markRecoveryStep', { id: r.id, step: s.step, note })} />
                  </Stack>
                )}
              </Stack>
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
};

