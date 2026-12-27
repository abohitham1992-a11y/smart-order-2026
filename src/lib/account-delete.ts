import { z } from "zod";

/** Destructive requests must explicitly acknowledge the administrator's confirmation. */
export const accountDeletionInput = z.object({
  id: z.string().uuid(),
  confirmed: z.literal(true),
});