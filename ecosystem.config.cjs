module.exports = {
  apps: [
    {
      name: "lontra-agil-evolution-api",
      script: "bot.cjs",
      cwd: __dirname,
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
