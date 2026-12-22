begin;
-- MANAGER: management-level onboarding role. The server gives managers the
-- company-wide prospect scope (view, add, sync, invite). Managers are not
-- admins: nc_private.is_admin() is unchanged, so RLS still denies them member
-- records, audit history, templates, matching rules and role assignment.
-- Granted or revoked only by SUPER_ADMIN (nc_assign_role).
alter table public.nc_roles
 drop constraint nc_roles_role_check,
 add constraint nc_roles_role_check check(role in ('MEMBER','RECRUITER','SELLER','AGENT','PARTNER_COMPANY','ORGANIZER','SALES','MANAGER','ADMIN','SUPER_ADMIN'));
commit;
