// 入口
import { Game } from './game';

const cv = document.getElementById('c') as HTMLCanvasElement;
const game = new Game(cv);
// 確認用（スクリーンショットの自動テストから状態を触るため）
(window as unknown as { __horita: Game }).__horita = game;
