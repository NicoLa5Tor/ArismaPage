import type { Profile, CheckoutRules, Conversations, CredentialsChange, Environment, GatewayCode, Mail, MailView, Outbox, Payments, Shipping, StoreSettings } from "../domain/settings"
import type { BackupPolicy, BackupStatus, HistoricalStatus, MirrorInput, StorageInput, StorageStatus } from "../domain/storage"

export interface SettingsPort {
  load(): Promise<StoreSettings>
  saveStore(value: Profile, csrf: string): Promise<Profile>
  saveConversations(value: Conversations, csrf: string): Promise<Conversations>
  saveShipping(value: Shipping, csrf: string): Promise<Shipping>
  saveCheckout(value: CheckoutRules, csrf: string): Promise<CheckoutRules>
  /** Store-wide choice per section of the product page: "show" or "hide". */
  saveProductPage(value: Record<string, string>, csrf: string): Promise<Record<string, string>>
  /** The one method shoppers pay with ("" for none) and whether it charges for real. */
  choosePayments(active: GatewayCode | "", mode: Environment, csrf: string): Promise<Payments>
  /** A secret left blank keeps the stored one. */
  saveCredentials(code: GatewayCode, environment: Environment, change: CredentialsChange, csrf: string): Promise<Payments>
  loadMail(): Promise<MailView>
  /** A blank password keeps the stored one. */
  saveMail(value: Mail, password: string, csrf: string): Promise<MailView>
  sendTestMail(to: string, csrf: string): Promise<string>
  outbox(limit: number, offset: number): Promise<Outbox>
  storage(): Promise<StorageStatus>
  /** Saved only when the storage accepted a test file with these details. A blank secret keeps the stored one. */
  saveStorage(value: StorageInput, csrf: string): Promise<StorageStatus>
  /** Copies every file to the cloud storage in the background; the store switches when all are there. */
  copyToCloud(csrf: string): Promise<StorageStatus>
  backups(): Promise<BackupStatus>
  saveBackups(policy: BackupPolicy, csrf: string): Promise<BackupStatus>
  backupNow(csrf: string): Promise<BackupStatus>
  /** Where the browser downloads the encrypted copy. */
  backupFileUrl(id: string): string
  historicalImages(): Promise<HistoricalStatus>
  /** Brings the photos still on the previous site into the store's storage, in the background. */
  bringHistoricalImages(csrf: string): Promise<HistoricalStatus>
  /** Saved only when the other storage accepted a test file; a blank secret keeps the stored one. */
  saveMirror(value: MirrorInput, csrf: string): Promise<BackupStatus>
  mirrorNow(csrf: string): Promise<BackupStatus>
}
