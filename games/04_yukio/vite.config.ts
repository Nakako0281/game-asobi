import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 1つのHTMLにまとめて出力する（スマホでのテスト配布用）
// PROMO=1 のときは、宣伝用の画像を描くページ（promo.html）を作る（tools/images.cjs）
export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    target: 'es2020',
    rollupOptions: process.env.PROMO ? { input: 'promo.html' } : undefined,
  },
});
