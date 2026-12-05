/**
 * Shortcuts that other modules register at runtime, so the overlay lists them next to Element's.
 *
 * The convention, `window.deDatanautenShortcuts` (in the spirit of the Teams suite's
 * `window.deDatanautenTeamsSuite`), works whichever module loads first:
 *
 * ```ts
 * const reg = (window.deDatanautenShortcuts ??= []);
 * reg.push({ module: "workspaces", id: "space-home", label: { en: "Open the space home", de: "…" }, keys: "Alt+Shift+H", category: "navigation" });
 * // later, when the feature is turned off:
 * if (!Array.isArray(reg)) reg.unregister("workspaces", "space-home");
 * ```
 *
 * Until this module has loaded it is a plain array; on load this module takes what is queued and
 * replaces the array with a frozen registry of the same `push`, plus `unregister` and `list`.
 * It is display-only: an entry can't run code or take over a key. Every entry is copied and checked
 * (module and id shapes, label and key lengths, a valid combo); the first registration of a
 * module/id wins, and an entry whose keys are one of Element's own global shortcuts is refused, so another
 * module can't make the overlay claim a key does something it doesn't.
 */
import { ExtraShortcut } from "./config";
import { parseCombo, type KeyCombo } from "./keys";

export const REGISTRY_GLOBAL = "deDatanautenShortcuts";
/** Fired on `window` whenever the registered shortcuts change. */
export const CHANGED_EVENT = "de-datanauten-shortcuts-changed";

export interface ModuleShortcut {
    module: string;
    id: string;
    label: string | Record<string, string>;
    keys: string;
    category?: string;
}

export interface ShortcutRegistry {
    readonly version: 1;
    /** Registers shortcuts; invalid or duplicate ones are dropped with a console warning. Returns how many are registered. */
    push(...entries: unknown[]): number;
    /** Removes one shortcut of a module, or all of them without `id`. */
    unregister(module: string, id?: string): void;
    list(): readonly ModuleShortcut[];
}

declare global {
    interface Window {
        deDatanautenShortcuts?: unknown[] | ShortcutRegistry;
    }
}

const NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_TEXT = 120;
const MAX_ENTRIES = 200;

function isRegistry(value: unknown): value is ShortcutRegistry {
    return !!value && typeof value === "object" && (value as ShortcutRegistry).version === 1 && typeof (value as ShortcutRegistry).push === "function";
}

function shortText(value: unknown): boolean {
    if (typeof value === "string") return value.length > 0 && value.length <= MAX_TEXT;
    return !!value && typeof value === "object" && Object.values(value).every((v) => typeof v === "string" && v.length <= MAX_TEXT);
}

/**
 * Installs the registry on `window` (or returns the one already there, if this module is loaded
 * twice). `isReserved` says whether a combo is one of Element's own shortcuts.
 */
export function installRegistry(isReserved: (combo: KeyCombo) => boolean): ShortcutRegistry {
    const existing = window[REGISTRY_GLOBAL];
    if (isRegistry(existing)) return existing;
    const queued = Array.isArray(existing) ? [...existing] : [];
    const entries = new Map<string, ModuleShortcut>();

    const add = (raw: unknown): boolean => {
        const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
        const parsed = ExtraShortcut.safeParse({ id: r.id, label: r.label, keys: r.keys, category: r.category });
        const module = r.module;
        if (!parsed.success || typeof module !== "string" || !NAME.test(module) || typeof r.id !== "string" || !NAME.test(r.id) || !shortText(r.label)) {
            console.warn("[keyboard-shortcuts] Ignoring an invalid registered shortcut");
            return false;
        }
        const key = `${module}/${r.id}`;
        if (entries.has(key) || entries.size >= MAX_ENTRIES) return false;
        if (isReserved(parseCombo(parsed.data.keys))) {
            console.warn(`[keyboard-shortcuts] ${key}: ${parsed.data.keys} is one of Element's own shortcuts; not listed`);
            return false;
        }
        const label = typeof parsed.data.label === "string" ? parsed.data.label : { ...parsed.data.label };
        entries.set(key, Object.freeze({ module, id: r.id, label, keys: parsed.data.keys, category: parsed.data.category }));
        return true;
    };
    const changed = (): void => void window.dispatchEvent(new Event(CHANGED_EVENT));

    const registry: ShortcutRegistry = Object.freeze({
        version: 1 as const,
        push(...items: unknown[]): number {
            if (items.map(add).some(Boolean)) changed();
            return entries.size;
        },
        unregister(module: string, id?: string): void {
            let removed = false;
            for (const [key, e] of entries) {
                if (e.module === module && (id === undefined || e.id === id)) removed = entries.delete(key) || removed;
            }
            if (removed) changed();
        },
        list: (): readonly ModuleShortcut[] => [...entries.values()],
    });
    queued.forEach(add);
    // Not writable: another script can't swap the registry for its own.
    Object.defineProperty(window, REGISTRY_GLOBAL, { value: registry, writable: false, configurable: true });
    return registry;
}
