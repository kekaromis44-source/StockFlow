import { z } from "zod";

const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use at most 128 characters")
  .regex(/[A-Za-z]/, "Add at least one letter")
  .regex(/\d/, "Add at least one digit");

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});
export type LoginValues = z.infer<typeof loginSchema>;

export const setupSchema = z
  .object({
    organization_name: z
      .string()
      .trim()
      .min(1, "Organization name is required")
      .max(120, "Use at most 120 characters"),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/, "Use a 3-letter currency code, for example USD"),
    timezone: z.string().trim().min(1, "Timezone is required").max(64),
    full_name: z.string().trim().min(1, "Your name is required").max(120),
    email: z.string().trim().min(1, "Email is required").email("Enter a valid email"),
    password: passwordSchema,
    confirm_password: z.string().min(1, "Confirm your password"),
  })
  .refine((values) => values.password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match",
  });
export type SetupValues = z.infer<typeof setupSchema>;

export const inviteSchema = z
  .object({
    full_name: z.string().trim().min(1, "Your name is required").max(120),
    password: passwordSchema,
    confirm_password: z.string().min(1, "Confirm your password"),
  })
  .refine((values) => values.password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match",
  });
export type InviteValues = z.infer<typeof inviteSchema>;

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, "Current password is required"),
    new_password: passwordSchema,
    confirm_password: z.string().min(1, "Confirm your new password"),
  })
  .refine((values) => values.new_password === values.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match",
  });
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
