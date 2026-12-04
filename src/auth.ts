import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { isAllowedEmail, mayUseApp, openSignIn } from "@/lib/auth/allowlist";

/**
 * Google sign-in. Sessions are JWTs, so the proxy can check them without a
 * database call. Without OPEN_SIGN_IN only ALLOWED_EMAILS may sign in, checked
 * at sign-in and again on every request, so removing an email signs that
 * person out. With OPEN_SIGN_IN any verified Google account may, up to
 * MAX_USERS accounts (lib/auth/allowlist.ts).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt" },
  pages: { signIn: "/sign-in", error: "/sign-in" },
  trustHost: true,
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return false;
      if (profile?.email_verified !== true || !profile.email) return false;
      if (isAllowedEmail(profile.email)) return true;
      if (!openSignIn()) return false;
      const { accountState } = await import("@/lib/auth/users");
      const { signInDecision } = await import("@/lib/auth/allowlist");
      const decision = signInDecision(profile.email, await accountState(profile.email));
      return decision === "allow" ? true : "/sign-in?error=Full";
    },
    async jwt({ token, user }) {
      // Runs with `user` only at sign-in. Create or update the users row then.
      if (user?.email) {
        const { upsertUserOnSignIn } = await import("@/lib/auth/users");
        token.uid = await upsertUserOnSignIn({ email: user.email, name: user.name, image: user.image });
      }
      return token;
    },
    async session({ session, token }) {
      if (typeof token.uid === "string") session.user.id = token.uid;
      return session;
    },
    authorized({ auth }) {
      return mayUseApp(auth?.user?.email);
    },
  },
});
