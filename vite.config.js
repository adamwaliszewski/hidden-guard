import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.glb'],
  // Otherwise Vite discovers the three addons during the first load and reloads the page.
  optimizeDeps: {
    entries: ['index.html', 'scan-poc.html'],
    include: ['three', 'three-mesh-bvh', ...[
      'loaders/GLTFLoader', 'utils/BufferGeometryUtils', 'postprocessing/EffectComposer', 'postprocessing/RenderPass',
      'postprocessing/UnrealBloomPass', 'postprocessing/OutputPass', 'postprocessing/FXAAPass', 'postprocessing/ShaderPass',
    ].map((m) => `three/addons/${m}.js`)],
  },
  // versions/ holds playable copies of older releases, each with its own server.
  server: { port: 5173, open: false, watch: { ignored: ['**/versions/**'] } },
  build: { target: 'esnext', chunkSizeWarningLimit: 2000, rollupOptions: { input: ['index.html', 'scan-poc.html'] } },
});
