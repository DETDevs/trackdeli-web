import type { PosStaffOption } from 'api-client';

export const ALLOWED_SELLER_ROLES = new Set([
  'VENDEDOR',
  'PREVENTISTA',
  'CAJERO',
  'ENCARGADO',
]);

export interface SellerSelectOption {
  id: string;
  name: string;
  role: string;
  roleLabel: string;
}

export function getSellerRoleLabel(role: string): string {
  switch (role) {
    case 'VENDEDOR':
      return 'Vendedor';
    case 'PREVENTISTA':
      return 'Preventista';
    case 'CAJERO':
      return 'Cajero';
    case 'ENCARGADO':
      return 'Encargado';
    case 'SUPERADMIN':
      return 'Administrador';
    default:
      return role;
  }
}

/**
 * Filtra usuarios activos del negocio en roles válidos para vendedor
 * (VENDEDOR, PREVENTISTA, CAJERO, ENCARGADO) y ordena los VENDEDOR primero.
 */
export function buildSortedSellerOptions(
  users: Array<{ id: string; name: string; role: string; isActive?: boolean }>,
): SellerSelectOption[] {
  return users
    .filter((u) => u && u.id && u.isActive !== false && ALLOWED_SELLER_ROLES.has(u.role))
    .map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      roleLabel: getSellerRoleLabel(u.role),
    }))
    .sort((a, b) => {
      const aIsVendedor = a.role === 'VENDEDOR' ? 0 : 1;
      const bIsVendedor = b.role === 'VENDEDOR' ? 0 : 1;
      if (aIsVendedor !== bIsVendedor) return aIsVendedor - bIsVendedor;
      return a.name.localeCompare(b.name, 'es');
    });
}

/**
 * Respaldo liviano desde /pos/users/staff-options (para cajeros que no tienen acceso a /pos/users).
 */
export function buildSortedSellerOptionsFromStaff(
  staff: PosStaffOption[],
): SellerSelectOption[] {
  return buildSortedSellerOptions(
    staff.map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      isActive: true,
    })),
  );
}
