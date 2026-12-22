// The locked frame's HTML and its rules, as a pure function so they can be
// tested. app/runner/frame/route.ts serves it.

export type FrameAssets = { runnerBase: string; pyodideBase: string };

/**
 * The frame's Content-Security-Policy. Nothing is allowed unless it is listed:
 * scripts and requests only from the runner's own files, and workers only from
 * text the frame already has (blob: or data:). A worker made that way keeps these rules,
 * so the fellow's code can't reach a platform address or any other site.
 */
export function framePolicy(origin: string): string {
  const files = `${origin}/_next/static/runner/`;
  return [
    "sandbox allow-scripts",
    "default-src 'none'",
    // blob: is how the worker imports the fellow's code. 'unsafe-eval' lets the fellow's code use eval, and Python compile WebAssembly.
    // In here that gives nothing away: any code it could make has the same limits.
    `script-src ${files} blob: 'unsafe-eval' 'wasm-unsafe-eval'`,
    `connect-src ${files}`,
    "worker-src blob: data:",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${origin}`,
  ].join("; ");
}

export function frameResponse(origin: string, { runnerBase, pyodideBase }: FrameAssets): Response {
  // Every value is ours: the request's own origin (already parsed as a URL) and build constants.
  const html = `<!doctype html>
<html lang="en" data-page-origin="${origin}" data-runner-base="${origin}${runnerBase}" data-pyodide-base="${origin}${pyodideBase}">
<head><meta charset="utf-8"><title>Code runner</title></head>
<body><script type="module" crossorigin src="${origin}${runnerBase}frame.js"></script></body>
</html>
`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": framePolicy(origin),
      "cache-control": "no-cache",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}
