import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const showSampleEnv = env.VITE_SHOW_SAMPLE_DATA?.trim().toLowerCase();
  const includeSampleData =
    showSampleEnv === 'true'
      ? true
      : showSampleEnv === 'false'
        ? false
        : mode === 'development';

  const stripDevArtworkPlugin = {
    name: 'strip-dev-artwork',
    closeBundle() {
      if (includeSampleData) return;
      const artworkDir = path.resolve(process.cwd(), 'dist', 'artwork');
      if (fs.existsSync(artworkDir)) {
        fs.rmSync(artworkDir, { recursive: true, force: true });
      }
    },
  };

  const sampleAliasPath = path.resolve(
    process.cwd(),
    includeSampleData ? 'src/data/sampleData.ts' : 'src/data/emptySampleData.ts',
  );

  return {
    plugins: [react(), stripDevArtworkPlugin],
    resolve: {
      alias: [
        {
          find: './data/sampleData',
          replacement: sampleAliasPath,
        },
      ],
    },
  };
});
