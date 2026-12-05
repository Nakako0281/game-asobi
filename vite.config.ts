import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 1つのHTMLにまとめて出力する（スマホでのテスト配布用）
export default defineConfig({
  plugins: [viteSingleFile()],
  build: { target: 'es2020' },
});
