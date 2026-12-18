import { Router } from 'express';
import { asc, count, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { gymLogos, gymMembers, gyms, platformPlans, platformSettings } from '../../db/schema.ts';
import { parsePositiveInt } from '../../lib/security.ts';

const router = Router();

router.get('/landing', async (_req, res) => {
  try {
    const [settings] = await db.select().from(platformSettings).limit(1);
    const activePlans = await db
      .select()
      .from(platformPlans)
      .where(eq(platformPlans.isActive, true))
      .orderBy(asc(platformPlans.sortOrder), asc(platformPlans.id));
    const [gymStats] = await db
      .select({ totalGyms: count() })
      .from(gyms)
      .where(eq(gyms.status, 'active'));
    const [memberStats] = await db.select({ totalMembers: count() }).from(gymMembers);

    const demoModeEnabled =
      process.env['ALLOW_DEMO_MODE'] === 'false'
        ? false
        : process.env['NODE_ENV'] === 'production'
          ? process.env['ALLOW_DEMO_MODE'] === 'true'
          : true;

    res.json({
      demoModeEnabled,
      platformName: settings?.platformName || 'Gym Manager Iraq',
      supportEmail: settings?.supportEmail || null,
      supportPhone: settings?.supportPhone || null,
      pricing: {
        monthlyPriceIqd: settings?.monthlyPriceIqd ?? 25000,
        annualPriceIqd: settings?.annualPriceIqd ?? 250000,
        merchantName: settings?.qiCardMerchantName ?? 'Gym Manager Iraq',
      },
      plans: activePlans,
      stats: {
        activeGyms: Number(gymStats?.totalGyms || 0),
        managedMembers: Number(memberStats?.totalMembers || 0),
      },
    });
  } catch (error) {
    console.error('Public landing error:', error);
    res.status(500).json({ error: 'Failed to load public landing data.' });
  }
});

router.get('/gyms/:gymId/logo', async (req, res) => {
  try {
    const gymId = parsePositiveInt(req.params['gymId']);
    if (!gymId) {
      res.status(400).json({ error: 'Invalid gym ID.' });
      return;
    }

    const [logo] = await db
      .select()
      .from(gymLogos)
      .where(eq(gymLogos.gymId, gymId))
      .limit(1);

    if (!logo) {
      res.status(404).json({ error: 'Gym logo not found.' });
      return;
    }

    const buf = Buffer.from(logo.dataBase64, 'base64');
    res.setHeader('Content-Type', logo.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buf);
  } catch (error) {
    console.error('Serve gym logo error:', error);
    res.status(500).json({ error: 'Failed to load gym logo.' });
  }
});

export default router;
