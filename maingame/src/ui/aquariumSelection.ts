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

export function selectAquarium(id: string): boolean {
    if (id === selectedAquariumId || !aquariumView.getAquariumInfo(id)) return false;

    selectedAquariumId = id;
    try {
        localStorage.setItem(STORAGE_KEY, id);
    } catch {
        // Keep the selection available while the page stays open.
    }
    return true;
}
