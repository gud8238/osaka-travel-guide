import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// 클래식 정적 스크립트·스타일·데이터 폴더를 빌드 출력으로 그대로 복사하는 경량 플러그인
function copyStaticAssetsPlugin() {
  let outDir = "dist/client";
  return {
    name: "copy-osaka-static-assets",
    configResolved(config) {
      if (config.build && config.build.outDir) {
        outDir = config.build.outDir;
      }
    },
    closeBundle() {
      const root = process.cwd();
      const targetRoot = resolve(root, outDir);
      // 클라이언트 빌드 출력 디렉터리일 때만 정적 폴더 복사
      if (!existsSync(resolve(targetRoot, "index.html"))) return;
      for (const dir of ["css", "js", "data"]) {
        const src = resolve(root, dir);
        if (existsSync(src)) {
          cpSync(src, resolve(targetRoot, dir), { recursive: true });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [cloudflare(), copyStaticAssetsPlugin()],
});
