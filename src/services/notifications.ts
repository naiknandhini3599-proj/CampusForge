import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { notifications, profiles, userSettings } from '../db/schema.ts';
import { sendTransactionalEmail } from './email.ts';

export async function createNotification(
  userId: number,
  type: string,
  title: string,
  message: string,
  link = '/dashboard',
  options: { sendEmail?: boolean } = {},
) {
  let emailDispatched = false;

  if (options.sendEmail) {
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
      emailDispatched = result.sent;
    }
  }

  const [created] = await db
    .insert(notifications)
    .values({
      userId,
      type,
      title,
      message,
      link,
      isRead: false,
      emailDispatched,
    })
    .returning();

  return created;
}
