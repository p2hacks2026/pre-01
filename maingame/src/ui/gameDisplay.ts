import "./rotationPrompt.css";

function detectPlatform(): "iphone" | "apple-mobile" | "android" | "desktop" {
    const { userAgent, maxTouchPoints } = navigator;
    if (/\b(iPad|iPod)\b/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) {
        return "apple-mobile";
    }
    if (/\biPhone\b/i.test(userAgent)) return "iphone";
    return /\bAndroid\b/i.test(userAgent) ? "android" : "desktop";
}

const platform = detectPlatform();
const portrait = platform === "desktop" ? undefined : window.matchMedia("(orientation: portrait)");
const rotationEvents = new EventTarget();
let rotationPrompt: HTMLDialogElement | undefined;
let titleScreenActive = false;

function syncRotationPrompt(): void {
    const prompt = rotationPrompt;
    if (!portrait || !prompt) return;

    const shouldShow = portrait.matches && !(platform === "android" && titleScreenActive);
    if (shouldShow === prompt.open) return;
    if (shouldShow) {
        prompt.showModal();
        rotationEvents.dispatchEvent(new Event("show"));
    } else {
        prompt.close();
    }
}

function fitChromeIosViewport(): void {
    const viewport = window.visualViewport;
    if (!viewport || !/\bCriOS\//i.test(navigator.userAgent) || platform === "desktop") return;

    const syncViewport = (): void => {
        if (viewport.scale !== 1 || viewport.width <= 0 || viewport.height <= 0) return;
        const style = document.body.style;
        style.setProperty("--viewport-width", `${viewport.width}px`);
        style.setProperty("--viewport-height", `${viewport.height}px`);
        style.setProperty("--viewport-left", `${viewport.pageLeft}px`);
        style.setProperty("--viewport-top", `${viewport.pageTop}px`);
    };
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    syncViewport();
}

export function initGameDisplay(prompt: HTMLDialogElement): void {
    if (!portrait || rotationPrompt) return;
    rotationPrompt = prompt;
    fitChromeIosViewport();

    // Keep the prompt modal, including when a scene handles keys on window.
    const blockSceneKeys = (event: KeyboardEvent): void => {
        if (prompt.open) event.stopImmediatePropagation();
    };
    prompt.addEventListener("cancel", (event) => event.preventDefault());
    window.addEventListener("keydown", blockSceneKeys, true);
    window.addEventListener("keyup", blockSceneKeys, true);
    portrait.addEventListener("change", syncRotationPrompt);
    window.addEventListener("resize", syncRotationPrompt);
    document.addEventListener("fullscreenchange", () => {
        // Fullscreen can move the document in front of an already open dialog.
        if (document.fullscreenElement && prompt.open) prompt.close();
        syncRotationPrompt();
    });
    syncRotationPrompt();
}

export function setTitleScreenActive(active: boolean): void {
    if (platform !== "android") return;
    titleScreenActive = active;
    syncRotationPrompt();
}

export function isRotationPromptVisible(): boolean {
    return rotationPrompt?.open ?? false;
}

export function onRotationPromptShown(listener: () => void): () => void {
    rotationEvents.addEventListener("show", listener);
    return () => rotationEvents.removeEventListener("show", listener);
}

async function requestFullscreen(): Promise<void> {
    const root = document.documentElement;
    if (document.fullscreenElement || !document.fullscreenEnabled || typeof root.requestFullscreen !== "function") return;
    try {
        await root.requestFullscreen();
    } catch {
        // Fullscreen is optional, including when the browser denies the request.
    }
}

async function prepareAndroidDisplay(): Promise<void> {
    await requestFullscreen();
    const orientation = window.screen.orientation;
    if (typeof orientation?.lock !== "function") return;
    try {
        await orientation.lock("landscape");
    } catch {
        // The rotation prompt remains available when locking isn't allowed.
    }
}

export function prepareGameDisplay(): Promise<void> | undefined {
    if (platform === "apple-mobile") return;
    if (platform === "android") return prepareAndroidDisplay();

    // Keep the fullscreen request within the start gesture.
    void requestFullscreen();
}
