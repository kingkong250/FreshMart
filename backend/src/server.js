const { app } = require("./app");
const { ensureSchema } = require("./dbInit");

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await ensureSchema();
  } catch (error) {
    console.error("Schema initialization failed:", error.message);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FreshMart API running on port ${PORT}`);
  });
}

startServer();
