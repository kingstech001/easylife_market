type NameFields = { firstName?: unknown; lastName?: unknown; name?: unknown };

export function getUserName(user: NameFields | null | undefined, fallback = ""): string {
  const clean = (value: unknown) => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  return [clean(user?.firstName), clean(user?.lastName)].filter(Boolean).join(" ") || clean(user?.name) || fallback;
}
