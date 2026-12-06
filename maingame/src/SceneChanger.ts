import type { Scene } from "./Scene";

export class SceneChanger {
    private currentScene: Scene | null = null;
    private container: HTMLElement;

    constructor(container: HTMLElement) {
        this.container = container;
    }

    changeScene(next: Scene): void {
        this.currentScene?.exit();

        this.container.replaceChildren();

        this.currentScene = next;
        this.currentScene.enter(this.container);
    }
}