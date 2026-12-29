import { PrismaClient } from "@prisma/client";
import { initializeSetupCode } from "./auth.js";
import { getEnv } from "./env.js";

const prisma = new PrismaClient();

try {
  const env = getEnv();
  if (!env.cookieSecret) throw new Error("Missing configured cookie secret");

  const code = await initializeSetupCode(prisma, { ...env, cookieSecret: env.cookieSecret });
  if (code) {
    console.log(code);
  } else {
    console.error("An administrator is already configured.");
    process.exitCode = 1;
  }
} catch {
  console.error("Could not generate a setup code. Check that the dashboard is running with a valid configuration.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
