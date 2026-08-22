export const ACCOUNT_DELETION_GATEWAY = Symbol("ACCOUNT_DELETION_GATEWAY");

export interface AccountDeletionGateway {
  hardDeleteAuthUser(userId: string): Promise<void>;
}
