// ecosystem.config.js
const dotenv = require("dotenv");
const path = require("path");

const env = dotenv.parse(require("fs").readFileSync(path.resolve(__dirname, ".env")));

module.exports = {
  apps: [
    {
      name: "dokima-api",
      cwd: "/opt/dokima/dokima-backend",
      script: "dist/server.js",
      instances: 1,
      env: { NODE_ENV: "production", ...env },
      max_memory_restart: "2G",
      error_file: "/opt/dokima/logs/backend-api-error.log",
      out_file: "/opt/dokima/logs/backend-api-out.log",
      merge_logs: true,
      time: true,
    },
  ],
};
