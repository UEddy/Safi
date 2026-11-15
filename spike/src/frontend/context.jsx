import React from 'react';
import ForgeReconciler, { Text } from '@forge/react';

// JSM panel test: the only content is this line, so what matters is whether the panel starts open.
const App = () => <Text>Safi spike context panel</Text>;

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
