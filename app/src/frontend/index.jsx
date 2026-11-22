// Safi case panel (jira:issuePanel, UI Kit). DESIGN.md section 5: state first, the reason, the five
// steps, the people chain, one primary action, then the timeline with person and agent badges.
// Every action here is checked again by the gate in the resolver; the panel only offers.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Checkbox, DynamicTable, EmptyState, Heading, Inline, Lozenge, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle,
  ModalTransition, ProgressTracker, SectionMessage, Spinner, Stack, Text, TextArea, User, UserPicker, xcss
} from '@forge/react';
import { invoke, router } from '@forge/bridge';
import { useLatest, firstMissing } from './formCheck.js';
import { callbackPath } from './callbackRoute.js';
import { withReadRetry, readWithRetry, makeCallOnce, isOutcomeUnknown, reportWriteError, nothingChanged } from './readRetry.js';
import { CASE_STATE, RUN_STAGE, PAYEE_STATUS, label as statusLabel, demoTags, money, heldByOthersText, days } from './labels.js';

const STATE = CASE_STATE;
const TYPE = { VENDOR_BANK_CHANGE: 'Supplier bank change', VENDOR_CONTACT_CHANGE: 'Supplier contact change', PAYROLL_BANK_CHANGE: 'Payroll bank change', NEW_VENDOR: 'New supplier', DORMANT_REACTIVATION: 'Supplier reactivation' };

const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });
const label = xcss({ minWidth: '120px' });

// Network failures read "Safi couldn't be reached."; every reason ends with a full stop (readRetry.js).
const callOnce = makeCallOnce(invoke);
// Reads time out after 8 s and are tried once more (cold first load, 2026-11-16); actions are never retried.
const call = withReadRetry(callOnce);

const Row = ({ name, children }) => (
  <Inline space="space.200" alignBlock="center">
    <Box xcss={label}><Text size="small" color="color.text.subtlest">{name}</Text></Box>
    {children}
  </Inline>
);

const Person = ({ p }) => {
  if (!p.accountId) return <Text color="color.text.subtlest">Not yet</Text>;
  if (p.isCustomer) return <Text>{p.displayName ?? 'Customer'} (customer)</Text>;
  if (p.isDemoPerson) return <Inline space="space.050" alignBlock="center"><Text>{p.displayName}</Text><Lozenge appearance="new">Demo person</Lozenge></Inline>;
  return <User accountId={p.accountId} />;
};

const Contacts = ({ contacts }) => (
  <Stack space="space.050">
    {contacts.length === 0 && <Text color="color.text.subtlest">No contact on file</Text>}
    {contacts.map((c) => (
      <Inline key={c.contactId} space="space.100" alignBlock="center">
        <Text>{c.kind === 'PHONE' ? 'Phone' : 'Email'}, on file {days(c.ageDays)}</Text>
        {c.selectable ? <Lozenge appearance="success">Callable</Lozenge> : <Lozenge appearance="inprogress">{c.reason.includes('cooling') ? 'Cooling off' : c.reason}</Lozenge>}
      </Inline>
    ))}
  </Stack>
);

const Timeline = ({ rows }) => (
  <DynamicTable
    head={{ cells: [{ key: 'when', content: 'When' }, { key: 'who', content: 'Who' }, { key: 'what', content: 'What happened' }] }}
    rows={rows.map((r) => ({
      key: String(r.seq),
      cells: [
        { key: 'when', content: <Text size="small">{r.when}</Text> },
        { key: 'who', content: (
          <Stack space="space.050">
            {r.accountId ? <User accountId={r.accountId} /> : <Text>{r.actor}</Text>}
            <Lozenge appearance={r.appearance}>{r.badge}</Lozenge>
          </Stack>
        ) },
        { key: 'what', content: (
          <Stack space="space.050">
            <Text weight="medium">{r.text}{r.newValue ? ` ${r.newValue}` : ''}</Text>
            {r.outcome
              ? <Inline space="space.100" alignBlock="center" shouldWrap><Lozenge appearance="danger">{r.outcome}</Lozenge><Text size="small" color="color.text.subtle">{r.reason}</Text></Inline>
              : r.reason && <Text size="small" color="color.text.subtle">{r.reason}</Text>}
          </Stack>
        ) }
      ]
    }))}
    rowsPerPage={8}
    emptyView={<Text>No activity yet.</Text>}
  />
);

// One decision dialog for approve, reject and clear-fraud-hold: explicit re-confirmation plus a reason.
const Decision = ({ kind, c, onClose, onDone, onUnknown }) => {
  const [confirmed, confirmedRef, setConfirmed] = useLatest(false);
  const [fraud, fraudRef, setFraud] = useLatest(false);
  const [, reasonRef, setReason] = useLatest('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const cfg = {
    approve: { title: `Approve the change for ${c.payee?.name ?? 'this payee'}`, confirm: `I approve this ${TYPE[c.type]?.toLowerCase() ?? 'change'}. Meaning: "${c.meanings.approve}".`, button: 'Approve', fn: 'approve', payload: { meaning: c.meanings.approve } },
    reject: { title: 'Reject this change', confirm: 'I reject this change. The payee keeps its current verified details.', button: 'Reject', fn: 'reject', payload: {} },
    clearFraud: { title: 'Clear the fraud hold', confirm: `I reviewed this case and clear the fraud hold. Meaning: "${c.meanings.clearFraud}".`, button: 'Clear fraud hold', fn: 'approveFraudReview', payload: { meaning: c.meanings.clearFraud } }
  }[kind];
  const submit = () => {
    const missing = firstMissing([[confirmedRef.current, 'Tick the box to confirm first.'], [reasonRef.current.trim(), 'Type a reason first.']]);
    if (missing) { setError(missing); return; }
    setError(null);
    setBusy(true);
    call(cfg.fn, { caseId: c.caseId, reconfirm: confirmedRef.current, reason: reasonRef.current.trim(), fraudSuspected: fraudRef.current, ...cfg.payload })
      .then(() => onDone()).catch((e) => (isOutcomeUnknown(e) ? onUnknown(e) : setError(e.message))).finally(() => setBusy(false));
  };
  return (
    <Modal onClose={onClose} label={cfg.title}>
      <ModalHeader><ModalTitle>{cfg.title}</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
          <Checkbox label={cfg.confirm} isChecked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          {kind === 'reject' && <Checkbox label="Fraud suspected: keep the payee held and open a fraud review" isChecked={fraud} onChange={(e) => setFraud(e.target.checked)} />}
          <TextArea placeholder="Reason (recorded in the ledger)" onChange={(e) => setReason(e.target.value)} />
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>Cancel</Button>
        <Button appearance={kind === 'approve' || kind === 'clearFraud' ? 'primary' : 'danger'} onClick={submit} isDisabled={busy}>{busy ? 'Saving...' : cfg.button}</Button>
      </ModalFooter>
    </Modal>
  );
};

const NextStep = ({ c, reload, fail }) => {
  const [dialog, setDialog] = useState(null);
  const [other, setOther] = useState(null);
  const next = c.next;
  const assign = (verifierAccountId) => call('assignVerifier', { caseId: c.caseId, verifierAccountId }).then(reload).catch(fail);
  return (
    <Stack space="space.150">
      {next.waiting && <Text color="color.text.subtle">{next.waiting}</Text>}
      {next.explanation && <Text size="small" color="color.text.subtlest">{next.explanation}</Text>}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {next.primary === 'ASSIGN_VERIFIER' && <Button appearance="primary" onClick={() => assign(null)}>Assign me as verifier</Button>}
        {next.primary === 'OPEN_CALLBACK' && <Button appearance="primary" iconBefore="hipchat-dial-out" onClick={() => router.navigate({ target: 'module', moduleKey: c.callbackModuleKey, path: callbackPath(c.caseId) })}>Open callback screen</Button>}
        {next.primary === 'APPROVE' && <Button appearance="primary" onClick={() => setDialog('approve')}>{next.label}</Button>}
        {next.primary === 'CLEAR_FRAUD_HOLD' && <Button appearance="primary" onClick={() => setDialog('clearFraud')}>{next.label}</Button>}
        {next.canReject && <Button appearance="subtle" onClick={() => setDialog('reject')}>Reject</Button>}
      </Inline>
      {next.primary === 'ASSIGN_VERIFIER' && (
        <Inline space="space.100" alignBlock="end">
          <UserPicker label="Or assign someone else" name="verifier" placeholder="Choose a colleague who is not the requester" onChange={(u) => setOther(u?.id ?? null)} />
          <Button isDisabled={!other} onClick={() => assign(other)}>Assign</Button>
        </Inline>
      )}
      <ModalTransition>
        {dialog && <Decision kind={dialog} c={c} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload(); }} onUnknown={(e) => { setDialog(null); fail(e); }} />}
      </ModalTransition>
    </Stack>
  );
};

// Payment run check (gate rows 10 to 12). Blocked lines first, control totals, one primary action.
const BLOCK_TEXT = {
  B1_FILE_CHANGED: 'File changed since approval', B2_SNAPSHOT_MISMATCH: 'Differs from the approved file', B3_REGISTRY_MISMATCH: 'Account not verified for this payee',
  B4_PAYEE_ON_HOLD: 'Payee on hold', B5_UNKNOWN_VENDOR: 'Unknown vendor', B6_SPLIT_VENDOR_ACCOUNT: 'Account used by another vendor', B7_FIRST_PAYMENT_UNCONFIRMED: 'First payment needs a confirmation',
  B8_PAYEE_NOT_ACTIVE: 'Payee not active', DUPLICATE_PAYMENT_ID: 'Duplicate payment id', APPROVER_IS_CREATOR: 'Creator cannot approve', APPROVER_NOT_HUMAN: 'Needs a named person'
};
// Short lozenge labels (browser session 2026-11-15: long labels were cut off); the full reason sits beside them.
const BLOCK_SHORT = {
  B1_FILE_CHANGED: 'File changed', B2_SNAPSHOT_MISMATCH: 'Differs', B3_REGISTRY_MISMATCH: 'Not verified', B4_PAYEE_ON_HOLD: 'On hold', B5_UNKNOWN_VENDOR: 'Unknown',
  B6_SPLIT_VENDOR_ACCOUNT: 'Shared account', B7_FIRST_PAYMENT_UNCONFIRMED: 'Confirm first', B8_PAYEE_NOT_ACTIVE: 'Not active', DUPLICATE_PAYMENT_ID: 'Duplicate', APPROVER_IS_CREATOR: 'Creator', APPROVER_NOT_HUMAN: 'Needs a person'
};

const RunConfirm = ({ title, body, button, needsReason, onClose, onSubmit, onUnknown }) => {
  const [ok, okRef, setOk] = useLatest(false);
  const [, reasonRef, setReason] = useLatest('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = () => {
    const missing = firstMissing([[okRef.current, 'Tick the box to confirm first.'], [!needsReason || reasonRef.current.trim(), 'Type a reason first.']]);
    if (missing) { setError(missing); return; }
    setError(null);
    setBusy(true);
    onSubmit(reasonRef.current.trim()).catch((e) => (isOutcomeUnknown(e) ? onUnknown(e) : setError(e.message))).finally(() => setBusy(false));
  };
  return (
    <Modal onClose={onClose} label={title}>
      <ModalHeader><ModalTitle>{title}</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
          <Checkbox label={body} isChecked={ok} onChange={(e) => setOk(e.target.checked)} />
          {needsReason && <TextArea placeholder="How you checked it (recorded in the ledger)" onChange={(e) => setReason(e.target.value)} />}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>Cancel</Button>
        <Button appearance="primary" onClick={submit} isDisabled={busy}>{busy ? 'Saving...' : button}</Button>
      </ModalFooter>
    </Modal>
  );
};

const RunPanel = ({ run, reload, fail }) => {
  const [dialog, setDialog] = useState(null);
  const [stageLoz, stageLabel] = RUN_STAGE[run.state] ?? ['default', run.state];
  const header = (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center"><Lozenge appearance={stageLoz} isBold>{stageLabel}</Lozenge><Text size="small" color="color.text.subtle">Payment run</Text></Inline>
      <Heading size="medium">Payment run check</Heading>
    </Stack>
  );
  if (!run.file) return <Stack space="space.200">{header}<EmptyState header="Attach the payment file" description="Attach the CSV exported from your ERP (columns payment_id, vendor_id, payee_name, account_scheme, account, bank_code, amount, currency, value_date). Safi checks every line against the verified registry." /></Stack>;
  if (run.file.tooLarge) return <Stack space="space.200">{header}<SectionMessage appearance="error"><Text>{run.file.name} is larger than 1 MB. Split the run into smaller files.</Text></SectionMessage></Stack>;
  const ch = run.check;
  if (ch.parseErrors.length) {
    return (
      <Stack space="space.200">{header}
        <SectionMessage appearance="error" title={`${run.file.name} has ${ch.parseErrors.length} problem${ch.parseErrors.length === 1 ? '' : 's'}`}>
          <Stack space="space.050">{ch.parseErrors.slice(0, 10).map((e, i) => <Text key={i}>Line {e.line}, {e.column}: {e.message}</Text>)}</Stack>
        </SectionMessage>
        <Text>Fix the file in your ERP export and attach it again. Nothing can be approved until it parses.</Text>
      </Stack>
    );
  }
  const blocked = ch.lines.filter((l) => !l.ok);
  const sorted = [...blocked, ...ch.lines.filter((l) => l.ok)];
  const act = (fn, extra = {}) => call(fn, extra).then(() => { setDialog(null); reload(); });
  const next = run.next;
  return (
    <Stack space="space.250">
      {header}
      <SectionMessage appearance={ch.ok ? 'success' : run.state === 'RELEASED' ? 'success' : 'error'}>
        <Text>{run.state === 'RELEASED' ? next.waiting : ch.ok
          ? `All ${ch.lines.length} lines match a verified account. ${run.state === 'APPROVED' ? 'Ready to release.' : 'Ready to approve.'}`
          : `${blocked.length} of ${ch.lines.length} lines can't be paid${ch.runBlocks.length ? `, and ${ch.runBlocks.map((b) => BLOCK_TEXT[b.code] ?? b.code).join(', ').toLowerCase()}` : ''}. Nothing can be ${run.state === 'APPROVED' ? 'released' : 'approved'} until they are fixed.`}</Text>
      </SectionMessage>
      <Box xcss={card}>
        <Stack space="space.100">
          <Row name="File"><Text>{run.file.name}</Text></Row>
          <Row name="Control totals"><Text weight="semibold">{Object.entries(ch.totals).map(([cur, amt]) => money(amt, cur)).join(' + ') || 'n/a'}</Text></Row>
          <Row name="File hash"><Text size="small">{ch.fileHash.slice(0, 16)}...</Text></Row>
          {run.approvedHash && <Row name="Approved hash"><Text size="small">{run.approvedHash.slice(0, 16)}... {run.approvedHash === ch.fileHash ? '(same file)' : '(different file)'}</Text></Row>}
        </Stack>
      </Box>
      <DynamicTable
        caption={`${ch.lines.length} payment lines`}
        head={{ cells: [{ key: 'id', content: 'Payment' }, { key: 'payee', content: 'Payee' }, { key: 'acct', content: 'Account' }, { key: 'amt', content: 'Amount' }, { key: 'res', content: 'Result' }] }}
        rows={sorted.map((l) => ({ key: l.payment_id, cells: [
          { key: 'id', content: <Text>{l.payment_id}</Text> },
          { key: 'payee', content: <Stack space="space.0"><Text>{l.payee_name}</Text><Text size="small" color="color.text.subtlest">{l.vendor_id}</Text></Stack> },
          { key: 'acct', content: <Text>{l.scheme} {l.account_masked}</Text> },
          { key: 'amt', content: <Text>{money(l.amount, l.currency)}</Text> },
          { key: 'res', content: l.ok ? <Lozenge appearance="success">Matches</Lozenge> : <Stack space="space.050">{l.blocks.map((b) => <Inline key={b.code} space="space.050" alignBlock="center" shouldWrap><Lozenge appearance={b.code.startsWith('B7') ? 'inprogress' : 'removed'}>{BLOCK_SHORT[b.code] ?? 'Blocked'}</Lozenge><Text size="small">{BLOCK_TEXT[b.code] ?? b.code}</Text></Inline>)}</Stack> }
        ] }))}
        rowsPerPage={10}
      />
      {next?.waiting && <Text color="color.text.subtle">{next.waiting}</Text>}
      <Inline space="space.100" shouldWrap>
        {next?.primary === 'APPROVE_RUN' && <Button appearance="primary" isDisabled={next.disabled} onClick={() => setDialog('approve')}>{next.label}</Button>}
        {next?.primary === 'RELEASE_RUN' && <Button appearance="primary" isDisabled={next.disabled} onClick={() => setDialog('release')}>{next.label}</Button>}
        {run.canConfirmFirstPayments && run.needsConfirm.map((id) => <Button key={id} onClick={() => setDialog(`confirm:${id}`)}>Confirm first payment {id}</Button>)}
      </Inline>
      <ModalTransition>
        {dialog === 'approve' && <RunConfirm title="Approve this payment run" body={`I checked this file. ${ch.lines.length} lines, ${Object.entries(ch.totals).map(([c, a]) => money(a, c)).join(' + ')}.`} button="Approve" onClose={() => setDialog(null)} onUnknown={(e) => { setDialog(null); fail(e); }} onSubmit={() => act('approveRun')} />}
        {dialog === 'release' && <RunConfirm title="Release this payment run" body="I will upload exactly this file to the bank and match the control totals." button="Release" onClose={() => setDialog(null)} onUnknown={(e) => { setDialog(null); fail(e); }} onSubmit={() => act('releaseRun')} />}
        {dialog?.startsWith('confirm:') && <RunConfirm title={`Confirm first payment ${dialog.slice(8)}`} body="This is the first payment to a newly verified account. I confirmed it is expected." button="Confirm" needsReason onClose={() => setDialog(null)} onUnknown={(e) => { setDialog(null); fail(e); }} onSubmit={(reason) => act('confirmFirstPayment', { paymentId: dialog.slice(8), reason })} />}
      </ModalTransition>
      <Stack space="space.100"><Heading size="xsmall">Activity</Heading><Timeline rows={run.timeline} /></Stack>
    </Stack>
  );
};

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // A failed write (refused, or not confirmed in time): readRetry.js failureMessage / reportWriteError.
  const [notice, setNotice] = useState(null);
  const [chain, setChain] = useState(null);
  const [busy, setBusy] = useState(false);

  const [slow, setSlow] = useState(false);
  const load = () => readWithRetry(() => callOnce('getPanel'), { onSlow: () => setSlow(true) }).then((d) => { setData(d); setError(null); setNotice(null); setSlow(false); return true; }).catch((e) => { setError(e.message); setSlow(false); return false; });
  // An unknown write is checked by reading the case again: the panel then shows what Safi recorded.
  const fail = (e) => reportWriteError(e, { show: setNotice, reread: () => load().then((ok) => { if (!ok) throw new Error('not re-read'); }) });
  const noticeBox = notice && <SectionMessage appearance={notice.appearance} title={notice.title}><Text>{notice.text}</Text></SectionMessage>;
  useEffect(() => { load(); }, []);
  const verify = () => call('verifyChain').then(setChain).catch((e) => setError(e.message));
  const demo = () => { setBusy(true); call('loadDemoData').then(load).catch(fail).finally(() => setBusy(false)); };

  if (!data && !error) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>{slow ? 'Still loading. Safi can take a few more seconds after a quiet period; trying again.' : 'Loading the Safi case...'}</Text></Inline>;
  if (!data) return <SectionMessage appearance="error" title="Safi could not load this case"><Text>{nothingChanged(error)} Reload the page to try again.</Text></SectionMessage>;
  const c = data.case;
  // Kill switch and open alarms (SPEC.md 6.7): shown on every Safi panel.
  const demoBanner = data.controls?.demoBanner ? <SectionMessage appearance="discovery" title="Demo mode"><Text>{data.controls.demoBanner.replace(/^Demo mode\. /, '')}</Text></SectionMessage> : null;
  const controlBanner = (data.controls?.frozen || data.controls?.alarms?.length) ? (
    <SectionMessage appearance="error" title={data.controls.frozen ? 'All releases are frozen' : 'Safi alarm'}>
      <Stack space="space.050">
        {data.controls.frozen && <Text>Nothing can be approved, released or paid until two Jira admins lift the freeze on the Safi admin page.</Text>}
        {data.controls.alarms.slice(0, 3).map((a, i) => <Text key={i}>{a}</Text>)}
      </Stack>
    </SectionMessage>
  ) : null;

  if (!c) {
    return (
      <Stack space="space.200">
        {demoBanner}
        {controlBanner}
        {error && <SectionMessage appearance="error" title="That didn't go through"><Text>{nothingChanged(error)}</Text></SectionMessage>}
        {noticeBox}
        {data.run?.isPaymentRun
          ? <RunPanel run={data.run} reload={load} fail={fail} />
          : data.run
          ? (<Stack space="space.100"><Heading size="small">Payment run activity</Heading><Timeline rows={data.run.timeline} /></Stack>)
          : (<EmptyState
              header="No Safi case on this work item"
              description={data.registry.vendors === 0
                ? 'Safi opens a case automatically when a payment-detail change is requested. The registry is empty.'
                : `Safi opens a case automatically when a payment-detail change is requested. ${data.registry.vendors} payees are in the registry.`}
              primaryAction={data.canLoadDemo ? <Button appearance="primary" onClick={demo} isDisabled={busy}>{busy ? 'Loading...' : 'Load demo data'}</Button> : undefined}
            />)}
      </Stack>
    );
  }

  const st = STATE[c.state] ?? { label: c.state, lozenge: 'default', banner: 'information' };
  const verified = c.accounts[0];
  return (
    <Stack space="space.250">
      {demoBanner}
      {controlBanner}
      {error && <SectionMessage appearance="error" title="That didn't go through"><Text>{nothingChanged(error)}</Text></SectionMessage>}
      {noticeBox}
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={st.lozenge} isBold>{st.label}</Lozenge>
          {demoTags({ caseIsDemo: c.isDemoCase, payeeIsDemo: c.payee?.isDemo }).header && <Lozenge appearance="new">Demo case</Lozenge>}
          {c.fraudSuspected && <Lozenge appearance="removed">Fraud suspected</Lozenge>}
          <Text size="small" color="color.text.subtle">{TYPE[c.type] ?? c.type}</Text>
        </Inline>
        <Heading size="medium">{c.payee?.name ?? 'Unknown payee'}</Heading>
      </Stack>
      <SectionMessage appearance={c.fraudSuspected ? 'error' : st.banner}><Text>{c.why}</Text></SectionMessage>
      <ProgressTracker items={c.stages} label="Verification steps" spacing="compact" />
      <Box xcss={card}>
        <Stack space="space.150">
          <Row name="Paid today">{verified ? <Text>{verified.scheme} {verified.masked}, verified {verified.verifiedAt}{verified.demoHistory ? ' (demo history)' : ''}</Text> : <Text color="color.text.subtlest">No verified account</Text>}</Row>
          <Row name="Requested">{c.requested.account ? <Text weight="semibold">{c.requested.scheme ?? ''} {c.requested.account}</Text> : c.requested.contact ? <Text weight="semibold">{c.requested.contact}</Text> : <Text color="color.text.subtlest">Nothing readable in the request</Text>}</Row>
          <Row name="Payee status">{c.payee ? <Inline space="space.100" alignBlock="center" shouldWrap><Lozenge appearance={(PAYEE_STATUS[c.payee.status] ?? ['default'])[0]}>{statusLabel(PAYEE_STATUS, c.payee.status)}</Lozenge>{c.payee.isDemo && <Lozenge appearance="new">Sample payee</Lozenge>}{c.payee.beforeHold === 'DORMANT' && <Text size="small" color="color.text.subtle">Dormant before this change</Text>}{c.payee.heldByOthers > 0 && <Text size="small" color="color.text.subtle">{heldByOthersText(c.payee.heldByOthers)}</Text>}</Inline> : <Text>n/a</Text>}</Row>
          <Row name="Contacts on file"><Stack space="space.050"><Contacts contacts={c.contacts} />{c.payee?.isDemo && <Text size="small" color="color.text.subtlest">Demo history: these on-file ages were set by Set up judge demo, not by real time.</Text>}</Stack></Row>
        </Stack>
      </Box>
      <Stack space="space.100">
        <Heading size="xsmall">People</Heading>
        {c.chain.map((p) => <Row key={p.role} name={p.role}><Person p={p} /></Row>)}
      </Stack>
      <NextStep c={c} reload={load} fail={fail} />
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Heading size="xsmall">Activity</Heading>
          <Inline space="space.100" alignBlock="center">
            {chain && <Inline space="space.050" alignBlock="center" shouldWrap><Lozenge appearance={chain.ok ? 'success' : 'removed'}>{chain.ok ? 'Intact' : 'Broken'}</Lozenge><Text size="small">{chain.ok ? chain.message : `Broken at entry ${chain.brokenSeq}`}</Text></Inline>}
            <Button appearance="subtle" onClick={verify}>Verify ledger</Button>
          </Inline>
        </Inline>
        <Timeline rows={data.timeline} />
      </Stack>
      <Text size="small" color="color.text.subtlest">Viewing as {data.viewer.label}. Every step above is in Safi's hash-chained ledger.</Text>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
