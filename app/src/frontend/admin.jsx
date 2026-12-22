// Safi admin page (jira:adminPage, UI Kit). Jira admins only. DESIGN.md: one primary action per section,
// state first. Sections: release freeze (kill switch), alarms, break-glass, payee import, self-test.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, CodeBlock, DynamicTable, EmptyState, Heading, Inline, Link, Lozenge, SectionMessage, Select, Spinner, Stack, Tab, TabList, TabPanel, Tabs, Text,
  TextArea, Textfield, xcss
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { ReasonAction, Recovery } from './recovery.jsx';
import { withReadRetry, readWithRetry, makeCallOnce, isOutcomeUnknown, reportWriteError, NO_CONFIRM_UNCHECKED, nothingChanged } from './readRetry.js';
import { useLatest, firstMissing } from './formCheck.js';
import { readOnly } from './useRead.js';
import { ALARM_LABEL, BREAK_GLASS_STATE, IMPORT_STATE, alarmAppearance, label as statusLabel } from './labels.js';

// Network failures read "Safi couldn't be reached."; every reason ends with a full stop (readRetry.js).
const callOnce = makeCallOnce(invoke);
// Reads time out after 8 s and are tried once more (cold first load, 2026-11-16); actions are never retried.
const call = withReadRetry(callOnce);
// The gap above each section heading on the Judge demo card (Attack drills, Judge path): the same for both (P17).
const section = xcss({ paddingBlockStart: 'space.200' });
const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });
const pad = xcss({ paddingBlock: 'space.200' });

// Judge mode (SPEC.md 16): step 1 of the judge path. One primary action, then the checklist.
// Where the ledger tamper drill is done: on this page, so a label rather than a link (2026-11-17).
const DRILL_HERE = 'Release freeze card, Tamper drill, below';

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
            <Text color="color.text.subtle">Step 1 is done: sample items in {c.judgeDemo.projectKey}. Do steps 2 to 8 yourself, in this order; the numbers match the judge path in JUDGES.md. Sample people did the steps before yours.</Text>
            <SectionMessage appearance="information"><Text>{c.panelHint}</Text><Text size="small">Jira admins: in the Safi panel's ••• menu, Show for all work items keeps it open on every work item.</Text></SectionMessage>
            {c.demo.on && (
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Button isDisabled={busy} onClick={() => { setBusy(true); act('refreshDemoDates', {}).finally(() => setBusy(false)); }}>{busy ? 'Refreshing...' : 'Refresh demo dates'}</Button>
                <Text size="small" color="color.text.subtle">Back after a few days? This sets the cooling-off sample contacts back to their day-one ages, so Acme's planted number is 10 days on file again. Sample data only; recorded in the ledger.</Text>
              </Inline>
            )}
            {c.demo.on && (c.judgeDemo.missing ?? []).length > 0 && (
              <SectionMessage appearance="discovery" title="New demo items">
                <Stack space="space.100">
                  <Text>{`This demo was set up before item ${c.judgeDemo.missing.join(', ')} existed. Add it to ${c.judgeDemo.projectKey}; the items already here are not changed.`}</Text>
                  <Inline><Button appearance="primary" isDisabled={busy} onClick={() => { setBusy(true); act('addMissingJudgeItems', {}).finally(() => setBusy(false)); }}>{busy ? 'Adding...' : 'Add new demo items'}</Button></Inline>
                </Stack>
              </SectionMessage>
            )}
            {(c.judgeDemo.drills ?? []).length > 0 && (
              <Box xcss={section}>
              <Stack space="space.100">
                <Heading size="xsmall">Attack drills</Heading>
                <Text size="small" color="color.text.subtle">Each drill is an attack Safi stops by design. Blocked means Safi's ledger recorded your attempt and its refusal.</Text>
                {/* 2026-11-17 (P16 review): a description sits tight under its own line (space.0), drills are spaced apart
                    (space.200), and every line aligns on the text baseline so the key link and the Ledger tamper label line up. */}
                <Stack space="space.200">
                  {c.judgeDemo.drills.map((d) => (
                    <Stack key={d.id} space="space.0">
                      {/* P17 (2026-11-17): one Text per line, the same on all five, so every row has the same height. Text
                          nested with as="span" and Link inside Text are both shown in the UI Kit docs. */}
                      <Inline space="space.100" alignBlock="baseline">
                        <Lozenge appearance={d.blocked ? 'success' : 'default'} isBold={d.blocked}>{d.blocked ? 'Blocked' : 'Try it'}</Lozenge>
                        <Text><Text as="span" weight="medium">{d.title}</Text>{' \u00b7 '}{d.key ? <Link href={`/browse/${d.key}`}>{d.key}</Link> : DRILL_HERE}</Text>
                      </Inline>
                      <Text size="small" color="color.text.subtle">{d.attack}</Text>
                    </Stack>
                  ))}
                </Stack>
              </Stack>
              </Box>
            )}
            {(c.judgeDemo.drills ?? []).length > 0 && <Box xcss={section}><Heading size="xsmall">Judge path</Heading></Box>}
            {(c.judgeDemo.steps ?? []).map((s) => (
              <Stack key={s.key ?? `step-${s.step}`} space="space.0">
                <Inline space="space.100" alignBlock="baseline"><Text weight="semibold">{s.step ? `${s.label ?? s.step}.` : 'Optional.'}</Text>{s.key ? <Link href={`/browse/${s.key}`}>{`${s.key} ${s.title}`}</Link> : <Text>{s.title}</Text>}</Inline>
                <Text size="small" color="color.text.subtle">{s.does}</Text>
              </Stack>
            ))}
          </Stack>
        ) : (
          <Stack space="space.100">
            <Text color="color.text.subtle">Creates seven sample cases and payment runs, at every stage, in a project you pick, so you can try every Safi moment alone in about 5 to 6 minutes. Only possible while this site has no real Safi data.</Text>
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
          {(c.freeze.liftApprovers ?? []).map((p, i) => <Inline key={i} space="space.050" alignBlock="center"><Text size="small">{`Approved unfreezing: ${p.name}`}</Text>{p.demo && <Lozenge appearance="new">Demo person</Lozenge>}</Inline>)}
          {c.freeze.liftApprovedByMe
            ? <Text color="color.text.subtlest">You approved. A second admin must approve.</Text>
            : <ReasonAction label={c.freeze.liftApprovals === 0 ? 'Approve unfreezing (1 of 2)' : 'Unfreeze (2 of 2)'} placeholder="What you checked" onSubmit={(reason) => act('approveFreezeLift', { reason })} />}
        </Stack>
      ) : (
        <Stack space="space.100">
          <Text color="color.text.subtle">If you suspect a compromise, freeze first and investigate second. One admin can freeze; two are needed to unfreeze. Safi also freezes automatically if the hourly ledger check fails.</Text>
          <ReasonAction label="Freeze all releases" appearance="danger" placeholder="Why, for example: suspicious change on AP-12" onSubmit={(reason) => act('engageFreeze', { reason })} />
          {c.demo.on && (
            <Box xcss={card}>
              <Stack space="space.100">
                <Inline space="space.100" alignBlock="center"><Heading size="xsmall">Tamper drill</Heading><Lozenge appearance="new">Demo mode only</Lozenge></Inline>
                <Text size="small" color="color.text.subtle">Safi copies one demo case's ledger, edits one entry in the copy, and runs its real ledger check. The check catches the edit, raises "Ledger check failed" and freezes every release by itself; two admins unfreeze (a demo admin gives 1 of 2). Safi's real ledger is never changed.</Text>
                {c.lastDrill && <Text size="small" color="color.text.subtlest">{`Last drill ${c.lastDrill.at}: ${c.lastDrill.caught ? 'the check caught the edit' : 'the check did not catch the edit'}${c.lastDrill.froze ? ' and froze releases' : ''}.`}</Text>}
                <ReasonAction label="Run tamper drill" appearance="warning" placeholder="Why, for example: judge demo" onSubmit={(reason) => act('runTamperDrill', { reason }, { inline: true })} />
              </Stack>
            </Box>
          )}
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
            <Inline space="space.100" alignBlock="center"><Lozenge appearance={alarmAppearance(a.kind)}>{statusLabel(ALARM_LABEL, a.kind)}</Lozenge>{a.drill && <Lozenge appearance="new">Drill</Lozenge>}<Text size="small" color="color.text.subtle">{a.raisedAt}</Text></Inline>
            <Text weight="medium">{a.text}</Text>
            {a.detail && <Text size="small">{a.detail}</Text>}
            <Inline space="space.050" alignBlock="center" shouldWrap><Text size="small" color="color.text.subtlest">{a.acknowledgedBy ? `Acknowledged by ${a.acknowledgedByName}. A second admin closes it.` : 'Two different admins acknowledge an alarm to close it. Follow the runbook in JUDGES.md.'}</Text>{a.acknowledgedByDemo && <Lozenge appearance="new">Demo person</Lozenge>}</Inline>
            {!a.mine && <ReasonAction label={a.acknowledgedBy ? 'Close (2 of 2)' : 'Acknowledge (1 of 2)'} placeholder="What you checked or did" onSubmit={(note) => act('acknowledgeAlarm', { alarmId: a.alarmId, note })} />}
          </Stack>
        </Box>
      ))}
  </Stack>
);

const BreakGlass = ({ c, act }) => {
  const [, keyRef, setKey] = useLatest('');
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">For one payment run that must be paid now. Two different admins, neither the run's creator. It overrides only "payee on hold" and "first payment needs a confirmation", for 24 hours. It never pays a changed file or an account that isn't verified, and never works while releases are frozen. Every use raises an alarm.</Text>
      <Box xcss={card}>
        <Stack space="space.100">
          <Textfield name="issueKey" placeholder="Payment run key, for example MC-42" onChange={(e) => setKey(e.target.value)} />
          <ReasonAction label="Request break-glass" appearance="warning" placeholder="Why this run must be paid now" check={() => firstMissing([[keyRef.current.trim(), 'Type the payment run key first.']])} onSubmit={(reason) => act('requestBreakGlass', { issueKey: keyRef.current.trim(), reason })} />
        </Stack>
      </Box>
      {c.breakGlass.length > 0 && (
        <DynamicTable caption="Break-glass requests" head={{ cells: [{ key: 'k', content: 'Run' }, { key: 's', content: 'State' }, { key: 'r', content: 'Requested' }, { key: 'a', content: '' }] }}
          rows={c.breakGlass.map((b) => ({ key: b.bgId, cells: [
            { key: 'k', content: <Text weight="medium">{b.issueKey}</Text> },
            { key: 's', content: <Lozenge appearance={b.state === 'ACTIVE' ? 'inprogress' : b.state === 'USED' ? 'removed' : 'default'}>{statusLabel(BREAK_GLASS_STATE, b.state)}</Lozenge> },
            { key: 'r', content: <Stack space="space.0"><Text size="small">{b.requestedByName}, {b.requestedAt}</Text><Text size="small" color="color.text.subtle">{b.reason}</Text>{b.expiresAt && <Text size="small">Expires {b.expiresAt}</Text>}</Stack> },
            { key: 'a', content: b.state === 'REQUESTED' && !b.mine ? <ReasonAction label="Approve (2 of 2)" placeholder="Why you approve" onSubmit={(reason) => act('approveBreakGlass', { bgId: b.bgId, reason })} /> : <Text size="small" color="color.text.subtlest">{b.state === 'REQUESTED' ? 'Waiting for a second admin' : ''}</Text> }
          ] }))} />
      )}
    </Stack>
  );
};

const Import = ({ c, act }) => {
  const [, textRef, setText] = useLatest('');
  const [note, setNote] = useState(null);
  const propose = () => { const missing = firstMissing([[textRef.current.trim(), 'Paste the CSV first.']]); setNote(missing); if (!missing) act('proposeImport', { text: textRef.current, source: 'Admin page CSV' }); };
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">The only way a real payee becomes payable. One admin proposes, a different admin approves. Every record needs a source. Account numbers are hashed when proposed and never stored in clear. Approving a real import ends demo mode on this site for good.</Text>
      <Box xcss={card}>
        <Stack space="space.100">
          <Text size="small">CSV columns: {c.importColumns.join(', ')}. Dates are YYYY-MM-DD.</Text>
          <TextArea name="importCsv" placeholder="Paste the CSV here" minimumRows={4} onChange={(e) => setText(e.target.value)} />
          <Inline space="space.100" alignBlock="center" shouldWrap><Button appearance="primary" onClick={propose}>Propose import</Button>{note && <Text size="small" color="color.text.danger">{note}</Text>}</Inline>
        </Stack>
      </Box>
      {c.imports.map((i) => (
        <Box key={i.importId} xcss={card}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center"><Lozenge appearance={i.state === 'APPLIED' ? 'success' : i.state === 'PROPOSED' ? 'inprogress' : i.state === 'FAILED' ? 'removed' : 'default'}>{statusLabel(IMPORT_STATE, i.state)}</Lozenge><Text size="small">{i.records.length} payee{i.records.length === 1 ? '' : 's'}, proposed by {i.proposedByName}, {i.proposedAt}</Text></Inline>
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

// Health (SPEC.md 10): what is OK, what Safi refuses while something isn't, and what to check by hand.
const HEALTH = { OK: ['success', 'OK'], WARN: ['moved', 'Attention'], FAIL: ['removed', 'Refusing'], MANUAL: ['default', 'Check by hand'], NOT_USED: ['default', 'Not used on this site'] };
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

// Settings (review R3; THREAT-MODEL.md B5, backlog #10): the group lists, with dual control and a delay.
const SETTING_STATE = { PROPOSED: ['inprogress', 'Waiting for a second admin'], APPROVED: ['moved', 'Approved, waiting for the delay'], APPLIED: ['success', 'In force'], CANCELLED: ['default', 'Cancelled'] };
const Settings = () => {
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [f, setF] = useState({ setting: 'approver', groups: '' });
  const load = () => call('getSettings').then((d) => { setS(d); setError(null); return true; }).catch((e) => { setError(e.message); return false; });
  useEffect(() => { load(); }, []);
  // A change Safi didn't confirm in time is checked by reading the settings again (readRetry.js); never retried.
  const [unsure, setUnsure] = useState(null);
  const act = (fn, payload) => call(fn, payload).then(() => { setNotice('Saved and recorded in the ledger.'); setError(null); setUnsure(null); return load(); })
    .catch((e) => { setNotice(null); if (!isOutcomeUnknown(e)) { setError(nothingChanged(e.message)); return; } setError(null); return reportWriteError(e, { show: setUnsure, reread: () => load().then((ok) => { if (!ok) throw new Error('not re-read'); }) }); });
  if (!s && !error) return <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Loading settings...</Text></Inline>;
  if (!s) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">{`Who may take each role. A change needs two Jira admins, each with a reason, and takes effect ${s.delayHours} hours after the second approves. Any admin can cancel a pending change. Approver and accounts payable groups can't be emptied.`}</Text>
      {s.seededForDemo && <SectionMessage appearance="discovery" title="Demo groups"><Text>These groups were set for the judge demo. They are cleared when demo mode ends; then two admins set the real ones here.</Text></SectionMessage>}
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      {notice && <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage>}
      {unsure && <SectionMessage appearance={unsure.appearance} title={unsure.title}><Text>{unsure.text}</Text></SectionMessage>}
      <DynamicTable caption="Groups in force" head={{ cells: [{ key: 'l', content: 'Role' }, { key: 'g', content: 'Jira groups' }] }}
        rows={s.lists.map((l) => ({ key: l.key, cells: [{ key: 'l', content: <Text weight="medium">{l.label}</Text> }, { key: 'g', content: <Text>{l.groups.length ? l.groups.join(', ') : 'None set'}</Text> }] }))} />
      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="xsmall">Propose a change</Heading>
          <Select inputId="setting" options={s.lists.map((l) => ({ label: l.label, value: l.key }))} defaultValue={{ label: s.lists[0].label, value: s.lists[0].key }} onChange={(o) => setF({ ...f, setting: o?.value ?? 'approver' })} />
          <Textfield name="groups" placeholder="Group names, separated by commas" onChange={(e) => setF({ ...f, groups: e.target.value })} />
          <ReasonAction label="Propose change" placeholder="Why this change is needed" onSubmit={(reason) => act('proposeGroupChange', { setting: f.setting, groups: f.groups, reason })} />
        </Stack>
      </Box>
      {s.changes.length === 0 ? <EmptyState header="No changes yet" description="Proposed changes appear here for a second admin." /> : s.changes.map((ch) => (
        <Box key={ch.changeId} xcss={card}>
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center" shouldWrap><Lozenge appearance={(SETTING_STATE[ch.state] ?? ['default'])[0]}>{(SETTING_STATE[ch.state] ?? [null, ch.state])[1]}</Lozenge><Text weight="medium">{ch.label}</Text></Inline>
            <Text size="small">{`From: ${ch.oldValue.length ? ch.oldValue.join(', ') : 'none'}. To: ${ch.newValue.length ? ch.newValue.join(', ') : 'none'}.`}</Text>
            <Text size="small" color="color.text.subtle">{`Proposed by ${ch.proposedByName ?? 'someone'}, ${ch.proposedAt}: ${ch.proposeReason}${ch.effectiveAt ? `. Takes effect ${ch.effectiveAt}` : ''}`}</Text>
            {ch.state === 'PROPOSED' && !ch.mine && <ReasonAction label="Approve (2 of 2)" placeholder="How you checked it" onSubmit={(reason) => act('approveGroupChange', { changeId: ch.changeId, reason })} />}
            {(ch.state === 'PROPOSED' || ch.state === 'APPROVED') && <ReasonAction label="Cancel change" appearance="subtle" placeholder="Why" onSubmit={(reason) => act('cancelGroupChange', { changeId: ch.changeId, reason })} />}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
};

const SelfTest = () => {
  const [result, setResult] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = () => { setBusy(true); call('runSelfTest').then((r) => { setResult(r); setError(null); }).catch((e) => setError(isOutcomeUnknown(e) ? `${NO_CONFIRM_UNCHECKED} The self-test writes only self-test rows; run it again for its result.` : e.message)).finally(() => setBusy(false)); };
  return (
    <Stack space="space.200">
      <Text color="color.text.subtle">Runs the migrations and the query shapes Safi relies on against this site's Forge SQL. Writes only self-test rows.</Text>
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Inline space="space.100"><Button appearance="primary" onClick={run} isDisabled={busy}>{busy ? 'Running...' : 'Run self-test'}</Button><Button onClick={() => call('verifyLedger').then(setLedger).catch((e) => setError(e.message))}>Verify whole ledger</Button></Inline>
      {ledger && <Inline space="space.100" alignBlock="center" shouldWrap><Lozenge appearance={ledger.ok ? 'success' : 'removed'} isBold>{ledger.ok ? 'Intact' : 'Problems found'}</Lozenge><Text>{ledger.message}</Text></Inline>}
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
  const [visited, setVisited] = useState({ 0: true });
  const [slow, setSlow] = useState(false);
  // Health remounts (and checks again) after every successful action: setting up the judge demo changes the
  // groups and demo mode it reports (Claude in Chrome, 2026-11-17: it showed Refusing until Check again).
  const [healthKey, setHealthKey] = useState(0);
  // First load on a new install (fresh-site test, 2026-11-20): Health waits until the controls read has settled, so one
  // page never starts two first reads at once (each could run the migrations). Try again repeats only this read.
  const [firstSettled, setFirstSettled] = useState(false);
  const load = () => readWithRetry(() => callOnce(readOnly('getControls')), { onSlow: () => setSlow(true) }).then((d) => { setC(d); setError(null); setSlow(false); return true; }).catch((e) => { setError(e.message); setSlow(false); return false; }).finally(() => setFirstSettled(true));
  const retry = () => { setError(null); setSlow(false); load(); };
  useEffect(() => { load(); }, []);
  // inline: the refusal is shown next to the button that caused it (ReasonAction), not at the top of the page.
  // A write Safi didn't confirm in time (2026-11-20, AP-2) is never reported as "Nothing was changed": the page reads
  // the controls again and says what it found, at the top of the page, inline or not. Refusals stay where they were.
  const [unsure, setUnsure] = useState(null);
  const act = (fn, payload, { inline = false } = {}) => call(fn, payload).then(() => { setNotice('Saved and recorded in the ledger.'); setError(null); setUnsure(null); setHealthKey((k) => k + 1); load(); })
    .catch((e) => {
      if (isOutcomeUnknown(e)) { setNotice(null); setHealthKey((k) => k + 1); return reportWriteError(e, { show: setUnsure, reread: () => load().then((ok) => { if (!ok) throw new Error('not re-read'); }) }); }
      if (inline) throw e;
      setError(e.message);
    });
  // 2026-11-15: the page used to wait for every section before showing anything. Now the header, the tabs and
  // the Health tab render at once; the controls fill in when they arrive; Settings loads only when opened.
  const loading = <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>{slow ? 'Still loading. Safi can take a few more seconds after a quiet period; trying again.' : 'Loading Safi controls...'}</Text></Inline>;
  const failed = <SectionMessage appearance="error" title="Safi controls could not load"><Stack space="space.100"><Text>{nothingChanged(error)}</Text><Inline><Button onClick={retry}>Try again</Button></Inline></Stack></SectionMessage>;
  const ready = Boolean(c);
  return (
    <Stack space="space.200">
      <Stack space="space.050"><Heading size="large">Safi</Heading><Text color="color.text.subtle">Controls for Jira admins. Every action here needs a reason and is recorded in Safi's ledger.</Text></Stack>
      {ready && error && <SectionMessage appearance="error" title="That didn't go through"><Text>{nothingChanged(error)}</Text></SectionMessage>}
      {unsure && <SectionMessage appearance={unsure.appearance} title={unsure.title}><Text>{unsure.text}</Text></SectionMessage>}
      {notice && !error && <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage>}
      {ready && c.demo.on && <SectionMessage appearance="discovery" title="Demo mode"><Text>{c.demoBanner.replace(/^Demo mode\. /, '')}</Text></SectionMessage>}
      {ready ? <JudgeDemo c={c} act={act} /> : !error && <Box xcss={card}>{loading}</Box>}
      {ready ? <Freeze c={c} act={act} /> : error ? failed : <Box xcss={card}><Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Loading the release freeze...</Text></Inline></Box>}
      <Tabs id="safi-admin-tabs" onChange={(i) => setVisited((v) => ({ ...v, [i]: true }))}>
        <TabList>
          <Tab>Health</Tab>
          <Tab>Settings</Tab>
          <Tab>{ready ? `Alarms (${c.alarms.length})` : 'Alarms'}</Tab>
          <Tab>Break-glass</Tab>
          <Tab>Import payees</Tab>
          <Tab>{ready ? `Recovery (${c.recoveries.filter((r) => !r.closed).length})` : 'Recovery'}</Tab>
          <Tab>Self-test</Tab>
        </TabList>
        <TabPanel><Box xcss={pad}>{firstSettled ? <Health key={`health-${healthKey}`} /> : loading}</Box></TabPanel>
        <TabPanel><Box xcss={pad}>{visited[1] ? <Settings /> : loading}</Box></TabPanel>
        <TabPanel><Box xcss={pad}>{ready ? <Alarms c={c} act={act} /> : error ? failed : loading}</Box></TabPanel>
        <TabPanel><Box xcss={pad}>{ready ? <BreakGlass c={c} act={act} /> : error ? failed : loading}</Box></TabPanel>
        <TabPanel><Box xcss={pad}>{ready ? <Import c={c} act={act} /> : error ? failed : loading}</Box></TabPanel>
        <TabPanel><Box xcss={pad}>{ready ? <Recovery recoveries={c.recoveries} act={act} /> : error ? failed : loading}</Box></TabPanel>
        <TabPanel><Box xcss={pad}><SelfTest /></Box></TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
