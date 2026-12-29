import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  assetsInclude: ['**/*.glb'],
  // Otherwise Vite discovers the three addons during the first load and reloads the page.
  optimizeDeps: {
    include: ['three', 'three-mesh-bvh', ...[
      'loaders/GLTFLoader', 'utils/BufferGeometryUtils', 'postprocessing/EffectComposer', 'postprocessing/RenderPass',
      'postprocessing/UnrealBloomPass', 'postprocessing/OutputPass', 'postprocessing/FXAAPass', 'postprocessing/ShaderPass',
    ].map((m) => `three/addons/${m}.js`)],
  },
  server: { port: 5190, strictPort: true, open: false },
  build: { target: 'esnext', chunkSizeWarningLimit: 2000 },
});
