// Safi case panel (jira:issuePanel, UI Kit). DESIGN.md section 5: state first, the reason, the five
// steps, the people chain, one primary action, then the timeline with person and agent badges.
// Every action here is checked again by the gate in the resolver; the panel only offers.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Checkbox, DynamicTable, EmptyState, Heading, Inline, Lozenge, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle,
  ModalTransition, ProgressTracker, SectionMessage, Spinner, Stack, Text, TextArea, User, UserPicker, xcss
} from '@forge/react';
import { invoke, router } from '@forge/bridge';

const STATE = {
  HELD: { label: 'Held', lozenge: 'removed', banner: 'error' },
  AWAITING_APPROVAL: { label: 'Awaiting approval', lozenge: 'inprogress', banner: 'information' },
  RELEASED: { label: 'Released', lozenge: 'success', banner: 'success' },
  REJECTED: { label: 'Rejected', lozenge: 'default', banner: 'information' },
  NEEDS_TRIAGE: { label: 'Needs triage', lozenge: 'moved', banner: 'warning' }
};
const TYPE = { VENDOR_BANK_CHANGE: 'Supplier bank change', VENDOR_CONTACT_CHANGE: 'Supplier contact change', PAYROLL_BANK_CHANGE: 'Payroll bank change', NEW_VENDOR: 'New supplier', DORMANT_REACTIVATION: 'Supplier reactivation' };

const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });
const label = xcss({ minWidth: '120px' });

const call = async (name, payload) => {
  const r = await invoke(name, payload);
  if (!r?.ok) throw Object.assign(new Error(r?.error?.message ?? 'Something went wrong. Nothing was changed.'), { code: r?.error?.code });
  return r.data;
};

const Row = ({ name, children }) => (
  <Inline space="space.200" alignBlock="center">
    <Box xcss={label}><Text size="small" color="color.text.subtlest">{name}</Text></Box>
    {children}
  </Inline>
);

const Person = ({ p }) => {
  if (!p.accountId) return <Text color="color.text.subtlest">Not yet</Text>;
  if (p.isCustomer) return <Text>{p.displayName ?? 'Customer'} (customer)</Text>;
  return <User accountId={p.accountId} />;
};

const Contacts = ({ contacts }) => (
  <Stack space="space.050">
    {contacts.length === 0 && <Text color="color.text.subtlest">No contact on file</Text>}
    {contacts.map((c) => (
      <Inline key={c.contactId} space="space.100" alignBlock="center">
        <Text>{c.kind === 'PHONE' ? 'Phone' : 'Email'}, on file {c.ageDays} days</Text>
        {c.selectable ? <Lozenge appearance="success">Callable</Lozenge> : <Lozenge appearance="inprogress">{c.reason.includes('cooling') ? 'Cooling off' : c.reason}</Lozenge>}
      </Inline>
    ))}
  </Stack>
);

const Timeline = ({ rows }) => (
  <DynamicTable
    caption="Activity"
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
            {r.reason && <Text size="small" color="color.text.subtle">{r.reason}</Text>}
          </Stack>
        ) }
      ]
    }))}
    rowsPerPage={8}
    emptyView={<Text>No activity yet.</Text>}
  />
);

// One decision dialog for approve, reject and clear-fraud-hold: explicit re-confirmation plus a reason.
const Decision = ({ kind, c, onClose, onDone }) => {
  const [confirmed, setConfirmed] = useState(false);
  const [fraud, setFraud] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const cfg = {
    approve: { title: `Approve the change for ${c.payee?.name ?? 'this payee'}`, confirm: `I approve this ${TYPE[c.type]?.toLowerCase() ?? 'change'}. Meaning: "${c.meanings.approve}".`, button: 'Approve', fn: 'approve', payload: { meaning: c.meanings.approve } },
    reject: { title: 'Reject this change', confirm: 'I reject this change. The payee keeps its current verified details.', button: 'Reject', fn: 'reject', payload: {} },
    clearFraud: { title: 'Clear the fraud hold', confirm: `I reviewed this case and clear the fraud hold. Meaning: "${c.meanings.clearFraud}".`, button: 'Clear fraud hold', fn: 'approveFraudReview', payload: { meaning: c.meanings.clearFraud } }
  }[kind];
  const submit = () => {
    setBusy(true);
    call(cfg.fn, { caseId: c.caseId, reconfirm: confirmed, reason, fraudSuspected: fraud, ...cfg.payload })
      .then(() => onDone()).catch((e) => setError(e.message)).finally(() => setBusy(false));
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
        <Button appearance={kind === 'approve' || kind === 'clearFraud' ? 'primary' : 'danger'} onClick={submit} isDisabled={busy || !confirmed || !reason.trim()}>{busy ? 'Saving...' : cfg.button}</Button>
      </ModalFooter>
    </Modal>
  );
};

const NextStep = ({ c, reload, setError }) => {
  const [dialog, setDialog] = useState(null);
  const [other, setOther] = useState(null);
  const next = c.next;
  const assign = (verifierAccountId) => call('assignVerifier', { caseId: c.caseId, verifierAccountId }).then(reload).catch((e) => setError(e.message));
  return (
    <Stack space="space.150">
      {next.waiting && <Text color="color.text.subtle">{next.waiting}</Text>}
      {next.explanation && <Text size="small" color="color.text.subtlest">{next.explanation}</Text>}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {next.primary === 'ASSIGN_VERIFIER' && <Button appearance="primary" onClick={() => assign(null)}>Assign me as verifier</Button>}
        {next.primary === 'OPEN_CALLBACK' && <Button appearance="primary" iconBefore="hipchat-dial-out" onClick={() => router.navigate({ target: 'module', moduleKey: c.callbackModuleKey })}>Open callback screen</Button>}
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
        {dialog && <Decision kind={dialog} c={c} onClose={() => setDialog(null)} onDone={() => { setDialog(null); reload(); }} />}
      </ModalTransition>
    </Stack>
  );
};

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [chain, setChain] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => call('getPanel').then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const verify = () => call('verifyChain').then(setChain).catch((e) => setError(e.message));
  const demo = () => { setBusy(true); call('loadDemoData').then(load).catch((e) => setError(e.message)).finally(() => setBusy(false)); };

  if (!data && !error) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Loading the Safi case...</Text></Inline>;
  if (!data) return <SectionMessage appearance="error" title="Safi could not load this case"><Text>{error} Nothing was changed. Reload the page to try again.</Text></SectionMessage>;
  const c = data.case;

  if (!c) {
    return (
      <Stack space="space.200">
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        {data.run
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
      {error && <SectionMessage appearance="error" title="That didn't go through"><Text>{error} Nothing was changed.</Text></SectionMessage>}
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={st.lozenge} isBold>{st.label}</Lozenge>
          {c.fraudSuspected && <Lozenge appearance="removed">Fraud suspected</Lozenge>}
          <Text size="small" color="color.text.subtle">{TYPE[c.type] ?? c.type}</Text>
        </Inline>
        <Heading size="medium">{c.payee?.name ?? 'Unknown payee'}</Heading>
      </Stack>
      <SectionMessage appearance={c.fraudSuspected ? 'error' : st.banner}><Text>{c.why}</Text></SectionMessage>
      <ProgressTracker items={c.stages} label="Verification steps" />
      <Box xcss={card}>
        <Stack space="space.150">
          <Row name="Paid today">{verified ? <Text>{verified.scheme} {verified.masked}, verified {verified.verifiedAt}</Text> : <Text color="color.text.subtlest">No verified account</Text>}</Row>
          <Row name="Requested">{c.requested.account ? <Text weight="semibold">{c.requested.scheme ?? ''} {c.requested.account}</Text> : c.requested.contact ? <Text weight="semibold">{c.requested.contact}</Text> : <Text color="color.text.subtlest">Nothing readable in the request</Text>}</Row>
          <Row name="Payee status">{c.payee ? <Lozenge appearance={c.payee.status === 'HOLD' ? 'removed' : 'success'}>{c.payee.status === 'HOLD' ? 'On hold' : c.payee.status.toLowerCase()}</Lozenge> : <Text>n/a</Text>}</Row>
          <Row name="Contacts on file"><Contacts contacts={c.contacts} /></Row>
        </Stack>
      </Box>
      <Stack space="space.100">
        <Heading size="xsmall">People</Heading>
        {c.chain.map((p) => <Row key={p.role} name={p.role}><Person p={p} /></Row>)}
      </Stack>
      <NextStep c={c} reload={load} setError={setError} />
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Heading size="xsmall">Activity</Heading>
          <Inline space="space.100" alignBlock="center">
            {chain && <Lozenge appearance={chain.ok ? 'success' : 'removed'}>{chain.ok ? chain.message : `Broken at entry ${chain.brokenSeq}`}</Lozenge>}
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
