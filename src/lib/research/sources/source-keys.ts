/**
 * The free sources that need a key, and where to get each one. PURE: the admin
 * page reads this list, so a new source with a key joins by adding a row.
 */
export interface SourceKey {
  id: 'openalex' | 'factcheck';
  label: string;
  /** The `app_settings` row the key is kept in, as `{ value }`. */
  setting: string;
  what: string;
  /** In order, each a page to open. */
  steps: Array<{ text: string; link: string; linkText: string }>;
  note: string;
}

export const SOURCE_KEYS: SourceKey[] = [
  {
    id: 'openalex',
    label: 'OpenAlex · academic papers',
    setting: 'openalex.api_key',
    what: 'An open index of research papers. Used by evidence reviews and by research into a subject.',
    steps: [
      { text: 'Make a free account.', link: 'https://openalex.org/signup', linkText: 'Sign up at OpenAlex' },
      { text: 'Copy the key from your settings.', link: 'https://openalex.org/settings/api-key', linkText: 'Open your OpenAlex key' },
    ],
    note: 'A free key allows $1 of use a day, about 1,000 searches, and costs nothing.',
  },
  {
    id: 'factcheck',
    label: 'Google Fact Check · published fact checks',
    setting: 'google.factcheck_api_key',
    what: 'What fact checkers such as Full Fact have already said about a claim. Used by the quick fact check.',
    steps: [
      { text: 'Turn the service on in a Google Cloud project.', link: 'https://console.cloud.google.com/apis/library/factchecktools.googleapis.com', linkText: 'Open Fact Check Tools' },
      { text: 'Choose Create credentials, then API key.', link: 'https://console.cloud.google.com/apis/credentials', linkText: 'Open Google credentials' },
    ],
    note: 'Limit the key to the Fact Check Tools API, so it is no use for anything else if it ever leaks.',
  },
];

export const sourceKey = (id: unknown): SourceKey | null => SOURCE_KEYS.find((k) => k.id === id) ?? null;
