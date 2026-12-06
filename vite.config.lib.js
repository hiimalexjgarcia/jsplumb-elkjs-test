import { resolve } from 'path'
export default {
  build: {
    lib: {
      entry: resolve(import.meta.dirname, 'src/index.ts'),
      name: 'JsplumbElkjsGraph',
      fileName: 'index',
      formats: ['es']
    },
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      external: ['elkjs']
    }
  }
}
