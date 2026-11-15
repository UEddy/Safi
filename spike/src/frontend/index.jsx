import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Stack, Text, Heading, Textfield, Inline, CodeBlock } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState(null);

  const load = (fn) =>
    invoke(fn)
      .then((s) => { setStatus(s); setError(null); })
      .catch((e) => setError(String(e)));
  const notify = (asUser) =>
    invoke('notifyPriorContact', { email, asUser })
      .then((r) => setNotice(r))
      .catch((e) => setNotice({ error: String(e) }));

  useEffect(() => { load('status'); }, []);

  return (
    <Stack space="space.100">
      <Heading as="h3">Safi spike</Heading>
      {error && <Text>Error: {error}</Text>}
      <Text>SQL rows: {status ? String(status.rows) : 'loading'}</Text>
      <Text>Latest: {status?.latest ? `#${status.latest.id} ${status.latest.issue_key}` : 'none'}</Text>
      <Button onClick={() => load('write')}>Write a SQL row</Button>
      <Heading as="h4">Prior-contact notice (P00)</Heading>
      <Textfield name="email" placeholder="Old contact's email" onChange={(e) => setEmail(e.target.value)} />
      <Inline space="space.100">
        <Button appearance="primary" onClick={() => notify(false)}>Notify as the app</Button>
        <Button onClick={() => notify(true)}>Notify as me</Button>
      </Inline>
      {notice && <CodeBlock language="json" text={JSON.stringify(notice, null, 2)} />}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
