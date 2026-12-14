// Scenario attivo (caricato da boot.ts prima del resto del gioco) e chiavi di archiviazione separate per scenario.
export interface ScenarioMeta { id: string; name: string; author?: string; description?: string; version?: string; lang?: string; license?: string; credits?: string }
export interface ActiveScenario { meta: ScenarioMeta; game: unknown; assets: Record<string, string> }
export const SCENARIO: ActiveScenario | undefined = (globalThis as { __SCENARIO__?: ActiveScenario }).__SCENARIO__;
/** Suffisso delle chiavi di salvataggio: vuoto per il gioco base. */
export const SCOPE = SCENARIO ? ':' + SCENARIO.meta.id : '';
export const scoped = (key: string) => key + SCOPE;
