// Admin self-test page (UI Kit): runs migrations and core queries against the site's Forge SQL.
import React, { useState } from 'react';
import ForgeReconciler, { Button, Heading, Lozenge, Stack, Text, SectionMessage } from '@forge/react';
import { invoke } from '@forge/bridge';

const call = async (name) => {
  const r = await invoke(name);
  if (!r?.ok) throw new Error(r?.error?.message ?? 'Request failed');
  return r.data;
};

const App = () => {
  const [result, setResult] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = () => { setBusy(true); call('runSelfTest').then((r) => { setResult(r); setError(null); }).catch((e) => setError(e.message)).finally(() => setBusy(false)); };
  const verify = () => call('verifyLedger').then(setLedger).catch((e) => setError(e.message));

  return (
    <Stack space="space.200">
      <Heading as="h3">Safi self-test</Heading>
      <Text>Runs the migrations and the query shapes Safi relies on against this site's Forge SQL. Writes only self-test rows.</Text>
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Button appearance="primary" onClick={run} isDisabled={busy}>{busy ? 'Running...' : 'Run self-test'}</Button>
      {result && (
        <Stack space="space.050">
          <Lozenge appearance={result.ok ? 'success' : 'removed'} isBold>{`${result.passed} of ${result.total} passed`}</Lozenge>
          {result.checks.map((c) => <Text key={c.name}>{c.ok ? 'PASS' : 'FAIL'} {c.name} ({c.ms} ms): {c.detail}</Text>)}
          <Text>Run id {result.runId}</Text>
        </Stack>
      )}
      <Button onClick={verify}>Verify whole ledger</Button>
      {ledger && <Text>{ledger.message}</Text>}
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
