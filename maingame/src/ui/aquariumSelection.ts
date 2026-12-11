import { HABITAT_LABELS } from "../fishData/fishLabels.ts";
import { aquariumView } from "../SaveDataManager/saveDataManager.ts";

type AquariumInfo = ReturnType<typeof aquariumView.getAquariums>[number];

const STORAGE_KEY = "rhythmFishing_selectedAquarium_v1";
let selectedAquariumId = loadSelectedAquariumId();

function loadSelectedAquariumId(): string | undefined {
    try {
        return localStorage.getItem(STORAGE_KEY) ?? undefined;
    } catch {
        return undefined;
    }
}

export function getSelectedAquarium(): AquariumInfo {
    const tanks = aquariumView.getAquariums();
    const tank = tanks.find(({ id }) => id === selectedAquariumId) ??
        tanks.find(({ count }) => count > 0) ?? tanks[0];
    selectedAquariumId = tank.id;
    return tank;
}

export function bindAquariumSelect(
    select: HTMLSelectElement,
    onChange: (tank: AquariumInfo) => void,
    signal: AbortSignal,
): void {
    const options = aquariumView.getAquariums().map(({ id, habitat }) =>
        new Option(`${HABITAT_LABELS[habitat]}の水槽`, id));
    select.replaceChildren(...options);
    select.value = getSelectedAquarium().id;

    select.addEventListener("change", () => {
        const tank = aquariumView.getAquariumInfo(select.value);
        if (!tank || tank.id === selectedAquariumId) {
            select.value = getSelectedAquarium().id;
            return;
        }
        selectedAquariumId = tank.id;
        try {
            localStorage.setItem(STORAGE_KEY, tank.id);
        } catch {
            // Keep the selection available while the page stays open.
        }
        onChange(tank);
    }, { signal });
}
