import { describe, expect, it } from 'vitest';
import { canManageTargetRole, hasPermission } from '../shared/permissions';

describe('permissions RBAC matrix', () => {
  it('OWNER e ADMIN possuem permissões de gestão da empresa', () => {
    expect(hasPermission('OWNER', 'org:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'org:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'members:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'integrations:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'ai:provider_org_manage')).toBe(true);
  });

  it('ANALYST_N2 aprova RFO e edita mapa, mas não gerencia usuários nem integrações', () => {
    expect(hasPermission('ANALYST_N2', 'network:write')).toBe(true);
    expect(hasPermission('ANALYST_N2', 'rfo:approve_publish')).toBe(true);
    expect(hasPermission('ANALYST_N2', 'members:manage')).toBe(false);
    expect(hasPermission('ANALYST_N2', 'integrations:manage')).toBe(false);
    expect(hasPermission('ANALYST_N2', 'audit:read')).toBe(false);
  });

  it('OPERATOR_N1 cria rascunho de RFO e usa IA, mas não aprova RFO nem edita rede', () => {
    expect(hasPermission('OPERATOR_N1', 'rfo:write_draft')).toBe(true);
    expect(hasPermission('OPERATOR_N1', 'ai:use')).toBe(true);
    expect(hasPermission('OPERATOR_N1', 'diagnostics:run')).toBe(true);
    expect(hasPermission('OPERATOR_N1', 'rfo:approve_publish')).toBe(false);
    expect(hasPermission('OPERATOR_N1', 'network:write')).toBe(false);
  });

  it('VIEWER é estritamente somente leitura', () => {
    expect(hasPermission('VIEWER', 'network:read')).toBe(true);
    expect(hasPermission('VIEWER', 'rfo:read_published')).toBe(true);
    expect(hasPermission('VIEWER', 'rfo:read_drafts')).toBe(false);
    expect(hasPermission('VIEWER', 'ai:use')).toBe(false);
    expect(hasPermission('VIEWER', 'diagnostics:run')).toBe(false);
  });

  it('ADMIN não pode gerenciar papel OWNER', () => {
    expect(canManageTargetRole('OWNER', 'OWNER')).toBe(true);
    expect(canManageTargetRole('ADMIN', 'OWNER')).toBe(false);
    expect(canManageTargetRole('ADMIN', 'ANALYST_N2')).toBe(true);
    expect(canManageTargetRole('OPERATOR_N1', 'VIEWER')).toBe(false);
  });
});
