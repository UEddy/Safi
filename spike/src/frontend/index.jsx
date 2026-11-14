import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Stack, Text, Heading } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);

  const load = (fn) =>
    invoke(fn)
      .then((s) => { setStatus(s); setError(null); })
      .catch((e) => setError(String(e)));

  useEffect(() => { load('status'); }, []);

  return (
    <Stack space="space.100">
      <Heading as="h3">Clearside spike</Heading>
      {error && <Text>Error: {error}</Text>}
      <Text>SQL rows: {status ? String(status.rows) : 'loading'}</Text>
      <Text>Latest: {status?.latest ? `#${status.latest.id} ${status.latest.issue_key}` : 'none'}</Text>
      <Button onClick={() => load('write')}>Write a SQL row</Button>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
