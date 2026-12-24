/** What the registry endpoints return, and what the Keys and Tools pages draw. No values, ever. */
export type Param = { name: string; in: string; required?: boolean; description?: string; example?: string; default?: string };
export type Output = { name: string; expr: string; unit?: string; description?: string };
export type Integration = {
  key: string;
  name: string;
  description?: string;
  api: string;
  host: string;
  baseUrl: string;
  method: string;
  path: string;
  params: Param[];
  outputs: Output[];
  status: string;
  lastTestedAt?: string;
  lastTestStatus?: string;
  lastTestSummary?: string;
  createdBy: string;
  authKind: string;
  secretHandle?: string;
  writes: boolean;
  docsUrl?: string;
};
export type ApiRow = { key: string; name: string; baseUrl: string; auth: string; secretHandle?: string; status: string; description: string };
export type Secret = {
  handle: string;
  label: string;
  source: string;
  refKey?: string;
  injection: { kind: string; name?: string; field?: string; usernameField?: string; passwordField?: string };
  allowedHosts: string[];
  allowedPathPrefixes: string[];
  allowedMethods: string[];
  hint?: string;
  notes?: string;
  available: boolean;
  unavailableReason?: string;
  lastUsedAt?: string;
  useCount: number;
};

export type CredField = { key: string; label: string; type: string; required: boolean; placeholder?: string; help?: string };
export type CredSpec = {
  provider: string;
  title: string;
  helpUrl?: string;
  assemble: 'single' | 'json';
  fields: CredField[];
  handle: string;
  hosts: string[];
  companions: Array<{ handle: string; hosts: string[] }>;
};
