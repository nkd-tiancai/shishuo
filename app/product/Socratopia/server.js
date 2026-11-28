// Keep the original entry point while loading configuration from the current build.
import("./scripts/start-server.mjs")
  .then(({ runServer }) => runServer())
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
