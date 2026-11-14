// Issue panel skeleton (UI Kit). Week 1: state, payee, contacts, timeline, verify chain, demo data.
// The callback screen and approval forms are later milestones; no UI polish yet.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Inline, Lozenge, Stack, Text, SectionMessage } from '@forge/react';
import { invoke } from '@forge/bridge';

const STATE_APPEARANCE = { HELD: 'removed', AWAITING_APPROVAL: 'inprogress', RELEASED: 'success', REJECTED: 'removed', NEEDS_TRIAGE: 'moved' };

const call = async (name, payload) => {
  const r = await invoke(name, payload);
  if (!r?.ok) throw new Error(r?.error?.message ?? 'Request failed');
  return r.data;
};

const Timeline = ({ rows }) => (
  <Stack space="space.050">
    {rows.map((r) => (
      <Text key={r.seq}>
        #{r.seq} {new Date(r.ts).toISOString().slice(0, 16).replace('T', ' ')} {r.action}: {r.actor}{r.reason ? `. ${r.reason}` : ''}
      </Text>
    ))}
  </Stack>
);

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = () => call('getPanel').then((d) => { setData(d); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const verify = () => call('verifyChain').then((v) => setNotice(v.ok ? v.message : `Ledger broken at entry ${v.brokenSeq}: ${v.reason}`)).catch((e) => setError(e.message));
  const demo = () => call('loadDemoData').then((r) => { setNotice(`Demo data: ${r.created.length} vendors added, ${r.skipped} already there.`); load(); }).catch((e) => setError(e.message));

  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Text>Loading Safi...</Text>;
  const c = data.case;

  return (
    <Stack space="space.200">
      {notice && <SectionMessage appearance="information"><Text>{notice}</Text></SectionMessage>}
      {!c && !data.run && (
        <Stack space="space.100">
          <Text>No Safi case on this work item. Registry version {String(data.registry.version)}, {String(data.registry.vendors)} vendors.</Text>
          {data.registry.vendors === 0 && <Button onClick={demo}>Load demo data</Button>}
        </Stack>
      )}
      {c && (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Heading as="h4">{c.type.replaceAll('_', ' ').toLowerCase()}</Heading>
            <Lozenge appearance={STATE_APPEARANCE[c.state] ?? 'default'} isBold>{c.state.replaceAll('_', ' ')}</Lozenge>
            {c.fraudSuspected && <Lozenge appearance="removed">FRAUD SUSPECTED</Lozenge>}
          </Inline>
          {c.payee && <Text>Payee {c.payee.id} {c.payee.name ?? ''}: {c.payee.status}. Verified account {c.accounts.map((a) => a.masked).join(', ') || 'none'}. Requested {c.requested.account ?? c.requested.contact ?? 'nothing readable'}.</Text>}
          <Text>Callback contacts: {c.contacts.map((o) => `${o.kind} ${o.selectable ? `on file ${o.ageDays} days` : `(${o.reason})`}`).join('; ') || 'none on file'}</Text>
        </Stack>
      )}
      {(c || data.run) && (
        <Stack space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Heading as="h5">Activity</Heading>
            <Button appearance="subtle" onClick={verify}>Verify chain</Button>
          </Inline>
          <Timeline rows={c ? data.timeline : data.run.timeline} />
        </Stack>
      )}
      <Text>Viewing as {data.viewer}</Text>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
