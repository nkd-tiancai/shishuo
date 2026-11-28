export interface RuntimeConfig {
  appRoot: string;
  databasePath: string;
  databaseUrl: string;
  storageRoot: string;
  port: number;
  hostname: string;
  instanceId: string;
}
export const APP_ROOT: string;
export function resolveDatabasePath(root: string, databaseUrl?: string): string;
export function resolveRuntime(root: string, env?: NodeJS.ProcessEnv): RuntimeConfig;
export function loadRuntimeEnv(root?: string, env?: NodeJS.ProcessEnv): RuntimeConfig;
