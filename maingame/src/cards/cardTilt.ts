import "./cardTilt.css";

export function attachCardTilt(card: HTMLElement): void {
    function updateTilt(event: PointerEvent): void {
        if (!event.isPrimary) return;
        const rect = card.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
        card.style.setProperty("--rx", `${((0.5 - y) * 24).toFixed(1)}deg`);
        card.style.setProperty("--ry", `${((x - 0.5) * 24).toFixed(1)}deg`);
        card.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
        card.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
        card.classList.add("is-tilting");
    }

    function resetTilt(event: PointerEvent): void {
        if (event.isPrimary) card.classList.remove("is-tilting");
    }

    card.addEventListener("pointerenter", updateTilt);
    card.addEventListener("pointermove", updateTilt);
    card.addEventListener("pointerleave", resetTilt);
    card.addEventListener("pointercancel", resetTilt);
    card.addEventListener("pointerup", (event) => {
        if (event.pointerType !== "mouse") resetTilt(event);
    });
}
