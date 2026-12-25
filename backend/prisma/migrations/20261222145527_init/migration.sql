-- CreateEnum
CREATE TYPE "OrganizationRole" AS ENUM ('OWNER', 'ADMIN', 'ANALYST_N2', 'OPERATOR_N1', 'VIEWER');

-- CreateEnum
CREATE TYPE "AiProviderScope" AS ENUM ('ORGANIZATION', 'USER');

-- CreateEnum
CREATE TYPE "AiProviderType" AS ENUM ('OPENAI', 'ANTHROPIC', 'GEMINI', 'OPENAI_COMPATIBLE', 'OLLAMA');

-- CreateEnum
CREATE TYPE "AiProviderTestStatus" AS ENUM ('UNTESTED', 'OK', 'ERROR');

-- CreateEnum
CREATE TYPE "AiContextType" AS ENUM ('GENERAL', 'RESOURCE', 'EVENT', 'RFO');

-- CreateEnum
CREATE TYPE "AiMessageRole" AS ENUM ('SYSTEM', 'USER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "NetworkResourceType" AS ENUM ('ROUTER', 'SWITCH', 'OLT', 'SERVER', 'RADIO', 'UPS', 'FIREWALL', 'LINK_ENDPOINT', 'OTHER');

-- CreateEnum
CREATE TYPE "ResourceStatus" AS ENUM ('UP', 'DEGRADED', 'DOWN', 'MAINTENANCE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "LocalCheckType" AS ENUM ('ICMP', 'TCP', 'HTTP');

-- CreateEnum
CREATE TYPE "MonitoringSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO');

-- CreateEnum
CREATE TYPE "MonitoringEventStatus" AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "MonitoringIntegrationType" AS ENUM ('ZABBIX', 'MONSTA', 'THE_DUDE');

-- CreateEnum
CREATE TYPE "IntegrationSyncStatus" AS ENUM ('IDLE', 'OK', 'ERROR');

-- CreateEnum
CREATE TYPE "RfoStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "RfoSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "RfoRootCauseCategory" AS ENUM ('FIBER_CUT', 'POWER_FAILURE', 'HARDWARE_FAILURE', 'ROUTING_BGP', 'DDOS', 'SOFTWARE_BUG', 'HUMAN_ERROR', 'UPSTREAM_PROVIDER', 'WEATHER', 'OTHER');

-- CreateEnum
CREATE TYPE "RfoTimelineEventType" AS ENUM ('DETECTION', 'NOTIFICATION', 'DIAGNOSIS', 'FIELD_ACTION', 'MITIGATION', 'RECOVERY', 'NOTE');

-- CreateEnum
CREATE TYPE "RfoActionType" AS ENUM ('CORRECTIVE', 'PREVENTIVE');

-- CreateEnum
CREATE TYPE "RfoActionStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "cnpj" VARCHAR(20),
    "asn" VARCHAR(20),
    "logoUrl" TEXT,
    "primaryColor" VARCHAR(7),
    "timezone" VARCHAR(50) NOT NULL DEFAULT 'America/Sao_Paulo',
    "rfoPrefix" VARCHAR(15) NOT NULL DEFAULT 'RFO',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(180) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "phone" VARCHAR(30),
    "avatarUrl" TEXT,
    "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastLoginAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_members" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "OrganizationRole" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "userAgent" TEXT,
    "ipAddress" VARCHAR(45),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "email" VARCHAR(180) NOT NULL,
    "role" "OrganizationRole" NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "invitedById" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID,
    "userId" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entityType" VARCHAR(60),
    "entityId" UUID,
    "metadataJson" JSONB,
    "ipAddress" VARCHAR(45),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_providers" (
    "id" UUID NOT NULL,
    "scope" "AiProviderScope" NOT NULL,
    "organizationId" UUID,
    "userId" UUID,
    "name" VARCHAR(100) NOT NULL,
    "providerType" "AiProviderType" NOT NULL,
    "baseUrl" TEXT,
    "encryptedApiKey" TEXT,
    "keyHint" VARCHAR(20),
    "defaultModel" VARCHAR(120) NOT NULL,
    "extraConfigJson" JSONB,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastTestStatus" "AiProviderTestStatus" NOT NULL DEFAULT 'UNTESTED',
    "lastTestedAt" TIMESTAMPTZ(3),
    "lastTestError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "aiProviderId" UUID,
    "modelOverride" VARCHAR(120),
    "title" VARCHAR(200) NOT NULL,
    "contextType" "AiContextType" NOT NULL DEFAULT 'GENERAL',
    "contextId" UUID,
    "contextSummary" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "role" "AiMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "providerUsed" VARCHAR(80),
    "modelUsed" VARCHAR(120),
    "tokensInput" INTEGER,
    "tokensOutput" INTEGER,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pops" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(30),
    "description" TEXT,
    "address" TEXT,
    "city" VARCHAR(80),
    "state" VARCHAR(40),
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "pops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "network_resources" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "popId" UUID,
    "name" VARCHAR(150) NOT NULL,
    "hostname" VARCHAR(255),
    "ipAddress" VARCHAR(45),
    "resourceType" "NetworkResourceType" NOT NULL DEFAULT 'ROUTER',
    "vendor" VARCHAR(80),
    "model" VARCHAR(80),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "integrationId" UUID,
    "externalHostId" VARCHAR(120),
    "status" "ResourceStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastStatusChangeAt" TIMESTAMPTZ(3),
    "lastCheckedAt" TIMESTAMPTZ(3),
    "lastLatencyMs" DOUBLE PRECISION,
    "lastPacketLossPct" DOUBLE PRECISION,
    "notes" TEXT,
    "metadataJson" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "network_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "local_monitor_rules" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "checkType" "LocalCheckType" NOT NULL,
    "target" VARCHAR(255) NOT NULL,
    "port" INTEGER,
    "intervalSec" INTEGER NOT NULL DEFAULT 60,
    "timeoutMs" INTEGER NOT NULL DEFAULT 3000,
    "expectedHttpStatus" INTEGER DEFAULT 200,
    "latencyWarnMs" INTEGER,
    "lossWarnPct" INTEGER,
    "failureThreshold" INTEGER NOT NULL DEFAULT 2,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastRunAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "local_monitor_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitoring_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "resourceId" UUID,
    "integrationId" UUID,
    "externalEventId" VARCHAR(120),
    "severity" "MonitoringSeverity" NOT NULL DEFAULT 'HIGH',
    "status" "MonitoringEventStatus" NOT NULL DEFAULT 'ACTIVE',
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "rawPayloadJson" JSONB,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" TIMESTAMPTZ(3),
    "acknowledgedById" UUID,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monitoring_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_metric_samples" (
    "id" BIGSERIAL NOT NULL,
    "organizationId" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "ruleId" UUID,
    "status" "ResourceStatus" NOT NULL,
    "latencyMs" DOUBLE PRECISION,
    "packetLossPct" DOUBLE PRECISION,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resource_metric_samples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "monitoring_integrations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" "MonitoringIntegrationType" NOT NULL,
    "baseUrl" TEXT,
    "encryptedCredentials" TEXT,
    "credentialsHint" VARCHAR(40),
    "webhookTokenHash" VARCHAR(64),
    "encryptedWebhookToken" TEXT,
    "syncIntervalSec" INTEGER NOT NULL DEFAULT 60,
    "configJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMPTZ(3),
    "lastSyncStatus" "IntegrationSyncStatus" NOT NULL DEFAULT 'IDLE',
    "lastSyncError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "monitoring_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_host_discoveries" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "integrationId" UUID NOT NULL,
    "externalHostId" VARCHAR(120) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "ipAddress" VARCHAR(45),
    "lastStatus" "ResourceStatus" NOT NULL DEFAULT 'UNKNOWN',
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rawMetaJson" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "external_host_discoveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfos" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "protocolNumber" VARCHAR(30) NOT NULL,
    "sequenceYear" INTEGER NOT NULL,
    "sequenceNumber" INTEGER NOT NULL,
    "externalTicket" VARCHAR(80),
    "title" VARCHAR(200) NOT NULL,
    "status" "RfoStatus" NOT NULL DEFAULT 'DRAFT',
    "severity" "RfoSeverity" NOT NULL DEFAULT 'HIGH',
    "rootCauseCategory" "RfoRootCauseCategory",
    "rootCauseDetail" TEXT,
    "impactSummary" TEXT,
    "affectedCustomersEstimate" INTEGER,
    "technicalReport" TEXT,
    "executiveReport" TEXT,
    "incidentStartedAt" TIMESTAMPTZ(3),
    "detectedAt" TIMESTAMPTZ(3),
    "resolvedAt" TIMESTAMPTZ(3),
    "durationMinutes" INTEGER,
    "mttrMinutes" INTEGER,
    "createdById" UUID NOT NULL,
    "approvedById" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "sourceEventId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "rfos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfo_timeline_events" (
    "id" UUID NOT NULL,
    "rfoId" UUID NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "eventType" "RfoTimelineEventType" NOT NULL DEFAULT 'NOTE',
    "description" TEXT NOT NULL,
    "authorId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfo_timeline_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfo_action_items" (
    "id" UUID NOT NULL,
    "rfoId" UUID NOT NULL,
    "actionType" "RfoActionType" NOT NULL,
    "description" TEXT NOT NULL,
    "ownerName" VARCHAR(120) NOT NULL,
    "ownerUserId" UUID,
    "dueDate" DATE,
    "status" "RfoActionStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rfo_action_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfo_resources" (
    "id" UUID NOT NULL,
    "rfoId" UUID NOT NULL,
    "resourceId" UUID,
    "popId" UUID,
    "label" VARCHAR(150) NOT NULL,

    CONSTRAINT "rfo_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfo_attachments" (
    "id" UUID NOT NULL,
    "rfoId" UUID NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfo_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE INDEX "organizations_isActive_deletedAt_idx" ON "organizations"("isActive", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");

-- CreateIndex
CREATE INDEX "organization_members_userId_isActive_idx" ON "organization_members"("userId", "isActive");

-- CreateIndex
CREATE INDEX "organization_members_organizationId_isActive_idx" ON "organization_members"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "organization_members_organizationId_userId_key" ON "organization_members"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_revokedAt_idx" ON "refresh_tokens"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_tokenHash_key" ON "invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "invitations_organizationId_email_idx" ON "invitations"("organizationId", "email");

-- CreateIndex
CREATE INDEX "invitations_expiresAt_idx" ON "invitations"("expiresAt");

-- CreateIndex
CREATE INDEX "audit_logs_organizationId_createdAt_idx" ON "audit_logs"("organizationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_userId_createdAt_idx" ON "audit_logs"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "ai_providers_organizationId_scope_isActive_idx" ON "ai_providers"("organizationId", "scope", "isActive");

-- CreateIndex
CREATE INDEX "ai_providers_userId_scope_isActive_idx" ON "ai_providers"("userId", "scope", "isActive");

-- CreateIndex
CREATE INDEX "ai_conversations_organizationId_userId_updatedAt_idx" ON "ai_conversations"("organizationId", "userId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "ai_messages_conversationId_createdAt_idx" ON "ai_messages"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "pops_organizationId_deletedAt_idx" ON "pops"("organizationId", "deletedAt");

-- CreateIndex
CREATE INDEX "network_resources_organizationId_deletedAt_idx" ON "network_resources"("organizationId", "deletedAt");

-- CreateIndex
CREATE INDEX "network_resources_organizationId_status_idx" ON "network_resources"("organizationId", "status");

-- CreateIndex
CREATE INDEX "network_resources_popId_idx" ON "network_resources"("popId");

-- CreateIndex
CREATE INDEX "network_resources_integrationId_externalHostId_idx" ON "network_resources"("integrationId", "externalHostId");

-- CreateIndex
CREATE INDEX "local_monitor_rules_isActive_nextRunAt_idx" ON "local_monitor_rules"("isActive", "nextRunAt");

-- CreateIndex
CREATE INDEX "local_monitor_rules_organizationId_resourceId_idx" ON "local_monitor_rules"("organizationId", "resourceId");

-- CreateIndex
CREATE INDEX "monitoring_events_organizationId_status_startedAt_idx" ON "monitoring_events"("organizationId", "status", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "monitoring_events_resourceId_status_idx" ON "monitoring_events"("resourceId", "status");

-- CreateIndex
CREATE INDEX "monitoring_events_integrationId_externalEventId_idx" ON "monitoring_events"("integrationId", "externalEventId");

-- CreateIndex
CREATE INDEX "resource_metric_samples_resourceId_recordedAt_idx" ON "resource_metric_samples"("resourceId", "recordedAt" DESC);

-- CreateIndex
CREATE INDEX "resource_metric_samples_organizationId_recordedAt_idx" ON "resource_metric_samples"("organizationId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "monitoring_integrations_webhookTokenHash_key" ON "monitoring_integrations"("webhookTokenHash");

-- CreateIndex
CREATE INDEX "monitoring_integrations_organizationId_isActive_idx" ON "monitoring_integrations"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "monitoring_integrations_type_isActive_idx" ON "monitoring_integrations"("type", "isActive");

-- CreateIndex
CREATE INDEX "external_host_discoveries_organizationId_lastSeenAt_idx" ON "external_host_discoveries"("organizationId", "lastSeenAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "external_host_discoveries_integrationId_externalHostId_key" ON "external_host_discoveries"("integrationId", "externalHostId");

-- CreateIndex
CREATE INDEX "rfos_organizationId_sequenceYear_sequenceNumber_idx" ON "rfos"("organizationId", "sequenceYear", "sequenceNumber");

-- CreateIndex
CREATE INDEX "rfos_organizationId_status_createdAt_idx" ON "rfos"("organizationId", "status", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "rfos_organizationId_protocolNumber_key" ON "rfos"("organizationId", "protocolNumber");

-- CreateIndex
CREATE INDEX "rfo_timeline_events_rfoId_occurredAt_idx" ON "rfo_timeline_events"("rfoId", "occurredAt");

-- CreateIndex
CREATE INDEX "rfo_action_items_rfoId_actionType_idx" ON "rfo_action_items"("rfoId", "actionType");

-- CreateIndex
CREATE INDEX "rfo_resources_rfoId_idx" ON "rfo_resources"("rfoId");

-- CreateIndex
CREATE INDEX "rfo_attachments_rfoId_idx" ON "rfo_attachments"("rfoId");

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_providers" ADD CONSTRAINT "ai_providers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_aiProviderId_fkey" FOREIGN KEY ("aiProviderId") REFERENCES "ai_providers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pops" ADD CONSTRAINT "pops_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_resources" ADD CONSTRAINT "network_resources_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_resources" ADD CONSTRAINT "network_resources_popId_fkey" FOREIGN KEY ("popId") REFERENCES "pops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "network_resources" ADD CONSTRAINT "network_resources_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "monitoring_integrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_monitor_rules" ADD CONSTRAINT "local_monitor_rules_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_monitor_rules" ADD CONSTRAINT "local_monitor_rules_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "network_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitoring_events" ADD CONSTRAINT "monitoring_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitoring_events" ADD CONSTRAINT "monitoring_events_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "network_resources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitoring_events" ADD CONSTRAINT "monitoring_events_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "monitoring_integrations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitoring_events" ADD CONSTRAINT "monitoring_events_acknowledgedById_fkey" FOREIGN KEY ("acknowledgedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_metric_samples" ADD CONSTRAINT "resource_metric_samples_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "network_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_metric_samples" ADD CONSTRAINT "resource_metric_samples_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "local_monitor_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monitoring_integrations" ADD CONSTRAINT "monitoring_integrations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_host_discoveries" ADD CONSTRAINT "external_host_discoveries_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_host_discoveries" ADD CONSTRAINT "external_host_discoveries_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "monitoring_integrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfos" ADD CONSTRAINT "rfos_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfos" ADD CONSTRAINT "rfos_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfos" ADD CONSTRAINT "rfos_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfos" ADD CONSTRAINT "rfos_sourceEventId_fkey" FOREIGN KEY ("sourceEventId") REFERENCES "monitoring_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_timeline_events" ADD CONSTRAINT "rfo_timeline_events_rfoId_fkey" FOREIGN KEY ("rfoId") REFERENCES "rfos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_timeline_events" ADD CONSTRAINT "rfo_timeline_events_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_action_items" ADD CONSTRAINT "rfo_action_items_rfoId_fkey" FOREIGN KEY ("rfoId") REFERENCES "rfos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_action_items" ADD CONSTRAINT "rfo_action_items_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_resources" ADD CONSTRAINT "rfo_resources_rfoId_fkey" FOREIGN KEY ("rfoId") REFERENCES "rfos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_resources" ADD CONSTRAINT "rfo_resources_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "network_resources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_resources" ADD CONSTRAINT "rfo_resources_popId_fkey" FOREIGN KEY ("popId") REFERENCES "pops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_attachments" ADD CONSTRAINT "rfo_attachments_rfoId_fkey" FOREIGN KEY ("rfoId") REFERENCES "rfos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfo_attachments" ADD CONSTRAINT "rfo_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
