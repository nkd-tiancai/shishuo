import { redirect } from "next/navigation";
import { ForbiddenError, requireAdmin, requireUser, UnauthorizedError } from "./require-user";

export async function requirePageUser(admin = false) {
  try {
    return await (admin ? requireAdmin() : requireUser());
  } catch (error) {
    if (error instanceof UnauthorizedError) redirect("/login");
    if (error instanceof ForbiddenError) redirect("/");
    throw error;
  }
}
