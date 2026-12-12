const STORAGE_KEY = "rhythmFishing_settings_v1";
const DEFAULT_VOLUME = 80;

interface AudioSettings {
    masterVolume: number;
    muted: boolean;
    lastAudibleVolume: number;
}

function clampVolume(value: number): number {
    return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : DEFAULT_VOLUME;
}

function loadSettings(): AudioSettings {
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<AudioSettings> | null;
        const masterVolume = clampVolume(saved?.masterVolume ?? DEFAULT_VOLUME);
        return {
            masterVolume,
            muted: masterVolume === 0 || saved?.muted === true,
            lastAudibleVolume: masterVolume || clampVolume(saved?.lastAudibleVolume ?? DEFAULT_VOLUME) || DEFAULT_VOLUME,
        };
    } catch {
        return { masterVolume: DEFAULT_VOLUME, muted: false, lastAudibleVolume: DEFAULT_VOLUME };
    }
}

const settings = loadSettings();

function saveSettings(): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Keep changes available for the current session.
    }
}

export function getMasterVolumePercent(): number {
    return settings.masterVolume;
}

export function setMasterVolumePercent(percent: number): number {
    const volume = clampVolume(percent);
    settings.masterVolume = volume;
    settings.muted = volume === 0;
    if (volume > 0) settings.lastAudibleVolume = volume;
    saveSettings();
    return volume;
}

export function isSoundMuted(): boolean {
    return settings.muted;
}

export function setSoundMuted(muted: boolean): void {
    settings.muted = muted;
    if (!muted && settings.masterVolume === 0) {
        settings.masterVolume = settings.lastAudibleVolume;
    }
    saveSettings();
}

export function getMasterVolume(): number {
    return settings.muted ? 0 : settings.masterVolume / 100;
}
