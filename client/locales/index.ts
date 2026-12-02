/**
 * Stream E (localisation) owns this file. Add one table per language, keyed by the same strings
 * as EN_CORE and the en-b|c|d tables in client/i18n.ts, for example:
 *
 *   import { ES } from "./es";
 *   export const LOCALE_TABLES = { es: ES, "pt-BR": PT_BR, "zh-CN": ZH_CN };
 *
 * A language may be partial: missing keys show the English text.
 */
export const LOCALE_TABLES: Readonly<Record<string, Readonly<Record<string, string>>>> = {};
