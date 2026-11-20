// Shared by the admin page and the Safi page (UI Kit): the reason-plus-button control and the recovery clock.
// Recovery (SPEC.md 2.4): Jira admins and members of the configured approver and AP groups.
import React, { useState } from 'react';
import { useLatest, firstMissing } from './formCheck.js';
import { Box, Button, CodeBlock, EmptyState, Inline, Lozenge, Stack, Text, Textfield, xcss } from '@forge/react';

const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });

// A reason field plus one button: every admin decision here is recorded with a reason.
// The first click always acts (formCheck.js). A refusal from onSubmit (a rejected promise) shows next to the button.
export const ReasonAction = ({ label, placeholder, appearance = 'primary', onSubmit, disabled = false, check = () => null }) => {
  const [, reasonRef, setReason] = useLatest('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const go = () => {
    const missing = check() ?? firstMissing([[reasonRef.current.trim(), 'Type a reason first.']]);
    if (missing) { setNote(missing); return; }
    setNote(null);
    setBusy(true);
    // An unknown outcome is handled by the caller (readRetry.js); a note here is a refusal or a check.
    Promise.resolve(onSubmit(reasonRef.current.trim())).catch((e) => setNote(e?.message ?? "Safi didn't confirm this. Reload and look before trying again.")).finally(() => setBusy(false));
  };
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="end" shouldWrap>
        <Textfield name={label} placeholder={placeholder} onChange={(e) => setReason(e.target.value)} />
        <Button appearance={appearance} isDisabled={disabled || busy} onClick={go}>{busy ? 'Saving...' : label}</Button>
      </Inline>
      {note && <Text size="small" color="color.text.danger">{note}</Text>}
    </Stack>
  );
};

// Recovery clock (SPEC.md 2.4): a payment already sent to a wrong account. Safi drafts; a person sends.
export const Recovery = ({ recoveries, act }) => {
  const [, fRef, setF] = useLatest({ reference: '', amount: '', currency: '', sentOn: '', wrongAccountLast4: '', payeeName: '', reason: '' });
  const [note, setNote] = useState(null);
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));
  const start = () => {
    const f = fRef.current;
    const missing = firstMissing([[f.reference.trim(), 'Type the work item key.'], [f.amount.trim(), 'Type the amount.'], [f.currency.trim(), 'Type the currency.'], [f.sentOn.trim(), 'Type the date it was sent.'], [f.reason.trim(), 'Say how it was found.']]);
    setNote(missing);
    if (!missing) act('startRecovery', f);
  };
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
          <Inline space="space.100" alignBlock="center" shouldWrap><Button appearance="danger" onClick={start}>Start 72-hour recovery clock</Button>{note && <Text size="small" color="color.text.danger">{note}</Text>}</Inline>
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

