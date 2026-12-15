import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type { Invitation, InvitationCreatePayload, Page } from "@/types/api";

export interface InvitationListParams {
  page?: number;
  page_size?: number;
}

export const invitationsApi = {
  list: (params: InvitationListParams = {}) =>
    apiRequest<Page<Invitation>>(`/invitations${buildQuery(params)}`),
  create: (payload: InvitationCreatePayload) =>
    apiRequest<Invitation>("/invitations", { method: "POST", json: payload }),
  revoke: (invitationId: string) =>
    apiRequest<void>(`/invitations/${invitationId}`, { method: "DELETE" }),
};
