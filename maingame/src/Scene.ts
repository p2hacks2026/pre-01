export interface Scene {
    enter(container: HTMLElement): void;
    exit(): void;
}