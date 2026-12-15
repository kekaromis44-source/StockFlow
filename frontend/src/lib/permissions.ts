import type { Role } from "@/types/api";

export function canManage(role: Role | undefined): boolean {
  return role === "admin" || role === "manager";
}

export function isAdmin(role: Role | undefined): boolean {
  return role === "admin";
}
