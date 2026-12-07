import type { Scene } from "../../SceneChanger/Scene.ts";
import { aquarium } from "../../Aquarium/Aquarium.ts";
import { cards } from "../../cards/cards.ts";
import type { FishId } from "../../fishData/interface/fishId.ts";
import { AquariumRenderer, drawFish } from "./aquariumRenderer.ts";
import html from "./index.html?raw";
import "./style.css";

interface FishCard {
    id: FishId;
    button: HTMLButtonElement;
    placement: HTMLElement;
}

const addMessages = {
    added: "水槽に入れました",
    "not-found": "魚が見つかりません",
    "not-owned": "この魚はまだ所持していません",
    "already-added": "この魚はすでに飼育中です",
    full: "水槽は満員です",
};

let dispose: (() => void) | undefined;

export const aquariumScene: Scene = {
    enter(container, changeScene): void {
        dispose?.();
        container.innerHTML = html;
        const back = container.querySelector<HTMLButtonElement>("[data-aquarium-back]")!;
        const count = container.querySelector<HTMLElement>("[data-aquarium-count]")!;
        const emptyTank = container.querySelector<HTMLElement>("[data-aquarium-empty-tank]")!;
        const emptyInventory = container.querySelector<HTMLElement>("[data-aquarium-empty-inventory]")!;
        const inventory = container.querySelector<HTMLElement>("[data-aquarium-inventory]")!;
        const template = container.querySelector<HTMLTemplateElement>("[data-aquarium-card]")!;
        const action = container.querySelector<HTMLButtonElement>("[data-aquarium-action]")!;
        const status = container.querySelector<HTMLElement>("[data-aquarium-status]")!;
        const canvas = container.querySelector<HTMLCanvasElement>("[data-aquarium-canvas]")!;

        const events = new AbortController();
        const { signal } = events;
        const context = canvas.getContext("2d");
        const renderer = context ? new AquariumRenderer(context) : undefined;
        dispose = () => {
            events.abort();
            renderer?.stop();
        };

        const fishCards: FishCard[] = [];
        let selected: FishCard | undefined;

        function updateControls(): void {
            for (const card of fishCards) {
                card.button.setAttribute("aria-pressed", String(selected === card));
                card.placement.hidden = !aquarium.has(card.id);
            }
            const isPlaced = selected !== undefined && aquarium.has(selected.id);
            action.textContent = isPlaced ? "水槽から取り出す" : "水槽に入れる";
            action.disabled = !selected || (!isPlaced && aquarium.isFull);
        }

        function updateTank(animateEntry = false): void {
            count.textContent = `${aquarium.count} / ${aquarium.capacity}`;
            emptyTank.hidden = aquarium.count > 0;
            renderer?.setFish(aquarium.getFish(), animateEntry);
        }

        for (const [packId, pack] of Object.entries(cards)) {
            for (const [fishId, fish] of Object.entries(pack ?? {})) {
                if (!fish?.isOwned) continue;

                const button = template.content.querySelector("button")!.cloneNode(true) as HTMLButtonElement;
                const placement = button.querySelector<HTMLElement>("[data-fish-placement]")!;
                const card: FishCard = { id: { packId, fishId }, button, placement };
                button.querySelector("[data-fish-name]")!.textContent = fish.name;
                button.querySelector("[data-fish-rarity]")!.textContent = fish.currentRarity;
                button.querySelector("[data-fish-level]")!.textContent = `Lv.${fish.level}`;
                const thumbnail = button.querySelector("canvas")!.getContext("2d");
                if (thumbnail) drawFish(thumbnail, fish.currentRarity, 56, 40, 1.35);

                button.addEventListener("click", () => {
                    selected = card;
                    status.textContent = aquarium.isFull && !aquarium.has(card.id) ? addMessages.full : "";
                    updateControls();
                }, { signal });
                fishCards.push(card);
                inventory.append(button);
            }
        }

        emptyInventory.hidden = fishCards.length > 0;
        back.addEventListener("click", () => changeScene("menuScene"), { signal });
        action.addEventListener("click", () => {
            if (!selected) return;

            const { id } = selected;
            let animateEntry = false;
            if (aquarium.has(id)) {
                aquarium.remove(id);
                status.textContent = "水槽から取り出しました";
            } else {
                const result = aquarium.add(id);
                status.textContent = addMessages[result];
                animateEntry = result === "added";
            }
            updateControls();
            updateTank(animateEntry);
        }, { signal });

        updateControls();
        updateTank();
    },

    exit(): void {
        dispose?.();
        dispose = undefined;
    },
};
