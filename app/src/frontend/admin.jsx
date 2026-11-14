// Safi admin page (jira:adminPage, UI Kit). Jira admins only. DESIGN.md: one primary action per section,
// state first. Sections: release freeze (kill switch), alarms, break-glass, payee import, self-test.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, CodeBlock, DynamicTable, EmptyState, Heading, Inline, Link, Lozenge, SectionMessage, Select, Spinner, Stack, Tab, TabList, TabPanel, Tabs, Text,
  TextArea, Textfield, xcss
} from '@forge/react';
import { invoke } from '@forge/bridge';

const call = async (name, payload) => {
  const r = await invoke(name, payload);
  if (!r?.ok) throw new Error(r?.error?.message ?? 'Something went wrong. Nothing was changed.');
  return r.data;
};
const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });
const pad = xcss({ paddingBlock: 'space.200' });

// A reason field plus one button: every admin decision here is recorded with a reason.
const ReasonAction = ({ label, placeholder, appearance = 'primary', onSubmit, disabled = false }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Inline space="space.100" alignBlock="end" shouldWrap>
      <Textfield name={label} placeholder={placeholder} onChange={(e) => setReason(e.target.value)} />
      <Button appearance={appearance} isDisabled={disabled || busy || !reason.trim()} onClick={() => { setBusy(true); onSubmit(reason).finally(() => setBusy(false)); }}>{busy ? 'Saving...' : label}</Button>
    </Inline>
  );
};

// Judge mode (SPEC.md 16): step 1 of the judge path. One primary action, then the checklist.
const JudgeDemo = ({ c, act }) => {
  const [projects, setProjects] = useState(null);
  const [project, setProject] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!c.judgeDemo && c.demo.available) call('listProjects').then(setProjects).catch(() => setProjects([])); }, []);
  if (!c.judgeDemo && !c.demo.available) return null;
  return (
    <Box xcss={card}>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center"><Heading size="small">Judge demo</Heading>{c.judgeDemo && <Lozenge appearance="success">Set up</Lozenge>}</Inline>
        {c.judgeDemo ? (
          <Stack space="space.100">
            <Text color="color.text.subtle">Seven sample items in {c.judgeDemo.projectKey}. Do each step yourself, in this order. Sample people did the steps before yours.</Text>
            {c.judgeDemo.items.map((i) => (
              <Stack key={i.key} space="space.0">
                <Inline space="space.100" alignBlock="center"><Text weight="semibold">{i.n}.</Text><Link href={`/browse/${i.key}`}>{`${i.key} ${i.title}`}</Link></Inline>
                <Text size="small" color="color.text.subtle">{i.does}</Text>
              </Stack>
            ))}
          </Stack>
        ) : (
          <Stack space="space.100">
            <Text color="color.text.subtle">Creates seven sample cases and payment runs, at every stage, in a project you pick, so you can try every Safi moment alone in under 5 minutes. Only possible while this site has no real Safi data.</Text>
            {projects === null ? <Spinner size="small" label="Loading projects" /> : projects.length === 0 ? <Text>No project found. Create a company-managed project first.</Text> : (
              <Select name="project" placeholder="Pick a project" options={projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }))} onChange={(o) => setProject(o?.value ?? null)} />
            )}
            <Inline><Button appearance="primary" isDisabled={!project || busy} onClick={() => { setBusy(true); act('setUpJudgeDemo', { projectKey: project }).finally(() => setBusy(false)); }}>{busy ? 'Setting up...' : 'Set up judge demo'}</Button></Inline>
          </Stack>
        )}
      </Stack>
    </Box>
  );
};

const Freeze = ({ c, act }) => (
  <Box xcss={card}>
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading size="small">Release freeze</Heading>
        <Lozenge appearance={c.freeze.on ? 'removed' : 'success'} isBold>{c.freeze.on ? 'Frozen' : 'Releases allowed'}</Lozenge>
      </Inline>
      {c.freeze.on ? (
        <Stack space="space.100">
          <Text>Frozen since {c.freeze.since} by {c.freeze.engagedByName}. Reason: {c.freeze.reason}</Text>
          <Text color="color.text.subtle">Nothing can be approved, released or paid. Two different Jira admins must approve unfreezing. {c.freeze.liftApprovals} of 2 so far.</Text>
          {c.freeze.liftApprovedByMe
            ? <Text color="color.text.subtlest">You approved. A second admin must approve.</Text>
            : <ReasonAction label={c.freeze.liftApprovals === 0 ? 'Approve unfreezing (1 of 2)' : 'Unfreeze (2 of 2)'} placeholder="What you checked" onSubmit={(reason) => act('approveFreezeLift', { reason })} />}
        </Stack>
      ) : (
        <Stack space="space.100">
          <Text color="color.text.subtle">If you suspect a compromise, freeze first and investigate second. One admin can freeze; two are needed to unfreeze. Safi also freezes automatically if the hourly ledger check fails.</Text>
          <ReasonAction label="Freeze all releases" appearance="danger" placeholder="Why, for example: suspicious change on AP-12" onSubmit={(reason) => act('engageFreeze', { reason })} />
        </Stack>
      )}
    </Stack>
  </Box>
);

const Alarms = ({ c, act }) => (
  <Stack space="space.150">
    {c.alarms.length === 0
      ? <EmptyState header="No open alarms" description="Safi raises an alarm when the ledger check fails, a payment run can't be moved back, releases are frozen or unfrozen, or break-glass is used." />
      : c.alarms.map((a) => (
        <Box key={a.alarmId} xcss={card}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center"><Lozenge appearance="removed">{a.kind.replaceAll('_', ' ').toLowerCase()}</Lozenge><Text size="small" color="color.text.subtle">{a.raisedAt}</Text></Inline>
            <Text weight="medium">{a.text}</Text>
            {a.detail && <Text size="small">{a.detail}</Text>}
            <Text size="small" color="color.text.subtlest">{a.acknowledgedBy ? `Acknowledged by ${a.acknowledgedByName}. A second admin closes it.` : 'Two different admins acknowledge an alarm to close it. Follow the runbook in JUDGES.md.'}</Text>
            {!a.mine && <ReasonAction label={a.acknowledgedBy ? 'Close (2 of 2)' : 'Acknowledge (1 of 2)'} placeholder="What you checked or did" onSubmit={(note) => act('acknowledgeAlarm', { alarmId: a.alarmId, note })} />}
          </Stack>
        </Box>
      ))}
  </Stack>
);

const BreakGlass = ({ c, act }) => {
  const [key, setKey] = useState('');
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">For one payment run that must be paid now. Two different admins, neither the run's creator. It overrides only "payee on hold" and "first payment needs a confirmation", for 24 hours. It never pays a changed file or an account that isn't verified, and never works while releases are frozen. Every use raises an alarm.</Text>
      <Box xcss={card}>
        <Stack space="space.100">
          <Textfield name="issueKey" placeholder="Payment run key, for example MC-42" onChange={(e) => setKey(e.target.value)} />
          <ReasonAction label="Request break-glass" appearance="warning" placeholder="Why this run must be paid now" disabled={!key.trim()} onSubmit={(reason) => act('requestBreakGlass', { issueKey: key, reason })} />
        </Stack>
      </Box>
      {c.breakGlass.length > 0 && (
        <DynamicTable caption="Break-glass requests" head={{ cells: [{ key: 'k', content: 'Run' }, { key: 's', content: 'State' }, { key: 'r', content: 'Requested' }, { key: 'a', content: '' }] }}
          rows={c.breakGlass.map((b) => ({ key: b.bgId, cells: [
            { key: 'k', content: <Text weight="medium">{b.issueKey}</Text> },
            { key: 's', content: <Lozenge appearance={b.state === 'ACTIVE' ? 'inprogress' : b.state === 'USED' ? 'removed' : 'default'}>{b.state.toLowerCase()}</Lozenge> },
            { key: 'r', content: <Stack space="space.0"><Text size="small">{b.requestedByName}, {b.requestedAt}</Text><Text size="small" color="color.text.subtle">{b.reason}</Text>{b.expiresAt && <Text size="small">Expires {b.expiresAt}</Text>}</Stack> },
            { key: 'a', content: b.state === 'REQUESTED' && !b.mine ? <ReasonAction label="Approve (2 of 2)" placeholder="Why you approve" onSubmit={(reason) => act('approveBreakGlass', { bgId: b.bgId, reason })} /> : <Text size="small" color="color.text.subtlest">{b.state === 'REQUESTED' ? 'Waiting for a second admin' : ''}</Text> }
          ] }))} />
      )}
    </Stack>
  );
};

const Import = ({ c, act }) => {
  const [text, setText] = useState('');
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">The only way a real payee becomes payable. One admin proposes, a different admin approves. Every record needs a source. Account numbers are hashed when proposed and never stored in clear. Approving a real import ends demo mode on this site for good.</Text>
      <Box xcss={card}>
        <Stack space="space.100">
          <Text size="small">CSV columns: {c.importColumns.join(', ')}. Dates are YYYY-MM-DD.</Text>
          <TextArea name="importCsv" placeholder="Paste the CSV here" minimumRows={4} onChange={(e) => setText(e.target.value)} />
          <Inline><Button appearance="primary" isDisabled={!text.trim()} onClick={() => act('proposeImport', { text, source: 'Admin page CSV' })}>Propose import</Button></Inline>
        </Stack>
      </Box>
      {c.imports.map((i) => (
        <Box key={i.importId} xcss={card}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center"><Lozenge appearance={i.state === 'APPLIED' ? 'success' : i.state === 'PROPOSED' ? 'inprogress' : 'default'}>{i.state.toLowerCase()}</Lozenge><Text size="small">{i.records.length} payee{i.records.length === 1 ? '' : 's'}, proposed by {i.proposedByName}, {i.proposedAt}</Text></Inline>
            {i.records.slice(0, 10).map((r) => <Text key={r.vendorId} size="small">{r.vendorId} {r.name}: {r.status.toLowerCase()}, account {r.account} verified {r.accountVerifiedOn}, {r.contacts.map((ct) => `${ct.kind.toLowerCase()} ${ct.masked} since ${ct.onFileSince}`).join(', ') || 'no contacts'}. Source: {r.source}</Text>)}
            {i.state === 'PROPOSED' && (i.mine
              ? <Text size="small" color="color.text.subtlest">Waiting for a different admin to approve.</Text>
              : <Stack space="space.100">
                  <ReasonAction label="Approve import" placeholder="How you checked it, for example against the contracts" onSubmit={(reason) => act('approveImport', { importId: i.importId, reason })} />
                  <ReasonAction label="Reject" appearance="subtle" placeholder="Why" onSubmit={(reason) => act('rejectImport', { importId: i.importId, reason })} />
                </Stack>)}
          </Stack>
        </Box>
      ))}
      <Text size="small" color="color.text.subtlest">Demo mode: {c.demo.available ? (c.demo.on ? 'on (demo payees are marked Demo)' : 'available') : c.demo.reason === 'DEMO_MODE_ENDED' ? 'ended (real payees were imported)' : 'unavailable (the registry has real payees)'}.</Text>
    </Stack>
  );
};

// Recovery clock (SPEC.md 2.4): a payment already sent to a wrong account. Safi drafts; a person sends.
const Recovery = ({ c, act }) => {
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
      {c.recoveries.length === 0 && <EmptyState header="No recoveries" description="Nothing has been reported as sent to a wrong account." />}
      {c.recoveries.map((r) => (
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

// Health (SPEC.md 10): what is OK, what Safi refuses while something isn't, and what to check by hand.
const HEALTH = { OK: ['success', 'OK'], WARN: ['moved', 'Attention'], FAIL: ['removed', 'Refusing'], MANUAL: ['default', 'Check by hand'] };
const Health = () => {
  const [h, setH] = useState(null);
  const [error, setError] = useState(null);
  const load = () => { setH(null); call('getHealth').then(setH).catch((e) => setError(e.message)); };
  useEffect(() => { load(); }, []);
  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!h) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Checking Safi's health...</Text></Inline>;
  const [loz, word] = HEALTH[h.status];
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center"><Lozenge appearance={loz} isBold>{word}</Lozenge><Text color="color.text.subtle">Safi fails closed: when something here isn't OK, Safi refuses the actions it affects rather than guess.</Text></Inline>
      <DynamicTable caption="Health checks" head={{ cells: [{ key: 'c', content: 'Check' }, { key: 's', content: 'Status' }, { key: 'd', content: 'Detail' }] }}
        rows={h.checks.map((c) => ({ key: c.key, cells: [
          { key: 'c', content: <Text weight="medium">{c.label}</Text> },
          { key: 's', content: <Lozenge appearance={HEALTH[c.status][0]}>{HEALTH[c.status][1]}</Lozenge> },
          { key: 'd', content: <Stack space="space.050"><Text size="small">{c.detail}</Text>{c.status !== 'OK' && c.whileNotOk && <Text size="small" color="color.text.subtle">{c.whileNotOk}</Text>}</Stack> }
        ] }))} />
      <Inline><Button onClick={load}>Check again</Button></Inline>
    </Stack>
  );
};

const SelfTest = () => {
  const [result, setResult] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = () => { setBusy(true); call('runSelfTest').then((r) => { setResult(r); setError(null); }).catch((e) => setError(e.message)).finally(() => setBusy(false)); };
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">Runs the migrations and the query shapes Safi relies on against this site's Forge SQL. Writes only self-test rows.</Text>
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Inline space="space.100"><Button appearance="primary" onClick={run} isDisabled={busy}>{busy ? 'Running...' : 'Run self-test'}</Button><Button onClick={() => call('verifyLedger').then(setLedger).catch((e) => setError(e.message))}>Verify whole ledger</Button></Inline>
      {ledger && <Lozenge appearance={ledger.ok ? 'success' : 'removed'}>{ledger.message}</Lozenge>}
      {result && (
        <Stack space="space.050">
          <Lozenge appearance={result.ok ? 'success' : 'removed'} isBold>{`${result.passed} of ${result.total} passed`}</Lozenge>
          {result.checks.map((c) => <Text key={c.name}>{c.ok ? 'PASS' : 'FAIL'} {c.name} ({c.ms} ms): {c.detail}</Text>)}
        </Stack>
      )}
    </Stack>
  );
};

const App = () => {
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const load = () => call('getControls').then((d) => { setC(d); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const act = (fn, payload) => call(fn, payload).then(() => { setNotice('Saved and recorded in the ledger.'); load(); }).catch((e) => { setError(e.message); });
  if (!c && !error) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Loading Safi controls...</Text></Inline>;
  if (!c) return <SectionMessage appearance="error" title="Safi admin page could not load"><Text>{error}</Text></SectionMessage>;
  return (
    <Stack space="space.200">
      <Stack space="space.050"><Heading size="large">Safi</Heading><Text color="color.text.subtle">Controls for Jira admins. Every action here needs a reason and is recorded in Safi's ledger.</Text></Stack>
      {error && <SectionMessage appearance="error" title="That didn't go through"><Text>{error} Nothing was changed.</Text></SectionMessage>}
      {notice && !error && <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage>}
      {c.demo.on && <SectionMessage appearance="discovery" title="Demo mode"><Text>{c.demoBanner.replace(/^Demo mode\. /, '')}</Text></SectionMessage>}
      <JudgeDemo c={c} act={act} />
      <Freeze c={c} act={act} />
      <Tabs id="safi-admin-tabs">
        <TabList>
          <Tab>Health</Tab>
          <Tab>{`Alarms (${c.alarms.length})`}</Tab>
          <Tab>Break-glass</Tab>
          <Tab>Import payees</Tab>
          <Tab>{`Recovery (${c.recoveries.filter((r) => !r.closed).length})`}</Tab>
          <Tab>Self-test</Tab>
        </TabList>
        <TabPanel><Box xcss={pad}><Health /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><Alarms c={c} act={act} /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><BreakGlass c={c} act={act} /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><Import c={c} act={act} /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><Recovery c={c} act={act} /></Box></TabPanel>
        <TabPanel><Box xcss={pad}><SelfTest /></Box></TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
