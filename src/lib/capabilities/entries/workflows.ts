import type { CapabilityEntry } from '../types';

// The canvas: SR-Workflows runs these tools; Main serves them on the catalogue.
// One row per registered toolset; `manifest.test.ts` keeps rows and registry in step.

export const WORKFLOWS_ENTRIES: CapabilityEntry[] = [
  {
    id: 'workflows',
    title: 'Workflows',
    blurb: 'Workflow automation — build one that is tested and compared with what was asked for before it is switched on (workflow_generate, workflow_finish); inspect, edit nodes/edges/schedules, and amend an existing canvas in one atomic, audited change (workflow_amend); say how past runs went: what each checked, found and sent, and what failed (workflow_history); run one, stop a run, answer one that has paused to ask, and keep or drop a repair it made to itself',
    app: 'workflows',
    repo: 'SR-Workflows',
    status: 'live',
    toolsets: ['workflows'],
    tools: ['workflow_build_from_spec', 'workflow_list', 'workflow_history', 'workflow_delete', 'workflow_inspect', 'workflow_get_run', 'workflow_get_generation_log', 'workflow_update_metadata', 'workflow_update_node', 'workflow_add_node', 'workflow_list_node_types', 'workflow_describe_node', 'workflow_remove_node', 'workflow_add_edge', 'workflow_remove_edge', 'workflow_update_edge', 'workflow_amend', 'workflow_add_schedule', 'workflow_update_schedule', 'workflow_remove_schedule', 'workflow_run', 'workflow_subscribe', 'workflow_unsubscribe', 'workflow_approve', 'workflow_reject', 'workflow_answer', 'workflow_run_cancel', 'workflow_fixes', 'workflow_fix_decide', 'workflow_clear_data_store', 'workflow_lint', 'workflow_generate', 'workflow_finish', 'node_call'],
    host: 'workflows',
    keywords: [
      String.raw`workflow|automat|schedule|trigger|cron`,
      // "How's the search going for a coat", "has the watch found anything", "did the job fail": asking after one, not making one.
      String.raw`\b(?:how(?:['’]?s|\s+(?:is|are|did|has))|did|has)\s+(?:the|my|that|our)\s+(?:[\w-]+\s+){0,4}(?:search|hunt|watch|watcher|check|job|sweep)\b|\b(?:search|hunt|watch|watcher|job|sweep)\b(?:\s+[\w-]+){0,6}\s+(?:going|doing|getting\s+on|found|turned\s+up|work(?:ed|ing)|fail(?:ed|ing|s)?)\b|\bfound\s+(?:me\s+)?(?:any\w*|one|a|the)\b[^.?!]*\byet\b|\b(?:run|job)\s+history\b|\bjobs?\s+runs?\b`,
    ],
    pages: ['/jkai/canvas'],
    memberSafe: false,
  },
];
