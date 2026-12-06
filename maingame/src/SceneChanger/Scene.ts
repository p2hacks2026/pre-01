export interface Scene {
    enter(container: HTMLElement,
        changeScene: (name: string) => void
    ): void;
    exit(): void;
}