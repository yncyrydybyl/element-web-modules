import { afterEach, describe, expect, it, vi } from "vitest";

import { parseCombo } from "./keys";
import { CHANGED_EVENT, installRegistry, REGISTRY_GLOBAL } from "./registry";

const elementOwn = parseCombo("Mod+K");
const isReserved = (c: ReturnType<typeof parseCombo>) => c.key === elementOwn.key && !!c.ctrlOrCmdKey === !!elementOwn.ctrlOrCmdKey && !c.altKey && !c.shiftKey;

describe("shortcut registry", () => {
    afterEach(() => {
        delete (window as { [REGISTRY_GLOBAL]?: unknown })[REGISTRY_GLOBAL];
        vi.restoreAllMocks();
    });

    it("takes what other modules queued before it loaded, and what they push after", () => {
        window.deDatanautenShortcuts = [{ module: "workspaces", id: "space-home", label: { en: "Open the space home", de: "Space-Übersicht öffnen" }, keys: "Alt+Shift+H", category: "navigation" }];
        const reg = installRegistry(isReserved);
        expect(window.deDatanautenShortcuts).toBe(reg);
        expect(reg.list().map((e) => e.id)).toEqual(["space-home"]);

        const changed = vi.fn();
        window.addEventListener(CHANGED_EVENT, changed);
        expect(reg.push({ module: "workspaces", id: "space-path", label: "Go to the space path", keys: "Alt+W" })).toBe(2);
        expect(changed).toHaveBeenCalledTimes(1);
        reg.unregister("workspaces", "space-path");
        expect(reg.list().map((e) => e.id)).toEqual(["space-home"]);
        reg.unregister("workspaces");
        expect(reg.list()).toEqual([]);
        window.removeEventListener(CHANGED_EVENT, changed);
    });

    it("refuses invalid entries, duplicates, Element's own keys, and being replaced", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const reg = installRegistry(isReserved);
        reg.push(
            { module: "Bad Module", id: "x", label: "x", keys: "Alt+X" },
            { module: "m", id: "x", label: "x".repeat(500), keys: "Alt+X" },
            { module: "m", id: "x", label: "x", keys: "Hyper+X" },
            { module: "m", id: "find", label: "Steal search", keys: "Mod+K" },
            { module: "m", id: "ok", label: "First", keys: "Alt+O" },
            { module: "m", id: "ok", label: "Second", keys: "Alt+P" },
            "not an object",
        );
        expect(reg.list()).toEqual([{ module: "m", id: "ok", label: "First", keys: "Alt+O", category: undefined }]);
        expect(Object.isFrozen(reg)).toBe(true);
        expect(() => {
            (window as { deDatanautenShortcuts?: unknown }).deDatanautenShortcuts = [];
        }).toThrow();
        // Loaded twice: the same registry.
        expect(installRegistry(isReserved)).toBe(reg);
        warn.mockRestore();
    });
});
