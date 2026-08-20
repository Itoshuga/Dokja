export type AuthenticatedUser = Readonly<{
  id: string;
  email: string | null;
}>;

export type RequestWithUser = Readonly<{
  headers: Readonly<{ authorization?: string }>;
}> & {
  user?: AuthenticatedUser;
};
