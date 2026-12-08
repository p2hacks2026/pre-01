import type { Scene } from "../../SceneChanger/Scene.ts";
import html from "./index.html?raw";
import "./style.css";

export const rhythmGameScene: Scene = {
    enter(container: HTMLElement,changeScene): void {
        container.innerHTML = html;
        container.querySelector("#GoRhythmResult")
            ?.addEventListener("click", () => {
                changeScene("rhythmResultScene");
            });
        // 初期化・イベント登録
    },

    exit(): void {
        // 終了処理
    }
};
