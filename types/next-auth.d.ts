import type { DefaultSession } from "next-auth";
import type { UserRole } from "./model";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      locale?: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    role?: UserRole;
    locale?: string | null;
  }
}

declare module "next-auth/adapters" {
  interface AdapterUser {
    role: UserRole;
    locale?: string | null;
  }
}
