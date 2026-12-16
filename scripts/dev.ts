export {};

const apiProc = Bun.spawn(['bun', '--watch', 'src/server/index.ts'], {
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
});

const webProc = Bun.spawn(['bunx', 'vite'], {
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
});

function shutdown() {
  try {
    apiProc.kill();
  } catch {}
  try {
    webProc.kill();
  } catch {}
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await Promise.race([apiProc.exited, webProc.exited]);
shutdown();
