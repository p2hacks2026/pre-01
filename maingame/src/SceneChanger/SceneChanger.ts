import type { Scene } from "./Scene";

export class SceneChanger {
    private currentScene: Scene | null = null;
    private container: HTMLElement;
    private scenes = new Map<String,Scene>;

    constructor(container: HTMLElement) {
        this.container = container;
    }
    registar(name:string, scene:Scene) :void{
        this.scenes.set(name,scene);
    }
    changeScene(name: string): void {
        const next = this.scenes.get(name);
        
        if (!next) {
            throw new Error(`Scene not found: ${name}`);
        }

        this.currentScene?.exit();

        this.container.replaceChildren();

        this.currentScene = next;
        this.currentScene.enter(this.container,(e:string) => this.changeScene(e));
    }
}