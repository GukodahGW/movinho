import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import SftpClient from "ssh2-sftp-client";

const DEFAULT_CONFIG = "deploy.config.json";

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  printHelp();
  process.exit(0);
}

const configPath = resolve(process.cwd(), args.config ?? DEFAULT_CONFIG);
const fileConfig = loadConfigFile(configPath, Boolean(args.config));
const config = fileConfig;

validateConfig(config);

const localFile = resolve(process.cwd(), "dist", "bot.cjs");
const buildScript = resolve(process.cwd(), "build.sh");

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

async function main() {
  if (!args.skipBuild) {
    await runBuild(buildScript, config);
  }

  if (!existsSync(localFile)) {
    throw new Error(`Local build output not found: ${localFile}`);
  }

  if (!args.skipUpload) {
    if (shouldUseSftp(config)) {
      await uploadFileSftp(localFile, config);
    } else {
      if (config.ensureRemoteDir) {
        await ensureRemoteDir(config);
      }
      await uploadFileScp(localFile, config);
    }
  }

  if (!args.skipRestart) {
    await restartPm2(config);
  }

  console.log("Deploy complete.");
}

function parseArgs(argv) {
  const result = {
    config: null,
    skipBuild: false,
    skipUpload: false,
    skipRestart: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      result.help = true;
    } else if (arg === "--config") {
      result.config = argv[i + 1];
      i += 1;
    } else if (arg === "--skip-build") {
      result.skipBuild = true;
    } else if (arg === "--skip-upload") {
      result.skipUpload = true;
    } else if (arg === "--skip-restart") {
      result.skipRestart = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return result;
}

function printHelp() {
  console.log(
    [
      "Usage: node deploy.js [--config path] [--skip-build] [--skip-upload] [--skip-restart]",
      "",
      "Options:",
      "  --config path       Path to deploy.config.json (default: ./deploy.config.json)",
      "  --skip-build        Skip running build.sh",
      "  --skip-upload       Skip uploading dist/bot.cjs",
      "  --skip-restart      Skip restarting PM2",
    ].join("\n")
  );
}

function loadConfigFile(configPath, strict) {
  if (!existsSync(configPath)) {
    if (strict) {
      throw new Error(`Config file not found: ${configPath}`);
    }
    return {};
  }

  const raw = readFileSync(configPath, "utf8");
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in ${configPath}`);
  }
}

function validateConfig(config) {
  const missing = [];
  if (!config.host) missing.push("host");
  if (!config.user) missing.push("user");
  if (!config.remotePath) missing.push("remotePath");

  const pm2Command = config.pm2?.command;
  const pm2Name = config.pm2?.name;
  if (!pm2Command && !pm2Name) missing.push("pm2.command or pm2.name");

  if (missing.length > 0) {
    throw new Error(
      [
        "Missing deploy config values:",
        `- ${missing.join("\n- ")}`,
        "",
        "Provide them in deploy.config.json or via environment variables:",
        "DEPLOY_HOST, DEPLOY_USER, DEPLOY_REMOTE_PATH, DEPLOY_PM2_NAME or DEPLOY_PM2_COMMAND.",
      ].join("\n")
    );
  }

  if (
    config.uploadMode &&
    !["scp", "sftp"].includes(String(config.uploadMode).toLowerCase())
  ) {
    throw new Error('Invalid uploadMode. Use "scp" or "sftp".');
  }
}

async function runBuild(buildScriptPath, config) {
  if (!existsSync(buildScriptPath)) {
    throw new Error(`Build script not found: ${buildScriptPath}`);
  }

  const command = config.buildCommand ?? (process.platform === "win32" ? "bash" : "sh");
  const args = config.buildArgs ?? [buildScriptPath];

  console.log("Running build.sh...");
  await run(command, args, { cwd: process.cwd() });
}

async function ensureRemoteDir(config) {
  const remoteDir = getRemoteDir(config.remotePath);
  if (!remoteDir) return;

  const command = buildRemoteCommand(`mkdir -p ${shQuote(remoteDir)}`, config);
  console.log(`Ensuring remote directory: ${remoteDir}`);
  await run("ssh", buildSshArgs(config, command), { cwd: process.cwd() });
}

async function uploadFileScp(localFilePath, config) {
  const target = `${config.user}@${config.host}:${config.remotePath}`;
  const args = buildScpArgs(config, localFilePath, target);

  console.log(`Uploading ${localFilePath} -> ${target}`);
  await run("scp", args, { cwd: process.cwd() });
}

async function uploadFileSftp(localFilePath, config) {
  const target = config.remotePath;
  console.log(`Uploading ${localFilePath} -> ${target} (SFTP)`);

  const sftp = new SftpClient();
  const sshConfig = buildSsh2Config(config);

  try {
    await sftp.connect(sshConfig);

    if (config.ensureRemoteDir) {
      const remoteDir = getRemoteDir(target);
      if (remoteDir) {
        await sftp.mkdir(remoteDir, true);
      }
    }

    await sftp.fastPut(localFilePath, target);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`SFTP upload failed: ${message}`);
  } finally {
    try {
      await sftp.end();
    } catch {
      // Ignore cleanup failures.
    }
  }
}

async function restartPm2(config) {
  const pm2Command = config.pm2?.command
    ? config.pm2.command
    : `pm2 restart ${shQuote(config.pm2.name)}`;

  const command = buildRemoteCommand(pm2Command, config);
  console.log("Restarting PM2...");
  await run("ssh", buildSshArgs(config, command), { cwd: process.cwd() });
}

function shouldUseSftp(config) {
  const mode = config.uploadMode ? String(config.uploadMode).toLowerCase() : "sftp";
  return mode === "sftp";
}

function buildSsh2Config(config) {
  const sshConfig = {
    host: config.host,
    port: config.port ?? 22,
    username: config.user,
  };

  if (config.identityFile) {
    const identityPath = resolveIdentityPath(config.identityFile);
    if (!existsSync(identityPath)) {
      throw new Error(`SSH identity file not found: ${identityPath}`);
    }
    sshConfig.privateKey = readFileSync(identityPath);
  }

  if (config.identityPassphrase) {
    sshConfig.passphrase = config.identityPassphrase;
  }

  if (config.password) {
    sshConfig.password = config.password;
  }

  if (config.readyTimeoutMs) {
    sshConfig.readyTimeout = config.readyTimeoutMs;
  }

  if (config.keepaliveIntervalMs) {
    sshConfig.keepaliveInterval = config.keepaliveIntervalMs;
  }

  if (config.keepaliveCountMax) {
    sshConfig.keepaliveCountMax = config.keepaliveCountMax;
  }

  return sshConfig;
}

function resolveIdentityPath(identityFile) {
  const raw = String(identityFile);
  return isAbsolute(raw) ? raw : resolve(process.cwd(), raw);
}

function buildRemoteCommand(command, config) {
  const commandWithCwd = config.remoteCwd
    ? `cd ${shQuote(config.remoteCwd)} && ${command}`
    : command;

  if (config.useBashLogin) {
    return `bash -lc ${shQuote(commandWithCwd)}`;
  }

  return commandWithCwd;
}

function buildSshArgs(config, command) {
  const args = [];
  if (config.port) {
    args.push("-p", String(config.port));
  }
  if (config.identityFile) {
    args.push("-i", config.identityFile);
  }
  if (Array.isArray(config.sshOptions) && config.sshOptions.length > 0) {
    args.push(...config.sshOptions);
  }
  args.push(`${config.user}@${config.host}`);
  if (command) {
    args.push(command);
  }
  return args;
}

function buildScpArgs(config, localFilePath, target) {
  const args = [];
  if (config.port) {
    args.push("-P", String(config.port));
  }
  if (config.identityFile) {
    args.push("-i", config.identityFile);
  }
  if (Array.isArray(config.sshOptions) && config.sshOptions.length > 0) {
    args.push(...config.sshOptions);
  }
  args.push(localFilePath, target);
  return args;
}

function getRemoteDir(remotePath) {
  const normalized = String(remotePath);
  const lastSlash = normalized.lastIndexOf("/");
  if (lastSlash <= 0) return "";
  return normalized.slice(0, lastSlash);
}

function shQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function run(command, args, options) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });

    child.on("error", (error) => rejectPromise(error));
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        rejectPromise(new Error(`${command} exited with code ${code}`));
      }
    });
  });
}
