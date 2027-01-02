import { startE2eEnvironment } from './helpers/e2eRuntime.mjs';

export default async function globalSetup() {
  const handles = await startE2eEnvironment();
  globalThis.__SAMANVAY_E2E_HANDLES__ = handles;
}
