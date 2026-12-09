import type { PrismaClient } from "@prisma/client";
import type { Config } from "./config.js";
import { connectionTypeAllowed } from "./byon-shared.js";

type Candidate = {
  groupId: string;
  createdAt: Date;
  group: { tenantId: string | null; connectionId: string | null; claimedAt: Date | null; consentAt: Date | null };
};

// No external call for historical, unapproved or reassigned groups. Recheck
// current ownership, consent and customer connection immediately before AI.
export async function pilotAllowsGemini(prisma: PrismaClient, cfg: Config, msg: Candidate): Promise<boolean> {
  const start = Date.parse(cfg.GEMINI_PILOT_NOT_BEFORE ?? "");
  if (!Number.isFinite(start) || !cfg.GEMINI_PILOT_GROUP_ID || !cfg.GEMINI_PILOT_CONNECTION_ID ||
      msg.groupId !== cfg.GEMINI_PILOT_GROUP_ID || msg.createdAt.getTime() < start ||
      !msg.group.tenantId || msg.group.connectionId !== cfg.GEMINI_PILOT_CONNECTION_ID ||
      !msg.group.claimedAt || !msg.group.consentAt ||
      msg.group.claimedAt.getTime() > start || msg.group.consentAt.getTime() > start) return false;
  const group = await prisma.group.findUnique({where:{id:msg.groupId}});
  if (!group?.enabled || group.gateway !== "WEB" || group.tenantId !== msg.group.tenantId ||
      group.connectionId !== cfg.GEMINI_PILOT_CONNECTION_ID ||
      group.claimedAt?.getTime() !== msg.group.claimedAt.getTime() ||
      group.consentAt?.getTime() !== msg.group.consentAt.getTime()) return false;
  const [connection, policy, plan] = await Promise.all([
    prisma.customerWhatsAppConnection.findUnique({where:{id:cfg.GEMINI_PILOT_CONNECTION_ID}}),
    prisma.whatsAppConnectionPolicy.findUnique({where:{id:"global"}}),
    prisma.tenantSubscription.findUnique({where:{tenantId:msg.group.tenantId}})
  ]);
  return !!connection && connection.active && connection.status === "CONNECTED" &&
    connection.tenantId === msg.group.tenantId && !!policy &&
    connectionTypeAllowed(policy, connection.kind) && plan?.translationEnabled !== false;
}
