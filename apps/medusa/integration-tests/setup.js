const { createServer } = require("node:net");
const { MetadataStorage } = require("@medusajs/framework/mikro-orm/core");

MetadataStorage.clear();

// The client for Resend is made when Medusa starts, before a test can say where
// its emails go. So each suite gets a free local port first, and startResend()
// listens on it. Without startResend() an email fails, and no test can send a real one.
module.exports = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      process.env.RESEND_BASE_URL = `http://127.0.0.1:${server.address().port}`;
      server.close(resolve);
    });
  });
