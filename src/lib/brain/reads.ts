// src/lib/brain/reads.ts
//
// Whose words a tool brings back: his private things, a stranger's words, both or
// neither. A run that has read either may not choose what to do, and publishing
// after reading either is asked first. PURE, in a file of its own because the
// chat app needs the same list and can copy it whole.
//
// A tool that is not placed here counts as both (`reads.test.ts` fails when a
// registered read tool is missing).

export interface Holds {
  private: boolean;
  strangers: boolean;
}

const words = (s: string): string[] => s.trim().split(/\s+/);

const NEITHER = words(`
  browser_close capabilities_snapshot game_state games_list list_custom_tools plan_offer releases_status render_chart
  render_diagram render_map render_table show_in_panel site_map skill_view skills_list tool_describe tool_search
  workflow_describe_node workflow_list_node_types`);

const PRIVATE = words(`
  activity_get activity_search activity_sources activity_summary alexa_home_signals alexa_voice_search alexa_voice_summary
  ambitions api_integration_list api_search api_secrets_list blog_get blog_list connector_status develop_quote develop_status
  estate_status event_monitor_list family_alarm_status followup_status forecast_history gmail_list_accounts gmail_list_labels
  ha_find ha_get_history ha_query_state ha_render_template health_activities health_hub health_readiness health_series
  health_sleep health_stats health_timeline health_training_load hometowns_status household_daily household_now
  household_patterns landgrab_status list_heartbeat_actions list_scheduled_callbacks model_costs moments_search monitor_list
  photo_detail photo_people photo_search photo_stats place_visits places_list plan_look recall_memories route_plan
  route_target_suggest scheduler_run_history scheduler_status share_links site_analytics spend_ledger steps_board travel_time
  what_i_did wishlist_list workflow_fixes workflow_get_generation_log workflow_history workflow_inspect workflow_lint
  workflow_list`);

const STRANGERS = words(`
  fetch_url news_search pulls_list research_extract research_web_search security_advisories tavily_search web_search`);

const BOTH = words(`
  api_call api_integration_call apple_calendar_list briefing_get browser_console browser_get_images browser_scroll
  browser_snapshot capture_get capture_person capture_search datastore_get datastore_list_collections datastore_query
  daydream_inbox daydream_note_get diary evidence_read family_messages file_list file_read file_search gmail_get_message
  gmail_get_thread gmail_read_attachment gmail_search intel_find intel_neighbourhood intel_path knowledge_search mail_read
  mail_search memory_search needs_me node_call notebook_read notebook_search project_read research_get_report research_inspect
  research_list research_made research_query research_read research_search research_status session_search solutions_register system_logs today_overview
  trip_get trip_list trip_open_items trip_thread whatsapp_groups wishlist_offers workflow_get_run`);

const PLACED: ReadonlyMap<string, Holds> = new Map(
  (
    [
      [NEITHER, { private: false, strangers: false }],
      [PRIVATE, { private: true, strangers: false }],
      [STRANGERS, { private: false, strangers: true }],
      [BOTH, { private: true, strangers: true }],
    ] as const
  ).flatMap(([names, holds]) => names.map((n) => [n, holds] as const)),
);

export const isPlaced = (tool: string): boolean => PLACED.has(tool);
export const readsPrivate = (tool: string): boolean => PLACED.get(tool)?.private ?? true;
export const readsStrangers = (tool: string): boolean => PLACED.get(tool)?.strangers ?? true;

export const holdsOf = (tools: readonly string[]): Holds => ({ private: tools.some(readsPrivate), strangers: tools.some(readsStrangers) });
export const joined = (...all: readonly Holds[]): Holds => ({ private: all.some((h) => h.private), strangers: all.some((h) => h.strangers) });
export const NOTHING: Holds = { private: false, strangers: false };
export const EVERYTHING: Holds = { private: true, strangers: true };

/** Reads that send their own words out of the house. One of these never starts by itself. */
const OUTWARD: ReadonlySet<string> = new Set(words('api_call api_integration_call fetch_url node_call research_extract research_web_search tavily_search web_search'));
export const reachesOut = (tool: string): boolean => OUTWARD.has(tool);
