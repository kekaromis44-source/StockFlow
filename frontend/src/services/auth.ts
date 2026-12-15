import { apiRequest } from "@/lib/api-client";
import type {
  AcceptInvitationPayload,
  ChangePasswordPayload,
  CurrentUser,
  LoginPayload,
  SetupPayload,
  SetupStatus,
  TokenResponse,
} from "@/types/api";

export const authApi = {
  setupStatus: () => apiRequest<SetupStatus>("/auth/setup-status"),
  login: (payload: LoginPayload) =>
    apiRequest<TokenResponse>("/auth/login", {
      method: "POST",
      json: payload,
      skipAuthRefresh: true,
    }),
  setup: (payload: SetupPayload) =>
    apiRequest<TokenResponse>("/auth/setup", {
      method: "POST",
      json: payload,
      skipAuthRefresh: true,
    }),
  logout: () =>
    apiRequest<void>("/auth/logout", { method: "POST", skipAuthRefresh: true }),
  me: () => apiRequest<CurrentUser>("/auth/me"),
  changePassword: (payload: ChangePasswordPayload) =>
    apiRequest<void>("/auth/change-password", { method: "POST", json: payload }),
  acceptInvitation: (payload: AcceptInvitationPayload) =>
    apiRequest<TokenResponse>("/auth/accept-invitation", {
      method: "POST",
      json: payload,
      skipAuthRefresh: true,
    }),
  refresh: () =>
    apiRequest<TokenResponse>("/auth/refresh", {
      method: "POST",
      skipAuthRefresh: true,
    }),
};
