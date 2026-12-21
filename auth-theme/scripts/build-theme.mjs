// Builds the Keycloak theme jar (dist_keycloak/). Keycloakify shells out to `mvn`, so this script makes one available:
//   1. a real `mvn` on PATH is used as is;
//   2. otherwise a throwaway `mvn` shim that forwards to the Maven wrapper of ../api (no global Maven install needed).
// The wrapper needs a JDK: JAVA_HOME if set, else the newest JDK of the IntelliJ/Gradle folder ~/.jdks.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";
const env = { ...process.env };

const run = (command, args, options = {}) => spawnSync(command, args, { cwd: root, env, stdio: "inherit", shell: isWindows, ...options });

const hasMvn = spawnSync(isWindows ? "mvn.cmd" : "mvn", ["--version"], { env, stdio: "ignore", shell: isWindows }).status === 0;

if (!hasMvn) {
  const wrapper = path.resolve(root, "..", "api", isWindows ? "mvnw.cmd" : "mvnw");
  if (!existsSync(wrapper)) {
    console.error(`No "mvn" on PATH and no Maven wrapper at ${wrapper}. Install Maven 3.1.1+ or restore api/mvnw.`);
    process.exit(1);
  }

  if (!env.JAVA_HOME) {
    const jdks = path.join(os.homedir(), ".jdks");
    const newest = existsSync(jdks) ? readdirSync(jdks).filter(name => /^(jdk|temurin|corretto|openjdk)/i.test(name)).sort().at(-1) : undefined;
    if (newest) env.JAVA_HOME = path.join(jdks, newest);
  }
  if (!env.JAVA_HOME) {
    console.error("Set JAVA_HOME to a JDK (11+) so the Maven wrapper can run.");
    process.exit(1);
  }

  const shimDir = path.join(root, ".mvn-shim");
  mkdirSync(shimDir, { recursive: true });
  if (isWindows) writeFileSync(path.join(shimDir, "mvn.cmd"), `@echo off\r\ncall "${wrapper}" %*\r\n`);
  else writeFileSync(path.join(shimDir, "mvn"), `#!/bin/sh\nexec "${wrapper}" "$@"\n`, { mode: 0o755 });
  env.PATH = `${shimDir}${path.delimiter}${env.PATH}`;
  console.log(`Using the Maven wrapper of api/ with JAVA_HOME=${env.JAVA_HOME}`);
}

for (const [command, args] of [
  ["npx", ["tsc", "--noEmit"]],
  ["npx", ["vite", "build"]],
  ["npx", ["keycloakify", "build"]],
]) {
  const result = run(command, args);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
