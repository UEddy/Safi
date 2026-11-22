// Safi global page (jira:globalPage safi-callback-screen, UI Kit). Two tabs:
//   My callbacks: the guided callback for the assigned verifier. Only on-file contacts, revealed one at a
//     time, each reveal ledgered before the number is shown. Primary action: Record outcome.
//   Registry: read-only view of payees, verified account masks and contact ages.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, EmptyState, Heading, Inline, Lozenge, List, ListItem, RadioGroup, SectionMessage, Spinner, Stack, Tab, TabList,
  TabPanel, Tabs, Text, TextArea, Textfield, xcss
} from '@forge/react';
import { invoke, router, view } from '@forge/bridge';
import { caseFromPath, LIST_PATH } from './callbackRoute.js';
import { useLatest, firstMissing } from './formCheck.js';
import { makeUseRead } from './useRead.js';
import { Recovery } from './recovery.jsx';
import { withReadRetry, makeCallOnce, isOutcomeUnknown, reportWriteError, nothingChanged } from './readRetry.js';
import { PAYEE_STATUS, CASE_STATE, label as statusLabel, days } from './labels.js';

// Network failures read "Safi couldn't be reached."; every reason ends with a full stop (readRetry.js).
const callOnce = makeCallOnce(invoke);
// Reads time out after 8 s and are tried once more (cold first load, 2026-11-16); actions are never retried.
const call = withReadRetry(callOnce);
const useRead = makeUseRead(call);

// A read that failed: what failed, that nothing changed, and Try again (repeats only the read; useRead.js).
const ReadError = ({ what, message, onRetry }) => (
  <SectionMessage appearance="error" title={`Couldn't load ${what}`}>
    <Stack space="space.100">
      <Text>{nothingChanged(message)}</Text>
      <Inline><Button onClick={onRetry}>Try again</Button></Inline>
    </Stack>
  </SectionMessage>
);

const card = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });
const pad = xcss({ paddingBlock: 'space.200' });
const TYPE = { VENDOR_BANK_CHANGE: 'Supplier bank change', VENDOR_CONTACT_CHANGE: 'Supplier contact change', PAYROLL_BANK_CHANGE: 'Payroll bank change' };
const Loading = ({ what }) => <Inline space="space.100" alignBlock="center"><Spinner size="small" label="Loading" /><Text>Loading {what}...</Text></Inline>;

// 2026-11-21 (recording, AP-2): the header said "Held" after the callback. It shows the case's real state now.
const CALLBACK_DONE_TEXT = { AWAITING_APPROVAL: 'The callback is done. This case now needs two approvals, in the Safi panel on the work item.', RELEASED: 'This case is released. Nothing is left to do here.', REJECTED: 'This case was rejected. Nothing is left to do here.', NEEDS_TRIAGE: 'This request names no payee in the registry, so there is no callback to make.' };
const CASE_STATE_TEXT = { AWAITING_APPROVAL: 'waiting for approvals', REJECTED: 'rejected', RELEASED: 'released', NEEDS_TRIAGE: 'in triage' };

const CallbackCase = ({ caseId, onBack, onDone }) => {
  const [s, setS] = useState(null);
  const [shown, setShown] = useState({});
  const [error, setError] = useState(null);
  const [form, formRef, setForm] = useLatest({ outcome: null, personReached: '', minutes: '', notes: '', reason: '' });
  const [busy, setBusy] = useState(false);
  // A write Safi didn't confirm in time (readRetry.js): the screen reads the case again and says what it found.
  const [notice, setNotice] = useState(null);
  const load = () => call('getCallbackScreen', { caseId }).then((d) => { setS(d); return d; });
  useEffect(() => { load().catch((e) => setError(e.message)); }, [caseId]);
  const unknown = (e, checked) => { setError(null); return reportWriteError(e, { show: setNotice, reread: load, checked }); };
  const reveal = (contactId) => call('revealContact', { caseId, contactId }).then((v) => { setNotice(null); setShown({ ...shown, [contactId]: v.value }); })
    .catch((e) => (isOutcomeUnknown(e) ? unknown(e, () => "Safi didn't confirm in time, so the number isn't shown. Press Show again; each showing is logged.") : setError(e.message)));
  const calledId = Object.keys(shown)[0] ?? null;
  const record = () => {
    const f = formRef.current;
    const missing = firstMissing([[calledId, 'Show and call a number first.'], [f.outcome, 'Choose the outcome.'], [f.personReached.trim(), 'Say who you spoke to.'], [f.reason.trim(), 'Write the summary for the ledger.']]);
    if (missing) { setError(missing); return; }
    setError(null);
    setBusy(true);
    call('recordCallback', { caseId, contactId: calledId, outcome: f.outcome, personReached: f.personReached, durationS: Math.round(Number(f.minutes || 0) * 60), notes: f.notes, reason: f.reason })
      .then(() => onDone(f.outcome))
      .catch((e) => (isOutcomeUnknown(e) ? unknown(e, (d) => (d?.case && d.case.state !== 'HELD'
        ? `Safi didn't confirm in time, so it checked again: the case is now ${CASE_STATE_TEXT[d.case.state] ?? d.case.state}, so the callback was recorded. Go back to all callbacks.`
        : "Safi didn't confirm in time, so it checked again: the case is still waiting for its callback. Look at the work item's Activity before recording again (an Unreachable attempt doesn't change the case).")) : setError(e.message)))
      .finally(() => setBusy(false));
  };

  if (!s && !error) return <Loading what="the callback" />;
  if (!s?.case) return <SectionMessage appearance="error"><Text>{nothingChanged(error ?? 'This case was not found.')}</Text></SectionMessage>;
  const c = s.case;
  return (
    <Stack space="space.250">
      <Button appearance="subtle" iconBefore="arrow-left" onClick={onBack}>All callbacks</Button>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center"><Lozenge appearance={(CASE_STATE[c.state] ?? CASE_STATE.HELD).lozenge} isBold>{statusLabel(CASE_STATE, c.state)}</Lozenge>{c.isDemo && <Lozenge appearance="new">Sample payee</Lozenge>}<Text size="small" color="color.text.subtle">{TYPE[c.type] ?? c.type} · {c.issueKey}</Text></Inline>
        <Heading size="medium">Call {c.payee}</Heading>
        <Text>Paid today: {c.currentAccount ?? 'no verified account'}. Requested: {c.requested.account ?? c.requested.contact ?? 'nothing readable'}.</Text>
      </Stack>
      {error && <SectionMessage appearance="error" title="That didn't go through"><Text>{nothingChanged(error)}</Text></SectionMessage>}
      {notice && <SectionMessage appearance={notice.appearance} title={notice.title}><Text>{notice.text}</Text></SectionMessage>}
      {c.state !== 'HELD' && <SectionMessage appearance="information" title={statusLabel(CASE_STATE, c.state)}><Text>{CALLBACK_DONE_TEXT[c.state] ?? 'This case is no longer waiting for a callback.'}</Text></SectionMessage>}
      {!s.isAssignedVerifier && <SectionMessage appearance="warning"><Text>Only the assigned verifier can see the numbers on file or record this callback.</Text></SectionMessage>}
      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="xsmall">Script</Heading>
          <List type="ordered">{s.script.map((line) => <ListItem key={line}><Text>{line}</Text></ListItem>)}</List>
        </Stack>
      </Box>
      <Stack space="space.100">
        <Heading size="xsmall">Contacts on file</Heading>
        <Text size="small" color="color.text.subtle">Only contacts on file for at least {days(s.minAgeDays)} can be called. Showing a number is recorded in the ledger first.{c.isDemo ? ' Demo history: these ages were set by Set up judge demo.' : ''}</Text>
        {s.contacts.length === 0 && <Text>No contact on file. Leave the case held and ask an admin to check the registry.</Text>}
        {s.contacts.map((ct) => (
          <Inline key={ct.contactId} space="space.150" alignBlock="center" shouldWrap>
            <Text weight="medium">{ct.kind === 'PHONE' ? 'Phone' : 'Email'}, on file {days(ct.ageDays)}</Text>
            {ct.selectable ? <Lozenge appearance="success">Callable</Lozenge> : <Lozenge appearance="inprogress">{ct.reason.includes('cooling') ? `Cooling off, ${days(s.minAgeDays - ct.ageDays)} left` : ct.reason}</Lozenge>}
            {shown[ct.contactId]
              ? <Text weight="bold">{shown[ct.contactId]}</Text>
              : (s.isAssignedVerifier && ct.selectable && !calledId && <Button onClick={() => reveal(ct.contactId)}>Show number</Button>)}
            {!ct.selectable && <Text size="small" color="color.text.subtlest">Can't be used for this callback</Text>}
          </Inline>
        ))}
      </Stack>
      {s.isAssignedVerifier && (
        <Box xcss={card}>
          <Stack space="space.150">
            <Heading size="xsmall">What happened</Heading>
            {!calledId && <Text size="small" color="color.text.subtlest">Show the number you are calling first.</Text>}
            <RadioGroup name="outcome" options={[
              { name: 'outcome', value: 'CONFIRMED', label: 'Confirmed: they asked for this change' },
              { name: 'outcome', value: 'DENIED', label: 'Denied: they did not ask for it (opens a fraud review)' },
              { name: 'outcome', value: 'UNREACHABLE', label: 'Unreachable: the case stays held' }
            ]} onChange={(e) => setForm((prev) => ({ ...prev, outcome: e.target.value }))} />
            <Textfield name="personReached" placeholder="Who you spoke to (name and role)" onChange={(e) => setForm((prev) => ({ ...prev, personReached: e.target.value }))} />
            <Textfield name="minutes" type="number" placeholder="Call length in minutes" onChange={(e) => setForm((prev) => ({ ...prev, minutes: e.target.value }))} />
            <TextArea name="notes" placeholder="Notes (stored only as a hash)" onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} />
            <Textfield name="reason" placeholder="Summary for the ledger, for example: confirmed the new IBAN ending 5555" onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))} />
            <Inline><Button appearance="primary" onClick={record} isDisabled={busy}>{busy ? 'Recording...' : 'Record outcome'}</Button></Inline>
          </Stack>
        </Box>
      )}
    </Stack>
  );
};

const MyCallbacks = ({ reloadKey = 0 }) => {
  const { data: list, error, reload: load } = useRead('listMyCallbacks', { reloadKey });
  const [open, setOpen] = useState(null);
  const [notice, setNotice] = useState(null);
  // Opened from a case panel (Open callback screen), the URL ends in /case/<caseId>: open that case's callback
  // directly (Claude in Chrome, 2026-11-17). The server still checks that you are its assigned verifier.
  const [history, setHistory] = useState(null);
  useEffect(() => {
    view.createHistory().then((h) => { setHistory(h); const id = caseFromPath(h.location?.pathname); if (id) setOpen(id); }).catch(() => null);
  }, []);
  const close = () => { setOpen(null); if (history) history.replace(LIST_PATH); };
  if (open) {
    return <CallbackCase caseId={open} onBack={() => { close(); load(); }} onDone={(o) => { close(); setNotice(o === 'CONFIRMED' ? 'Callback recorded. The case now needs two approvals.' : o === 'DENIED' ? 'Callback recorded as denied. The payee stays held and a fraud review is open.' : 'Callback recorded as unreachable. The case stays held.'); load(); }} />;
  }
  if (error) return <ReadError what="your callbacks" message={error} onRetry={load} />;
  if (!list) return <Loading what="your callbacks" />;
  return (
    <Stack space="space.200">
      {notice && <SectionMessage appearance="success"><Text>{notice}</Text></SectionMessage>}
      {list.cases.length === 0
        ? <EmptyState header="No callbacks assigned to you" description="When you are assigned as the verifier on a held case, it appears here. Assign yourself from the Safi panel on the request." />
        : (
          <DynamicTable
            caption={`${list.cases.length} callback${list.cases.length === 1 ? '' : 's'} waiting for you`}
            head={{ cells: [{ key: 'payee', content: 'Payee' }, { key: 'type', content: 'Change' }, { key: 'req', content: 'Requested' }, { key: 'opened', content: 'Opened' }, { key: 'go', content: '' }] }}
            rows={list.cases.map((c, i) => ({ key: c.caseId, cells: [
              { key: 'payee', content: <Text weight="medium">{c.payee}</Text> },
              { key: 'type', content: <Text>{TYPE[c.type] ?? c.type} · {c.issueKey}</Text> },
              { key: 'req', content: <Text>{c.requested.account ?? c.requested.contact ?? 'n/a'}</Text> },
              { key: 'opened', content: <Text size="small">{c.openedAt}</Text> },
              { key: 'go', content: <Button appearance={i === 0 ? 'primary' : 'default'} onClick={() => setOpen(c.caseId)}>Start callback</Button> }
            ] }))}
          />
        )}
    </Stack>
  );
};

const STATUS = PAYEE_STATUS;
const Registry = ({ reloadKey = 0 }) => {
  const { data: r, error, reload } = useRead('listRegistry', { reloadKey });
  if (error) return <ReadError what="the registry" message={error} onRetry={reload} />;
  if (!r) return <Loading what="the registry" />;
  if (r.vendors.length === 0) return <EmptyState header="No payees in the registry yet" description="A Jira admin can load demo data from the Safi panel on any work item. Real payees are added by a dual-approved import on the Safi admin page." />;
  const held = r.vendors.filter((v) => v.status === 'HOLD').length;
  return (
    <Stack space="space.150">
      <Text color="color.text.subtle">{r.vendors.length} payees, {held} on hold. Account numbers are stored only as a mask and a keyed hash.</Text>
      <DynamicTable
        caption="Vendor registry"
        head={{ cells: [{ key: 'v', content: 'Vendor', isSortable: true }, { key: 's', content: 'Status', isSortable: true }, { key: 'a', content: 'Verified account' }, { key: 'c', content: 'Contacts on file' }, { key: 'p', content: 'Last paid' }, { key: 'q', content: 'Last safe-to-pay check' }] }}
        rows={r.vendors.map((v) => ({ key: v.vendorId, cells: [
          { key: 'v', content: <Stack space="space.0"><Inline space="space.050" alignBlock="center"><Text weight="medium">{v.name}</Text>{v.isDemo && <Lozenge appearance="new">Sample payee</Lozenge>}</Inline><Text size="small" color="color.text.subtlest">{v.vendorId} · {v.country}</Text></Stack> },
          { key: 's', content: <Stack space="space.050" alignInline="start"><Lozenge appearance={(STATUS[v.status] ?? ['default'])[0]}>{statusLabel(STATUS, v.status)}</Lozenge>{v.beforeHold === 'DORMANT' && <Text size="small" color="color.text.subtle">Dormant before this change</Text>}</Stack> },
          { key: 'a', content: v.account ? <Text>{v.account.scheme} {v.account.masked}, {days(v.account.verifiedDays)}</Text> : <Text color="color.text.subtlest">None</Text> },
          { key: 'c', content: <Stack space="space.050">{v.contacts.map((c, i) => <Text key={i} size="small">{c.kind === 'PHONE' ? 'Phone' : 'Email'} {days(c.ageDays)}{c.selectable ? '' : ', cooling off'}</Text>)}</Stack> },
          { key: 'p', content: <Text size="small">{v.lastPaid ?? 'Never'}</Text> },
          { key: 'q', content: v.lastSafeToPay ? <Stack space="space.0"><Text size="small" weight="medium">{`${v.lastSafeToPay.decision}: ${v.lastSafeToPay.reason}`}</Text><Text size="small" color="color.text.subtlest">{`${v.lastSafeToPay.by}, ${v.lastSafeToPay.when}`}</Text></Stack> : <Text size="small" color="color.text.subtlest">None</Text> }
        ] }))}
        rowsPerPage={10}
      />
    </Stack>
  );
};

// Recovery tab: Jira admins and the configured approver and AP groups. Everyone else sees why not.
const RecoveryTab = ({ reloadKey = 0 }) => {
  const { data: r, error, reload: load } = useRead('getRecoveries', { reloadKey });
  const [notice, setNotice] = useState(null);
  const act = (name, payload) => call(name, payload).then(() => { setNotice(null); return load(); })
    .catch((e) => (isOutcomeUnknown(e) ? reportWriteError(e, { show: (f) => setNotice(f.text), reread: load }) : setNotice(nothingChanged(e.message))));
  if (error) return <ReadError what="recoveries" message={error} onRetry={load} />;
  if (!r) return <Loading what="recoveries" />;
  if (!r.allowed) return <SectionMessage appearance="information" title="Recovery clock"><Text>{r.message}</Text></SectionMessage>;
  return (
    <Stack space="space.150">
      {notice && <SectionMessage appearance="warning"><Text>{notice}</Text></SectionMessage>}
      <Recovery recoveries={r.recoveries} act={act} />
    </Stack>
  );
};

const DemoBar = () => {
  const [d, setD] = useState(null);
  useEffect(() => { call('getDemoState').then(setD).catch(() => setD(null)); }, []);
  if (!d) return null;
  return (
    <Stack space="space.100">
      {d.banner && <SectionMessage appearance="discovery" title="Demo mode"><Text>{d.banner.replace(/^Demo mode\. /, '')}</Text></SectionMessage>}
      {d.judgeDemoAvailable && !d.judgeDemoSetUp && (
        <SectionMessage appearance="information" title="Judging Safi?">
          <Stack space="space.100">
            <Text>Step 1: a Jira admin opens Jira settings, Apps, Safi, and presses Set up judge demo. It creates seven sample cases to try, alone, in about 5 to 6 minutes.</Text>
            <Inline><Button onClick={() => router.navigate({ target: 'module', moduleKey: 'safi-admin' })}>Open the Safi admin page</Button></Inline>
          </Stack>
        </SectionMessage>
      )}
    </Stack>
  );
};

// Reopening a tab reloads its data (each tab counts its visits; the count is the read's reload key).
const App = () => {
  const [visits, setVisits] = useState({ 0: 0, 1: 0, 2: 0 });
  return (
  <Stack space="space.200">
    <Stack space="space.050">
      <Heading size="large">Safi</Heading>
      <Text color="color.text.subtle">Payment verification. Every change to a payee is held until people other than the requester verify it.</Text>
    </Stack>
    <DemoBar />
    <Tabs id="safi-tabs" onChange={(i) => setVisits((v) => ({ ...v, [i]: (v[i] ?? 0) + 1 }))}>
      <TabList>
        <Tab>My callbacks</Tab>
        <Tab>Registry</Tab>
        <Tab>Recovery</Tab>
      </TabList>
      <TabPanel><Box xcss={pad}><MyCallbacks reloadKey={visits[0]} /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><Registry reloadKey={visits[1]} /></Box></TabPanel>
      <TabPanel><Box xcss={pad}><RecoveryTab reloadKey={visits[2]} /></Box></TabPanel>
    </Tabs>
  </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
