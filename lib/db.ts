import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { config as dotenvConfig } from "dotenv";
import { neonConfig } from "@neondatabase/serverless";
import ws from "ws";

dotenvConfig();
neonConfig.webSocketConstructor = ws;

console.error("[DB initialization] process.env.DATABASE_URL is:", process.env.DATABASE_URL);
let connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (connectionString && connectionString.startsWith('"') && connectionString.endsWith('"')) {
  connectionString = connectionString.slice(1, -1);
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  adapter: PrismaNeon | undefined;
};

const adapter = globalForPrisma.adapter ?? new PrismaNeon({ connectionString });

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.adapter = adapter;
}