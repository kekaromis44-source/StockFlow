import { apiRequest } from "@/lib/api-client";
import type { Organization, OrganizationUpdatePayload } from "@/types/api";

export const organizationApi = {
  get: () => apiRequest<Organization>("/organization"),
  update: (payload: OrganizationUpdatePayload) =>
    apiRequest<Organization>("/organization", { method: "PATCH", json: payload }),
};
