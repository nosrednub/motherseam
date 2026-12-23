// Build the whole game as one self-contained page for a Claude artifact:
// npm run build:artifact  ->  dist-artifact/motherseam.html
// It's a complete HTML document, so it also opens straight from disk.
import { defineConfig, type Plugin } from 'vite';

/** Put the bundled script inside the page, so the HTML file is all there is. */
function inlineScript(): Plugin {
  return {
    name: 'inline-script',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName === 'artifact.html');
      if (!html || html.type !== 'asset') return;
      let page = String(html.source);
      for (const [name, chunk] of Object.entries(bundle)) {
        if (chunk.type !== 'chunk') continue;
        const tag = new RegExp(`<script[^>]*src="[^"]*${chunk.fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*></script>`);
        if (!tag.test(page)) continue;
        // a "</script" inside the code would end the tag early
        page = page.replace(tag, () => `<script type="module">\n${chunk.code.replace(/<\/script/gi, '<\\/script')}\n</script>`);
        delete bundle[name];
      }
      page = page.replace(/<link rel="modulepreload"[^>]*>/g, '');
      html.source = page.trim() + '\n';
      html.fileName = 'motherseam.html';
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [inlineScript()],
  build: {
    outDir: 'dist-artifact',
    rollupOptions: { input: 'artifact.html', output: { inlineDynamicImports: true } },
    emptyOutDir: true,
    modulePreload: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
  },
});
