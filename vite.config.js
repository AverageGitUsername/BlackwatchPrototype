import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const mediaDir = path.join(rootDir, 'public', 'media');

export default defineConfig(() => ({
  base: './',
  plugins: [react()],
  define: {
    __HAS_AMBIENT_AUDIO__: JSON.stringify(fs.existsSync(path.join(mediaDir, 'ambient.mp3')))
  }
}));
