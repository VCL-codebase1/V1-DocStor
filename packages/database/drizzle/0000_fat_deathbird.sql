CREATE SCHEMA "app";
--> statement-breakpoint
CREATE SCHEMA "audit";
--> statement-breakpoint
CREATE TABLE "app"."tenant_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branding_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"session_timeout_minutes" integer DEFAULT 480 NOT NULL,
	"mfa_required" boolean DEFAULT true NOT NULL,
	"allow_company_branding_override" boolean DEFAULT false NOT NULL,
	"allow_company_review_override" boolean DEFAULT true NOT NULL,
	"default_review_cycle_days" integer DEFAULT 365 NOT NULL,
	"notification_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_settings_session_timeout_chk" CHECK ("app"."tenant_settings"."session_timeout_minutes" BETWEEN 15 AND 1440),
	CONSTRAINT "tenant_settings_review_cycle_chk" CHECK ("app"."tenant_settings"."default_review_cycle_days" > 0),
	CONSTRAINT "tenant_settings_version_chk" CHECK ("app"."tenant_settings"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "app"."tenant_storage_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"allocated_quota_bytes" bigint NOT NULL,
	"used_bytes" bigint DEFAULT 0 NOT NULL,
	"reserved_bytes" bigint DEFAULT 0 NOT NULL,
	"last_reconciled_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_storage_allocated_nonneg_chk" CHECK ("app"."tenant_storage_usage"."allocated_quota_bytes" >= 0),
	CONSTRAINT "tenant_storage_used_nonneg_chk" CHECK ("app"."tenant_storage_usage"."used_bytes" >= 0),
	CONSTRAINT "tenant_storage_reserved_nonneg_chk" CHECK ("app"."tenant_storage_usage"."reserved_bytes" >= 0),
	CONSTRAINT "tenant_storage_version_chk" CHECK ("app"."tenant_storage_usage"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "app"."tenants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"display_name" text NOT NULL,
	"legal_name" text NOT NULL,
	"slug" text NOT NULL,
	"tenant_type" text DEFAULT 'enterprise' NOT NULL,
	"status" text DEFAULT 'provisioning' NOT NULL,
	"country_code" text NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"locale" text DEFAULT 'en-GB' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenants_slug_format_chk" CHECK ("app"."tenants"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "tenants_type_chk" CHECK ("app"."tenants"."tenant_type" IN ('enterprise', 'subsidiary_group', 'single_entity', 'trial', 'internal_sandbox')),
	CONSTRAINT "tenants_status_chk" CHECK ("app"."tenants"."status" IN ('provisioning', 'active', 'suspended', 'read_only', 'archived')),
	CONSTRAINT "tenants_country_code_chk" CHECK (char_length("app"."tenants"."country_code") = 2),
	CONSTRAINT "tenants_version_chk" CHECK ("app"."tenants"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "app"."branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"branch_type" text DEFAULT 'regional_office' NOT NULL,
	"address_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branches_tenant_company_id_uq" UNIQUE("tenant_id","company_id","id"),
	CONSTRAINT "branches_code_format_chk" CHECK ("app"."branches"."code" ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
	CONSTRAINT "branches_type_chk" CHECK ("app"."branches"."branch_type" IN ('head_office', 'regional_office', 'site', 'warehouse', 'laboratory', 'other')),
	CONSTRAINT "branches_status_chk" CHECK ("app"."branches"."status" IN ('active', 'inactive', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "app"."companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"parent_company_id" uuid,
	"legal_name" text NOT NULL,
	"display_name" text NOT NULL,
	"company_code" text NOT NULL,
	"registration_reference" text,
	"company_type" text DEFAULT 'operating_company' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"country_code" text NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"branding_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "companies_no_self_parent_chk" CHECK ("app"."companies"."parent_company_id" IS NULL OR "app"."companies"."parent_company_id" <> "app"."companies"."id"),
	CONSTRAINT "companies_code_format_chk" CHECK ("app"."companies"."company_code" ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
	CONSTRAINT "companies_type_chk" CHECK ("app"."companies"."company_type" IN ('holding', 'operating_company', 'subsidiary', 'division', 'branch_entity')),
	CONSTRAINT "companies_status_chk" CHECK ("app"."companies"."status" IN ('active', 'inactive', 'archived')),
	CONSTRAINT "companies_country_code_chk" CHECK (char_length("app"."companies"."country_code") = 2),
	CONSTRAINT "companies_version_chk" CHECK ("app"."companies"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "app"."company_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"branding_override" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"review_cycle_days_override" integer,
	"notification_override" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_settings_review_cycle_chk" CHECK ("app"."company_settings"."review_cycle_days_override" IS NULL OR "app"."company_settings"."review_cycle_days_override" > 0),
	CONSTRAINT "company_settings_version_chk" CHECK ("app"."company_settings"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "app"."departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"parent_department_id" uuid,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "departments_tenant_company_id_uq" UNIQUE("tenant_id","company_id","id"),
	CONSTRAINT "departments_no_self_parent_chk" CHECK ("app"."departments"."parent_department_id" IS NULL OR "app"."departments"."parent_department_id" <> "app"."departments"."id"),
	CONSTRAINT "departments_code_format_chk" CHECK ("app"."departments"."code" ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
	CONSTRAINT "departments_status_chk" CHECK ("app"."departments"."status" IN ('active', 'inactive', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "app"."platform_admin_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_profile_id" uuid NOT NULL,
	"platform_role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"granted_by_user_id" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"revocation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_admin_role_chk" CHECK ("app"."platform_admin_assignments"."platform_role" IN ('platform_super_admin', 'platform_support_admin', 'platform_security_auditor')),
	CONSTRAINT "platform_admin_status_chk" CHECK ("app"."platform_admin_assignments"."status" IN ('active', 'suspended', 'revoked', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "app"."user_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_user_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"avatar_reference" text,
	"locale" text DEFAULT 'en-GB' NOT NULL,
	"timezone" text DEFAULT 'UTC' NOT NULL,
	"status" text DEFAULT 'pending_activation' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_status_chk" CHECK ("app"."user_profiles"."status" IN ('pending_activation', 'active', 'suspended', 'deactivated'))
);
--> statement-breakpoint
CREATE TABLE "app"."company_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"tenant_membership_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"job_title" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_memberships_tenant_company_id_uq" UNIQUE("tenant_id","company_id","id"),
	CONSTRAINT "company_memberships_status_chk" CHECK ("app"."company_memberships"."status" IN ('active', 'suspended', 'revoked', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "app"."department_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"company_membership_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "department_memberships_status_chk" CHECK ("app"."department_memberships"."status" IN ('active', 'suspended', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "app"."tenant_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_profile_id" uuid NOT NULL,
	"membership_type" text DEFAULT 'employee' NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	"employee_reference" text,
	"job_title" text,
	"joined_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"suspended_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"revocation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_memberships_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "tenant_memberships_type_chk" CHECK ("app"."tenant_memberships"."membership_type" IN ('employee', 'contractor', 'external_auditor', 'partner', 'service')),
	CONSTRAINT "tenant_memberships_status_chk" CHECK ("app"."tenant_memberships"."status" IN ('invited', 'active', 'suspended', 'revoked', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "app"."permissions" (
	"code" text PRIMARY KEY NOT NULL,
	"module" text NOT NULL,
	"description" text NOT NULL,
	"is_privileged" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permissions_code_format_chk" CHECK ("app"."permissions"."code" ~ '^[a-z0-9_]+:[a-z0-9_]+$'),
	CONSTRAINT "permissions_status_chk" CHECK ("app"."permissions"."status" IN ('active', 'deprecated'))
);
--> statement-breakpoint
CREATE TABLE "app"."role_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"tenant_membership_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"scope_type" text NOT NULL,
	"company_id" uuid,
	"department_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"granted_by_user_id" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"revocation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_assignments_scope_type_chk" CHECK ("app"."role_assignments"."scope_type" IN ('tenant', 'company', 'department')),
	CONSTRAINT "role_assignments_valid_scope_chk" CHECK ((
        ("app"."role_assignments"."scope_type" = 'tenant' AND "app"."role_assignments"."company_id" IS NULL AND "app"."role_assignments"."department_id" IS NULL) OR
        ("app"."role_assignments"."scope_type" = 'company' AND "app"."role_assignments"."company_id" IS NOT NULL AND "app"."role_assignments"."department_id" IS NULL) OR
        ("app"."role_assignments"."scope_type" = 'department' AND "app"."role_assignments"."company_id" IS NOT NULL AND "app"."role_assignments"."department_id" IS NOT NULL)
      )),
	CONSTRAINT "role_assignments_status_chk" CHECK ("app"."role_assignments"."status" IN ('active', 'suspended', 'revoked', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "app"."role_permissions" (
	"tenant_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"permission_code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "role_permissions_pk" PRIMARY KEY("tenant_id","role_id","permission_code")
);
--> statement-breakpoint
CREATE TABLE "app"."roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_system_template" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "roles_code_format_chk" CHECK ("app"."roles"."code" ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
	CONSTRAINT "roles_status_chk" CHECK ("app"."roles"."status" IN ('active', 'inactive', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "app"."invitation_company_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"company_id" uuid NOT NULL,
	"department_id" uuid,
	"job_title" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."invitation_role_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"scope_type" text NOT NULL,
	"company_id" uuid,
	"department_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inv_role_assignments_scope_type_chk" CHECK ("app"."invitation_role_assignments"."scope_type" IN ('tenant', 'company', 'department')),
	CONSTRAINT "inv_role_assignments_valid_scope_chk" CHECK ((
        ("app"."invitation_role_assignments"."scope_type" = 'tenant' AND "app"."invitation_role_assignments"."company_id" IS NULL AND "app"."invitation_role_assignments"."department_id" IS NULL) OR
        ("app"."invitation_role_assignments"."scope_type" = 'company' AND "app"."invitation_role_assignments"."company_id" IS NOT NULL AND "app"."invitation_role_assignments"."department_id" IS NULL) OR
        ("app"."invitation_role_assignments"."scope_type" = 'department' AND "app"."invitation_role_assignments"."company_id" IS NOT NULL AND "app"."invitation_role_assignments"."department_id" IS NOT NULL)
      ))
);
--> statement-breakpoint
CREATE TABLE "app"."invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email_normalized" text NOT NULL,
	"invited_display_name" text,
	"membership_type" text DEFAULT 'employee' NOT NULL,
	"token_hash" text NOT NULL,
	"provider_invitation_ref" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"revocation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_tenant_id_id_uq" UNIQUE("tenant_id","id"),
	CONSTRAINT "invitations_email_normalized_chk" CHECK ("app"."invitations"."email_normalized" = lower(btrim("app"."invitations"."email_normalized")) AND length("app"."invitations"."email_normalized") > 3),
	CONSTRAINT "invitations_membership_type_chk" CHECK ("app"."invitations"."membership_type" IN ('employee', 'contractor', 'external_auditor', 'partner', 'service')),
	CONSTRAINT "invitations_status_chk" CHECK ("app"."invitations"."status" IN ('pending', 'accepted', 'expired', 'revoked')),
	CONSTRAINT "invitations_expiry_after_create_chk" CHECK ("app"."invitations"."expires_at" > "app"."invitations"."created_at")
);
--> statement-breakpoint
CREATE TABLE "audit"."events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid,
	"actor_user_id" uuid,
	"actor_type" text DEFAULT 'user' NOT NULL,
	"event_type" text NOT NULL,
	"target_entity_type" text NOT NULL,
	"target_entity_id" text,
	"outcome" text DEFAULT 'success' NOT NULL,
	"correlation_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"before_state" jsonb,
	"after_state" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_events_actor_type_chk" CHECK ("audit"."events"."actor_type" IN ('user', 'platform_admin', 'system')),
	CONSTRAINT "audit_events_outcome_chk" CHECK ("audit"."events"."outcome" IN ('success', 'denied', 'failure'))
);
--> statement-breakpoint
ALTER TABLE "app"."tenant_settings" ADD CONSTRAINT "tenant_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tenant_storage_usage" ADD CONSTRAINT "tenant_storage_usage_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."branches" ADD CONSTRAINT "branches_company_same_tenant_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."companies" ADD CONSTRAINT "companies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."companies" ADD CONSTRAINT "companies_parent_same_tenant_fk" FOREIGN KEY ("tenant_id","parent_company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."company_settings" ADD CONSTRAINT "company_settings_company_same_tenant_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."departments" ADD CONSTRAINT "departments_company_same_tenant_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."departments" ADD CONSTRAINT "departments_parent_same_company_fk" FOREIGN KEY ("tenant_id","company_id","parent_department_id") REFERENCES "app"."departments"("tenant_id","company_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."platform_admin_assignments" ADD CONSTRAINT "platform_admin_assignments_user_profile_id_user_profiles_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."platform_admin_assignments" ADD CONSTRAINT "platform_admin_assignments_granted_by_user_id_user_profiles_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."platform_admin_assignments" ADD CONSTRAINT "platform_admin_assignments_revoked_by_user_id_user_profiles_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."company_memberships" ADD CONSTRAINT "company_memberships_tenant_member_fk" FOREIGN KEY ("tenant_id","tenant_membership_id") REFERENCES "app"."tenant_memberships"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."company_memberships" ADD CONSTRAINT "company_memberships_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."department_memberships" ADD CONSTRAINT "department_memberships_company_member_fk" FOREIGN KEY ("tenant_id","company_id","company_membership_id") REFERENCES "app"."company_memberships"("tenant_id","company_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."department_memberships" ADD CONSTRAINT "department_memberships_department_fk" FOREIGN KEY ("tenant_id","company_id","department_id") REFERENCES "app"."departments"("tenant_id","company_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tenant_memberships" ADD CONSTRAINT "tenant_memberships_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tenant_memberships" ADD CONSTRAINT "tenant_memberships_user_profile_id_user_profiles_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tenant_memberships" ADD CONSTRAINT "tenant_memberships_revoked_by_user_id_user_profiles_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_assignments" ADD CONSTRAINT "role_assignments_granted_by_user_id_user_profiles_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_assignments" ADD CONSTRAINT "role_assignments_revoked_by_user_id_user_profiles_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_assignments" ADD CONSTRAINT "role_assignments_member_fk" FOREIGN KEY ("tenant_id","tenant_membership_id") REFERENCES "app"."tenant_memberships"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_assignments" ADD CONSTRAINT "role_assignments_role_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "app"."roles"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_assignments" ADD CONSTRAINT "role_assignments_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_assignments" ADD CONSTRAINT "role_assignments_department_fk" FOREIGN KEY ("tenant_id","company_id","department_id") REFERENCES "app"."departments"("tenant_id","company_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_permissions" ADD CONSTRAINT "role_permissions_permission_code_permissions_code_fk" FOREIGN KEY ("permission_code") REFERENCES "app"."permissions"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."role_permissions" ADD CONSTRAINT "role_permissions_role_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "app"."roles"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."roles" ADD CONSTRAINT "roles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_company_assignments" ADD CONSTRAINT "inv_company_assignments_invitation_fk" FOREIGN KEY ("tenant_id","invitation_id") REFERENCES "app"."invitations"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_company_assignments" ADD CONSTRAINT "inv_company_assignments_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_company_assignments" ADD CONSTRAINT "inv_company_assignments_department_fk" FOREIGN KEY ("tenant_id","company_id","department_id") REFERENCES "app"."departments"("tenant_id","company_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_role_assignments" ADD CONSTRAINT "inv_role_assignments_invitation_fk" FOREIGN KEY ("tenant_id","invitation_id") REFERENCES "app"."invitations"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_role_assignments" ADD CONSTRAINT "inv_role_assignments_role_fk" FOREIGN KEY ("tenant_id","role_id") REFERENCES "app"."roles"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_role_assignments" ADD CONSTRAINT "inv_role_assignments_company_fk" FOREIGN KEY ("tenant_id","company_id") REFERENCES "app"."companies"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation_role_assignments" ADD CONSTRAINT "inv_role_assignments_department_fk" FOREIGN KEY ("tenant_id","company_id","department_id") REFERENCES "app"."departments"("tenant_id","company_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_invited_by_user_id_user_profiles_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_accepted_by_user_id_user_profiles_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_revoked_by_user_id_user_profiles_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit"."events" ADD CONSTRAINT "events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "app"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit"."events" ADD CONSTRAINT "events_actor_user_id_user_profiles_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_settings_tenant_uq" ON "app"."tenant_settings" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_storage_usage_tenant_uq" ON "app"."tenant_storage_usage" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tenants_slug_uq" ON "app"."tenants" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "tenants_status_idx" ON "app"."tenants" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "branches_tenant_company_code_uq" ON "app"."branches" USING btree ("tenant_id","company_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "companies_tenant_code_uq" ON "app"."companies" USING btree ("tenant_id","company_code");--> statement-breakpoint
CREATE INDEX "companies_tenant_parent_idx" ON "app"."companies" USING btree ("tenant_id","parent_company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_settings_tenant_company_uq" ON "app"."company_settings" USING btree ("tenant_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "departments_tenant_company_code_uq" ON "app"."departments" USING btree ("tenant_id","company_id","code");--> statement-breakpoint
CREATE INDEX "departments_tenant_company_parent_idx" ON "app"."departments" USING btree ("tenant_id","company_id","parent_department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_admin_active_role_uq" ON "app"."platform_admin_assignments" USING btree ("user_profile_id","platform_role") WHERE "app"."platform_admin_assignments"."status" = 'active';--> statement-breakpoint
CREATE INDEX "platform_admin_user_idx" ON "app"."platform_admin_assignments" USING btree ("user_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_profiles_auth_user_uq" ON "app"."user_profiles" USING btree ("auth_user_id");--> statement-breakpoint
CREATE INDEX "user_profiles_status_idx" ON "app"."user_profiles" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "company_memberships_member_company_uq" ON "app"."company_memberships" USING btree ("tenant_id","tenant_membership_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "company_memberships_primary_active_uq" ON "app"."company_memberships" USING btree ("tenant_id","tenant_membership_id") WHERE "app"."company_memberships"."is_primary" = true AND "app"."company_memberships"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "department_memberships_member_dept_uq" ON "app"."department_memberships" USING btree ("tenant_id","company_id","company_membership_id","department_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_memberships_tenant_user_uq" ON "app"."tenant_memberships" USING btree ("tenant_id","user_profile_id");--> statement-breakpoint
CREATE INDEX "tenant_memberships_user_idx" ON "app"."tenant_memberships" USING btree ("user_profile_id");--> statement-breakpoint
CREATE INDEX "permissions_module_idx" ON "app"."permissions" USING btree ("module");--> statement-breakpoint
CREATE UNIQUE INDEX "role_assignments_active_scope_uq" ON "app"."role_assignments" USING btree ("tenant_id","tenant_membership_id","role_id","scope_type",COALESCE("company_id", '00000000-0000-0000-0000-000000000000'::uuid),COALESCE("department_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "app"."role_assignments"."status" = 'active';--> statement-breakpoint
CREATE INDEX "role_assignments_member_idx" ON "app"."role_assignments" USING btree ("tenant_id","tenant_membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roles_tenant_code_uq" ON "app"."roles" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "invitation_company_assignments_uq" ON "app"."invitation_company_assignments" USING btree ("tenant_id","invitation_id","company_id",COALESCE("department_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE UNIQUE INDEX "invitation_role_assignments_uq" ON "app"."invitation_role_assignments" USING btree ("tenant_id","invitation_id","role_id","scope_type",COALESCE("company_id", '00000000-0000-0000-0000-000000000000'::uuid),COALESCE("department_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_hash_uq" ON "app"."invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "invitations_tenant_email_idx" ON "app"."invitations" USING btree ("tenant_id","email_normalized");--> statement-breakpoint
CREATE INDEX "audit_events_tenant_occurred_idx" ON "audit"."events" USING btree ("tenant_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_events_actor_occurred_idx" ON "audit"."events" USING btree ("actor_user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_events_target_idx" ON "audit"."events" USING btree ("target_entity_type","target_entity_id");