import { z } from "zod";

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter your full name.").max(120, "Name must be 120 characters or fewer.")
    .transform((name) => name.replace(/\s+/g, " ")),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.")
    .refine((value) => /[a-z]/.test(value), "Password must contain a lowercase letter.")
    .refine((value) => /[A-Z]/.test(value), "Password must contain an uppercase letter.")
    .refine((value) => /\d/.test(value), "Password must contain a number.")
    .refine((value) => /[^\w\s]/.test(value), "Password must contain a special character."),
  role: z.enum(["buyer", "seller"], { message: "Please choose Shop or Sell." }),
  acceptTerms: z.boolean().refine((value) => value === true, "Accept the terms and conditions to continue."),
});

// Keep existing profile, greeting, and order code compatible with one name input.
export function splitSignupName(fullName: string) {
  const [firstName, ...remaining] = fullName.trim().split(/\s+/);
  return { firstName, lastName: remaining.join(" ") };
}
