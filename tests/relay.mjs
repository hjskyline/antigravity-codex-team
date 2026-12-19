// Single offline suite for contributors and macOS CI. Never call a live worker.
for (const file of ['probe','subscription','adaptive','workers']) {
  await import('./'+file+'.mjs');
}
