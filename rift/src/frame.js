/** Small windows that VoidSync's music or watchroom goes on in. They're see-through, and src/tear.js draws their edge into the page. */
export const FRAME = {
  options: { transparent: true, backgroundColor: '#00000000', hasShadow: false, minWidth: 280, minHeight: 240 },
  css: `html, body { background: transparent !important }
body .block.widget { inset: 16px; width: calc(100vw - 32px) !important; height: calc(100% - 32px) !important; border-radius: 14px; overflow: hidden }
#rift-edge { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2147483647 }`,
}
