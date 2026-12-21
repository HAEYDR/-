import firebaseConfig from '../../../firebase-applet-config.json';
import { isBackendApiConfigured, publicEnv } from '../config/env';
import type { IntegrationState } from '../../types/app';

/**
 * Reports integration readiness strictly from actual provisioned Firebase config
 * and public non-secret environment variables.
 */
export function getIntegrationStates(): IntegrationState[] {
  const firebaseProvisioned = Boolean(
    firebaseConfig.projectId &&
      firebaseConfig.appId &&
      firebaseConfig.firestoreDatabaseId
  );
  const apiReady = isBackendApiConfigured(publicEnv);

  return [
    {
      id: 'firebase-auth',
      configured: firebaseProvisioned,
      connected: firebaseProvisioned,
    },
    {
      id: 'firestore',
      configured: firebaseProvisioned,
      connected: firebaseProvisioned,
    },
    {
      id: 'backend-api',
      configured: apiReady,
      connected: false,
    },
    {
      id: 'capacitor',
      configured: true,
      connected: false,
    },
  ];
}
