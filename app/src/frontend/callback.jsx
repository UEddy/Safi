// Callback screen skeleton (UI Kit). Open with ?caseId=<id> from the issue panel (week 2 adds the
// link and the guided script). Contact values are revealed one at a time, each reveal ledgered.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Stack, Text, Textfield, SectionMessage } from '@forge/react';
import { invoke } from '@forge/bridge';

const call = async (name, payload) => {
  const r = await invoke(name, payload);
  if (!r?.ok) throw new Error(r?.error?.message ?? 'Request failed');
  return r.data;
};

const App = () => {
  const [caseId, setCaseId] = useState('');
  const [screen, setScreen] = useState(null);
  const [shown, setShown] = useState({});
  const [error, setError] = useState(null);

  const load = (id) => call('getCallbackScreen', { caseId: id }).then((s) => { setScreen(s); setError(null); }).catch((e) => setError(e.message));
  const reveal = (contactId) => call('revealContact', { caseId, contactId }).then((v) => setShown({ ...shown, [contactId]: v.value })).catch((e) => setError(e.message));
  useEffect(() => { if (caseId) load(caseId); }, []);

  return (
    <Stack space="space.200">
      <Heading as="h3">Safi callback screen</Heading>
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Textfield name="caseId" placeholder="Case id" onChange={(e) => setCaseId(e.target.value)} />
      <Button onClick={() => load(caseId)}>Open case</Button>
      {screen?.case && (
        <Stack space="space.100">
          <Text>Case {screen.case.issueKey}: {screen.case.state}. {screen.isAssignedVerifier ? 'You are the assigned verifier.' : 'You are not the assigned verifier; numbers stay hidden.'}</Text>
          {screen.contacts.map((c) => (
            <Text key={c.contactId}>
              {c.kind} {c.selectable ? `on file ${c.ageDays} days` : `(${c.reason})`}: {shown[c.contactId] ?? 'hidden'}
            </Text>
          ))}
          {screen.isAssignedVerifier && screen.contacts.filter((c) => c.selectable && !shown[c.contactId]).map((c) => (
            <Button key={`r-${c.contactId}`} onClick={() => reveal(c.contactId)}>Show {c.kind.toLowerCase()} on file {c.ageDays} days</Button>
          ))}
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
