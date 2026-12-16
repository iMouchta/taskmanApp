/**
 * Única puerta de escritura del cliente (CLAUDE.md regla 3): los componentes
 * leen con hooks y escriben llamando a estos repos, nunca a Dexie.
 */
export * as categoriesRepo from "./categoriesRepo";
export * as financeRepo from "./financeRepo";
export * as habitsRepo from "./habitsRepo";
export * as logsRepo from "./logsRepo";
export * as restDaysRepo from "./restDaysRepo";
export * as rewardsRepo from "./rewardsRepo";
export * as routinesRepo from "./routinesRepo";
export * as settingsRepo from "./settingsRepo";
export * as tasksRepo from "./tasksRepo";
export type { RepoContext, Syncable } from "./base";
