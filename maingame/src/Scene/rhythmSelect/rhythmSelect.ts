import type { Scene } from "../../SceneChanger/Scene.ts";
import html from "./index.html?raw";
import "./style.css";

export const rhythmSelectScene: Scene = {
    enter(container: HTMLElement,changeScene): void {
        container.innerHTML = html;
        container.querySelector("#GoRhythmGame")
            ?.addEventListener("click", () => {
                changeScene("rhythmGameScene");
            });
        container.querySelector("#GoMenu")
            ?.addEventListener("click", () => {
                changeScene("menuScene");
            });
        // 初期化・イベント登録
    },

    exit(): void {
        // 終了処理
    }
};
