import { createApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const nest = createApp({ config });
if (config.scheduler) nest.scheduler.start();

nest.server.listen(config.port, () => {
  console.log(`Our Nest is listening on http://localhost:${config.port} (data: ${config.dataDir})`);
  if (!config.publicUrl) console.log('PUBLIC_URL is not set: set it to the https address before installing on phones.');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    nest.close();
    process.exit(0);
  });
}
