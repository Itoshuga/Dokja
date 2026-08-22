export type AuthenticatedUser = Readonly<{
  id: string;
  email: string | null;
  recentPasswordAuthenticationAt: Date | null;
}>;

export type RequestWithUser = Readonly<{
  headers: Readonly<{ authorization?: string }>;
}> & {
  user?: AuthenticatedUser;
};
