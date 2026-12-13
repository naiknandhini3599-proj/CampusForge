import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications, profiles, userSettings } from '../db/schema.ts';
import { isEmailConfigured, sendTransactionalEmail } from './email.ts';

export async function createNotification(
  userId: number,
  type: string,
  title: string,
  message: string,
  link = '/dashboard',
  options: { sendEmail?: boolean } = {},
) {
  const [created] = await db
    .insert(notifications)
    .values({
      userId,
      type,
      title,
      message,
      link,
      isRead: false,
      emailDispatched: false,
    })
    .returning();

  // Optional transactional email dispatches asynchronously so email/SMTP outages never block API requests
  if (options.sendEmail && isEmailConfigured()) {
    void (async () => {
      try {
        const [profileRows, settingRows] = await Promise.all([
          db.select().from(profiles).where(eq(profiles.id, userId)).limit(1),
          db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1),
        ]);
        const user = profileRows[0];
        const settings = settingRows[0];
        if (user?.email && (!settings || settings.emailNotifications)) {
          const result = await sendTransactionalEmail({
            to: user.email,
            subject: `CampusForge: ${title}`,
            text: `${title}\n\n${message}\n\nOpen CampusForge to view details.`,
          });
          if (result.sent && created?.id) {
            await db
              .update(notifications)
              .set({ emailDispatched: true })
              .where(eq(notifications.id, created.id));
          }
        }
      } catch {
        // Non-blocking: in-app notification already persisted
      }
    })();
  }

  return created;
}
