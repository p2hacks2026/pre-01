import type { Scene } from "../../SceneChanger/Scene.ts";
import html from "./index.html?raw";
import "./style.css";

export const menuScene: Scene = {
    enter(container: HTMLElement,changeScene): void {
        container.innerHTML = html;
        // 初期化・イベント登録
        container.querySelector("#GoAquarium")
            ?.addEventListener("click", () => {
                changeScene("aquariumScene");
            });
        container.querySelector("#GoRhythmSelect")
            ?.addEventListener("click", () => {
                changeScene("rhythmSelectScene");
            });
        container.querySelector("#GoPack")
            ?.addEventListener("click", () => {
                changeScene("packScene");
            });
    },

    exit(): void {
        // 終了処理
    }
};
