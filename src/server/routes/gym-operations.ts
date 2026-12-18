import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  attendance,
  classBookings,
  classImages,
  classes,
  gymMemberSubscriptions,
  gymMembers,
  gymMembershipPlans,
  memberProfiles,
  notifications,
  passwordResetTokens,
  trainers,
  users,
} from '../../db/schema.ts';
import { normalizeClassCategory } from '../../lib/class-categories.ts';
import {
  extractRequestIp,
  hashPassword,
  hashToken,
  parseAndValidateUploadedImageDataUrl,
  parsePositiveInt,
} from '../../lib/security.ts';
import {
  requireAuth,
  requireGymScope,
  requirePermission,
  requireRole,
  type AuthRequest,
} from '../../middleware/auth.ts';

const router = Router();

// Protected class image route (supports all authenticated users of the same gym or super_admin)
router.get('/classes/:classId/image', requireAuth, async (req: AuthRequest, res) => {
  try {
    const classId = parsePositiveInt(req.params['classId']);
    if (!classId) {
      res.status(400).json({ error: 'Invalid class ID.' });
      return;
    }

    const [img] = await db
      .select()
      .from(classImages)
      .where(eq(classImages.classId, classId))
      .limit(1);

    if (!img) {
      res.status(404).json({ error: 'Class image not found.' });
      return;
    }

    const viewer = req.authUser!;
    if (viewer.roleKey !== 'super_admin' && viewer.gymId !== img.gymId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const buf = Buffer.from(img.dataBase64, 'base64');
    res.setHeader('Content-Type', img.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buf);
  } catch (error) {
    console.error('Serve class image error:', error);
    res.status(500).json({ error: 'Failed to load class image.' });
  }
});

// Trainer workspace overview
router.get('/trainer/overview', requireAuth, requireGymScope, requireRole('trainer', 'gym_owner', 'gym_staff', 'super_admin'), async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const gymId = user.gymId!;

    const trainerList = await db
      .select()
      .from(trainers)
      .where(eq(trainers.gymId, gymId));

    const myTrainer =
      trainerList.find((t) => t.userId === user.id) ||
      (user.roleKey === 'trainer' ? trainerList[0] : undefined);

    const gymClasses = await db
      .select({
        cls: classes,
        trainerName: trainers.fullName,
        hasUploadedImage: sql<boolean>`(${classImages.id} IS NOT NULL)`,
      })
      .from(classes)
      .innerJoin(trainers, eq(classes.trainerId, trainers.id))
      .leftJoin(classImages, eq(classImages.classId, classes.id))
      .where(
        myTrainer
          ? and(eq(classes.gymId, gymId), eq(classes.trainerId, myTrainer.id))
          : eq(classes.gymId, gymId),
      )
      .orderBy(classes.startTime);

    const bookings = await db
      .select({
        booking: classBookings,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        memberPhone: gymMembers.phone,
        classTitle: classes.title,
      })
      .from(classBookings)
      .innerJoin(gymMembers, eq(classBookings.gymMemberId, gymMembers.id))
      .innerJoin(classes, eq(classBookings.classId, classes.id))
      .where(
        myTrainer
          ? and(eq(classBookings.gymId, gymId), eq(classes.trainerId, myTrainer.id))
          : eq(classBookings.gymId, gymId),
      )
      .orderBy(desc(classBookings.bookingDate), desc(classBookings.createdAt))
      .limit(50);

    const recentAttendance = await db
      .select({
        id: attendance.id,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        classTitle: classes.title,
        checkInAt: attendance.checkInAt,
        checkOutAt: attendance.checkOutAt,
      })
      .from(attendance)
      .innerJoin(gymMembers, eq(attendance.gymMemberId, gymMembers.id))
      .leftJoin(classes, eq(attendance.classId, classes.id))
      .where(eq(attendance.gymId, gymId))
      .orderBy(desc(attendance.checkInAt))
      .limit(20);

    res.json({
      trainer: myTrainer || null,
      classes: gymClasses.map((r) => ({
        ...r.cls,
        trainerName: r.trainerName,
        hasUploadedImage: Boolean(r.hasUploadedImage),
      })),
      bookings: bookings.map((b) => ({
        ...b.booking,
        memberName: b.memberName,
        memberCode: b.memberCode,
        memberPhone: b.memberPhone,
        classTitle: b.classTitle,
      })),
      attendance: recentAttendance,
    });
  } catch (error) {
    console.error('Trainer overview error:', error);
    res.status(500).json({ error: 'Failed to load trainer overview.' });
  }
});

// Gym Operations routes scoped to user's gymId
router.get('/gym/members', requireAuth, requireGymScope, requirePermission('members:read'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const membersRows = await db
      .select({
        member: gymMembers,
        profile: memberProfiles,
      })
      .from(gymMembers)
      .leftJoin(memberProfiles, eq(memberProfiles.gymMemberId, gymMembers.id))
      .where(eq(gymMembers.gymId, gymId))
      .orderBy(desc(gymMembers.createdAt));

    const subs = await db
      .select({
        sub: gymMemberSubscriptions,
        planNameAr: gymMembershipPlans.nameAr,
        planNameEn: gymMembershipPlans.nameEn,
      })
      .from(gymMemberSubscriptions)
      .innerJoin(gymMembershipPlans, eq(gymMemberSubscriptions.planId, gymMembershipPlans.id))
      .where(eq(gymMemberSubscriptions.gymId, gymId))
      .orderBy(desc(gymMemberSubscriptions.createdAt));

    const latestSubByMember = new Map<number, typeof subs[number]>();
    for (const s of subs) {
      if (!latestSubByMember.has(s.sub.gymMemberId)) {
        latestSubByMember.set(s.sub.gymMemberId, s);
      }
    }

    res.json({
      members: membersRows.map((row) => {
        const latest = latestSubByMember.get(row.member.id);
        return {
          ...row.member,
          profile: row.profile || null,
          latestSubscription: latest
            ? {
                ...latest.sub,
                planNameAr: latest.planNameAr,
                planNameEn: latest.planNameEn,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    console.error('List gym members error:', error);
    res.status(500).json({ error: 'تعذر تحميل قائمة الأعضاء.' });
  }
});

router.post('/gym/members', requireAuth, requireGymScope, requirePermission('members:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { fullName, phone, email, notes, createLoginAccount, password, fitnessGoal, gender } = req.body || {};
    if (!fullName || !phone) {
      res.status(400).json({ error: 'يرجى إدخال اسم العضو ورقم الهاتف.' });
      return;
    }

    const cleanPhone = String(phone).trim();
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    if (createLoginAccount && (!password || String(password).length < 6)) {
      res.status(400).json({ error: 'لإنشاء حساب دخول للعضو، يرجى إدخال كلمة مرور من 6 أحرف على الأقل.' });
      return;
    }

    if (createLoginAccount && cleanEmail) {
      const [dup] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(sql`LOWER(${users.email})`, cleanEmail))
        .limit(1);
      if (dup) {
        res.status(409).json({ error: 'البريد الإلكتروني مستخدم في حساب آخر.' });
        return;
      }
    }

    if (createLoginAccount) {
      const [dupPhone] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.phone, cleanPhone))
        .limit(1);
      if (dupPhone) {
        res.status(409).json({ error: 'رقم الهاتف مستخدم في حساب دخول آخر مسبقاً.' });
        return;
      }
    }

    const memberCode = `GM-${gymId}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const createdMember = await db.transaction(async (tx) => {
      let linkedUserId: number | null = null;
      if (createLoginAccount && password && String(password).length >= 6) {
        const [newUser] = await tx
          .insert(users)
          .values({
            roleId: 5, // Strictly member role
            gymId,
            fullName: String(fullName).trim(),
            email: cleanEmail,
            phone: cleanPhone,
            passwordHash: hashPassword(String(password)),
            isActive: true,
            isDemo: false,
          })
          .returning();
        linkedUserId = newUser.id;
      }

      const [memberRow] = await tx
        .insert(gymMembers)
        .values({
          gymId,
          userId: linkedUserId,
          memberCode,
          fullName: String(fullName).trim(),
          phone: cleanPhone,
          email: cleanEmail,
          notes: notes ? String(notes).trim() : null,
          status: 'inactive',
          isDemo: false,
        })
        .returning();

      if (fitnessGoal || gender) {
        await tx.insert(memberProfiles).values({
          gymId,
          gymMemberId: memberRow.id,
          fitnessGoal: fitnessGoal ? String(fitnessGoal).trim() : null,
          gender: gender ? String(gender).trim() : null,
        });
      }

      await tx.insert(notifications).values({
        gymId,
        recipientUserId: null,
        targetScope: 'gym_admins',
        title: `تسجيل عضو جديد: ${memberRow.fullName}`,
        message: `تمت إضافة العضو ${memberRow.fullName} (${memberRow.memberCode}) بواسطة الإدارة.`,
        type: 'info',
        isRead: false,
      });

      if (linkedUserId) {
        await tx.insert(notifications).values({
          gymId,
          recipientUserId: linkedUserId,
          targetScope: 'member',
          title: 'مرحباً بك في الصالة',
          message: `تم إنشاء حساب عضويتك (${memberRow.memberCode}). يمكنك الآن متابعة اشتراكاتك وحجز الحصص.`,
          type: 'success',
          isRead: false,
        });
      }

      return memberRow;
    });

    res.status(201).json({ member: createdMember });
  } catch (error) {
    console.error('Create member error:', error);
    res.status(500).json({ error: 'تعذر إضافة العضو.' });
  }
});

router.post('/gym/members/:id/issue-password-reset', requireAuth, requireGymScope, requirePermission('members:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const memberId = parsePositiveInt(req.params['id']);
    if (!memberId) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }

    const [member] = await db
      .select()
      .from(gymMembers)
      .where(and(eq(gymMembers.id, memberId), eq(gymMembers.gymId, gymId)))
      .limit(1);

    if (!member || !member.userId) {
      res.status(404).json({ error: 'لا يوجد حساب دخول مرتبط بهذا العضو في صالتك.' });
      return;
    }

    const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const tokenHash = hashToken(resetCode);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await db.insert(passwordResetTokens).values({
      userId: member.userId,
      tokenHash,
      expiresAt,
      ipAddress: extractRequestIp(req),
    });

    res.json({
      resetCode,
      expiresAt: expiresAt.toISOString(),
      memberName: member.fullName,
    });
  } catch (error) {
    console.error('Issue member password reset error:', error);
    res.status(500).json({ error: 'تعذر إنشاء رمز استعادة كلمة المرور.' });
  }
});

router.patch('/gym/members/:id', requireAuth, requireGymScope, requirePermission('members:write'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid member ID.' });
      return;
    }
    const { fullName, phone, email, status, notes } = req.body || {};

    const [updated] = await db
      .update(gymMembers)
      .set({
        ...(typeof fullName === 'string' && fullName.trim().length >= 2 ? { fullName: fullName.trim() } : {}),
        ...(typeof phone === 'string' && phone.trim().length >= 4 ? { phone: phone.trim() } : {}),
        ...(typeof email === 'string' ? { email: email.trim().toLowerCase() || null } : {}),
        ...(typeof status === 'string' && ['active', 'frozen', 'expired', 'inactive'].includes(status)
          ? { status }
          : {}),
        ...(typeof notes === 'string' ? { notes: notes.trim() || null } : {}),
      })
      .where(and(eq(gymMembers.id, id), eq(gymMembers.gymId, gymId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Member not found in your gym.' });
      return;
    }
    res.json({ member: updated });
  } catch (error) {
    console.error('Update member error:', error);
    res.status(500).json({ error: 'تعذر تعديل بيانات العضو.' });
  }
});

// Membership Plans
router.get('/gym/plans', requireAuth, requireGymScope, requireRole('gym_owner', 'gym_staff', 'trainer', 'super_admin'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const plans = await db
      .select()
      .from(gymMembershipPlans)
      .where(eq(gymMembershipPlans.gymId, gymId))
      .orderBy(gymMembershipPlans.durationDays);
    res.json({ plans });
  } catch (error) {
    console.error('List plans error:', error);
    res.status(500).json({ error: 'Failed to load plans.' });
  }
});

router.post('/gym/plans', requireAuth, requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { nameAr, nameEn, description, durationDays, priceIqd, discountIqd, isPromo } = req.body || {};
    if (!nameAr || !durationDays || !priceIqd) {
      res.status(400).json({ error: 'يرجى إدخال اسم الباقة والمدة والسعر.' });
      return;
    }

    const [created] = await db
      .insert(gymMembershipPlans)
      .values({
        gymId,
        nameAr: String(nameAr).trim(),
        nameEn: String(nameEn || nameAr).trim(),
        description: description ? String(description).trim() : null,
        durationDays: Math.max(1, Number(durationDays)),
        priceIqd: Math.max(0, Number(priceIqd)),
        discountIqd: Math.max(0, Number(discountIqd || 0)),
        isPromo: Boolean(isPromo),
        isActive: true,
      })
      .returning();

    res.status(201).json({ plan: created });
  } catch (error) {
    console.error('Create plan error:', error);
    res.status(500).json({ error: 'تعذر إضافة الباقة.' });
  }
});

router.patch('/gym/plans/:id', requireAuth, requireGymScope, requirePermission('subscriptions:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid plan ID.' });
      return;
    }
    const { nameAr, nameEn, durationDays, priceIqd, discountIqd, isActive, isPromo } = req.body || {};

    const [updated] = await db
      .update(gymMembershipPlans)
      .set({
        ...(typeof nameAr === 'string' && nameAr.trim() ? { nameAr: nameAr.trim() } : {}),
        ...(typeof nameEn === 'string' && nameEn.trim() ? { nameEn: nameEn.trim() } : {}),
        ...(Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
          ? { durationDays: Number(durationDays) }
          : {}),
        ...(Number.isFinite(Number(priceIqd)) && Number(priceIqd) >= 0
          ? { priceIqd: Number(priceIqd) }
          : {}),
        ...(Number.isFinite(Number(discountIqd)) && Number(discountIqd) >= 0
          ? { discountIqd: Number(discountIqd) }
          : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
        ...(typeof isPromo === 'boolean' ? { isPromo } : {}),
      })
      .where(and(eq(gymMembershipPlans.id, id), eq(gymMembershipPlans.gymId, gymId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    res.json({ plan: updated });
  } catch (error) {
    console.error('Update plan error:', error);
    res.status(500).json({ error: 'تعذر تعديل الباقة.' });
  }
});

// Trainers
router.get('/gym/trainers', requireAuth, requireGymScope, requireRole('gym_owner', 'gym_staff', 'trainer', 'super_admin'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const rows = await db
      .select()
      .from(trainers)
      .where(eq(trainers.gymId, gymId))
      .orderBy(desc(trainers.createdAt));
    res.json({ trainers: rows });
  } catch (error) {
    console.error('List trainers error:', error);
    res.status(500).json({ error: 'Failed to load trainers.' });
  }
});

router.post('/gym/trainers', requireAuth, requireGymScope, requirePermission('trainers:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { fullName, specialty, phone, workSchedule } = req.body || {};
    if (!fullName || !specialty || !phone) {
      res.status(400).json({ error: 'يرجى إدخال اسم المدرب والتخصص والهاتف.' });
      return;
    }
    const [created] = await db
      .insert(trainers)
      .values({
        gymId,
        fullName: String(fullName).trim(),
        specialty: String(specialty).trim(),
        phone: String(phone).trim(),
        workSchedule: workSchedule ? String(workSchedule).trim() : null,
        isActive: true,
      })
      .returning();
    res.status(201).json({ trainer: created });
  } catch (error) {
    console.error('Create trainer error:', error);
    res.status(500).json({ error: 'تعذر إضافة المدرب.' });
  }
});

router.patch('/gym/trainers/:id', requireAuth, requireGymScope, requirePermission('trainers:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid trainer ID.' });
      return;
    }
    const { fullName, specialty, phone, workSchedule, isActive } = req.body || {};

    const [updated] = await db
      .update(trainers)
      .set({
        ...(typeof fullName === 'string' && fullName.trim() ? { fullName: fullName.trim() } : {}),
        ...(typeof specialty === 'string' && specialty.trim() ? { specialty: specialty.trim() } : {}),
        ...(typeof phone === 'string' && phone.trim() ? { phone: phone.trim() } : {}),
        ...(typeof workSchedule === 'string' ? { workSchedule: workSchedule.trim() || null } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
      })
      .where(and(eq(trainers.id, id), eq(trainers.gymId, gymId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Trainer not found.' });
      return;
    }
    res.json({ trainer: updated });
  } catch (error) {
    console.error('Update trainer error:', error);
    res.status(500).json({ error: 'تعذر تعديل بيانات المدرب.' });
  }
});

// Classes
router.get('/gym/classes', requireAuth, requireGymScope, requirePermission('classes:read'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const rows = await db
      .select({
        cls: classes,
        trainerName: trainers.fullName,
        hasUploadedImage: sql<boolean>`(${classImages.id} IS NOT NULL)`,
      })
      .from(classes)
      .innerJoin(trainers, eq(classes.trainerId, trainers.id))
      .leftJoin(classImages, eq(classImages.classId, classes.id))
      .where(eq(classes.gymId, gymId))
      .orderBy(classes.startTime);

    const bookingCounts = await db
      .select({
        classId: classBookings.classId,
        bookedCount: sql<number>`COUNT(*)`,
      })
      .from(classBookings)
      .where(and(eq(classBookings.gymId, gymId), eq(classBookings.status, 'booked')))
      .groupBy(classBookings.classId);

    const countMap = new Map(bookingCounts.map((b) => [b.classId, Number(b.bookedCount)]));

    res.json({
      classes: rows.map((r) => ({
        ...r.cls,
        trainerName: r.trainerName,
        hasUploadedImage: Boolean(r.hasUploadedImage),
        imageUrl: r.hasUploadedImage ? `/api/classes/${r.cls.id}/image` : r.cls.imageUrl,
        bookedCount: countMap.get(r.cls.id) || 0,
      })),
    });
  } catch (error) {
    console.error('List classes error:', error);
    res.status(500).json({ error: 'تعذر تحميل الحصص.' });
  }
});

router.post('/gym/classes', requireAuth, requireGymScope, requirePermission('classes:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const {
      trainerId,
      title,
      description,
      daysOfWeek,
      startTime,
      endTime,
      capacity,
      category,
      imageDescription,
      bookingRules,
      imageDataUrl,
    } = req.body || {};

    if (!trainerId || !title || !daysOfWeek || !startTime || !endTime || !capacity) {
      res.status(400).json({ error: 'يرجى إكمال بيانات الحصة الأساسية.' });
      return;
    }

    const [trainerRow] = await db
      .select({ id: trainers.id })
      .from(trainers)
      .where(and(eq(trainers.id, Number(trainerId)), eq(trainers.gymId, gymId)))
      .limit(1);

    if (!trainerRow) {
      res.status(404).json({ error: 'المدرب غير موجود ضمن صالتك.' });
      return;
    }

    let parsedImage: ReturnType<typeof parseAndValidateUploadedImageDataUrl> | null = null;
    if (imageDataUrl) {
      parsedImage = parseAndValidateUploadedImageDataUrl(imageDataUrl, 2 * 1024 * 1024);
      if (!parsedImage.ok) {
        res.status(400).json({ error: parsedImage.error });
        return;
      }
    }

    const cleanCategory = normalizeClassCategory(category);
    const [created] = await db
      .insert(classes)
      .values({
        gymId,
        trainerId: trainerRow.id,
        title: String(title).trim(),
        description: description ? String(description).trim() : null,
        daysOfWeek: String(daysOfWeek).trim(),
        startTime: String(startTime).trim(),
        endTime: String(endTime).trim(),
        capacity: Math.max(1, Number(capacity)),
        category: cleanCategory,
        imageDescription: imageDescription ? String(imageDescription).trim() : null,
        bookingRules: bookingRules ? String(bookingRules).trim() : null,
        isActive: true,
      })
      .returning();

    if (parsedImage && parsedImage.ok) {
      await db.insert(classImages).values({
        classId: created.id,
        gymId,
        mimeType: parsedImage.mimeType,
        fileSizeBytes: parsedImage.sizeBytes,
        dataBase64: parsedImage.base64,
      });
      const imageUrl = `/api/classes/${created.id}/image?v=${Date.now()}`;
      await db.update(classes).set({ imageUrl }).where(eq(classes.id, created.id));
      created.imageUrl = imageUrl;
    }

    res.status(201).json({ cls: created });
  } catch (error) {
    console.error('Create class error:', error);
    res.status(500).json({ error: 'تعذر إنشاء الحصة.' });
  }
});

router.patch('/gym/classes/:id', requireAuth, requireGymScope, requirePermission('classes:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const classId = parsePositiveInt(req.params['id']);
    if (!classId) {
      res.status(400).json({ error: 'Invalid class ID.' });
      return;
    }
    const {
      trainerId,
      title,
      description,
      daysOfWeek,
      startTime,
      endTime,
      capacity,
      isActive,
      category,
      imageDescription,
      bookingRules,
      imageDataUrl,
    } = req.body || {};

    const [existing] = await db
      .select()
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.gymId, gymId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }

    let nextImageUrl = existing.imageUrl;
    if (imageDataUrl) {
      const parsedImage = parseAndValidateUploadedImageDataUrl(imageDataUrl, 2 * 1024 * 1024);
      if (!parsedImage.ok) {
        res.status(400).json({ error: parsedImage.error });
        return;
      }

      const [existingImg] = await db
        .select({ id: classImages.id })
        .from(classImages)
        .where(eq(classImages.classId, classId))
        .limit(1);

      if (existingImg) {
        await db
          .update(classImages)
          .set({
            mimeType: parsedImage.mimeType,
            fileSizeBytes: parsedImage.sizeBytes,
            dataBase64: parsedImage.base64,
            updatedAt: new Date(),
          })
          .where(eq(classImages.id, existingImg.id));
      } else {
        await db.insert(classImages).values({
          classId,
          gymId,
          mimeType: parsedImage.mimeType,
          fileSizeBytes: parsedImage.sizeBytes,
          dataBase64: parsedImage.base64,
        });
      }
      nextImageUrl = `/api/classes/${classId}/image?v=${Date.now()}`;
    }

    let validatedTrainerId: number | undefined;
    if (trainerId !== undefined) {
      const parsedTId = parsePositiveInt(trainerId);
      if (!parsedTId) {
        res.status(400).json({ error: 'معرف المدرب غير صالح.' });
        return;
      }
      const [trainerRow] = await db
        .select({ id: trainers.id })
        .from(trainers)
        .where(and(eq(trainers.id, parsedTId), eq(trainers.gymId, gymId)))
        .limit(1);
      if (!trainerRow) {
        res.status(404).json({ error: 'المدرب غير موجود ضمن صالتك.' });
        return;
      }
      validatedTrainerId = trainerRow.id;
    }

    const [updated] = await db
      .update(classes)
      .set({
        ...(validatedTrainerId ? { trainerId: validatedTrainerId } : {}),
        ...(typeof title === 'string' && title.trim() ? { title: title.trim() } : {}),
        ...(typeof description === 'string' ? { description: description.trim() || null } : {}),
        ...(typeof daysOfWeek === 'string' && daysOfWeek.trim() ? { daysOfWeek: daysOfWeek.trim() } : {}),
        ...(typeof startTime === 'string' && startTime.trim() ? { startTime: startTime.trim() } : {}),
        ...(typeof endTime === 'string' && endTime.trim() ? { endTime: endTime.trim() } : {}),
        ...(Number.isFinite(Number(capacity)) && Number(capacity) > 0 ? { capacity: Number(capacity) } : {}),
        ...(typeof isActive === 'boolean' ? { isActive } : {}),
        ...(category ? { category: normalizeClassCategory(category) } : {}),
        ...(typeof imageDescription === 'string' ? { imageDescription: imageDescription.trim() || null } : {}),
        ...(typeof bookingRules === 'string' ? { bookingRules: bookingRules.trim() || null } : {}),
        imageUrl: nextImageUrl,
      })
      .where(and(eq(classes.id, classId), eq(classes.gymId, gymId)))
      .returning();

    res.json({ cls: updated });
  } catch (error) {
    console.error('Update class error:', error);
    res.status(500).json({ error: 'تعذر تعديل الحصة.' });
  }
});

router.delete('/gym/classes/:classId/image', requireAuth, requireGymScope, requirePermission('classes:manage'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const classId = parsePositiveInt(req.params['classId']);
    if (!classId) {
      res.status(400).json({ error: 'Invalid class ID.' });
      return;
    }
    await db
      .delete(classImages)
      .where(and(eq(classImages.classId, classId), eq(classImages.gymId, gymId)));
    await db
      .update(classes)
      .set({ imageUrl: null })
      .where(and(eq(classes.id, classId), eq(classes.gymId, gymId)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete class image error:', error);
    res.status(500).json({ error: 'تعذر حذف صورة الحصة.' });
  }
});

// Attendance Check-In / Check-Out
router.get('/gym/attendance', requireAuth, requireGymScope, requirePermission('attendance:checkin'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const logs = await db
      .select({
        record: attendance,
        memberName: gymMembers.fullName,
        memberCode: gymMembers.memberCode,
        memberPhone: gymMembers.phone,
        classTitle: classes.title,
      })
      .from(attendance)
      .innerJoin(gymMembers, eq(attendance.gymMemberId, gymMembers.id))
      .leftJoin(classes, eq(attendance.classId, classes.id))
      .where(eq(attendance.gymId, gymId))
      .orderBy(desc(attendance.checkInAt))
      .limit(100);

    res.json({
      logs: logs.map((l) => ({
        ...l.record,
        memberName: l.memberName,
        memberCode: l.memberCode,
        memberPhone: l.memberPhone,
        classTitle: l.classTitle || null,
      })),
    });
  } catch (error) {
    console.error('List attendance error:', error);
    res.status(500).json({ error: 'تعذر تحميل سجل الحضور.' });
  }
});

router.post('/gym/attendance/checkin', requireAuth, requireGymScope, requirePermission('attendance:checkin'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const { gymMemberId, memberCode, classId, overrideExpired, notes } = req.body || {};

    let memberRow: typeof gymMembers.$inferSelect | undefined;
    if (gymMemberId) {
      const [found] = await db
        .select()
        .from(gymMembers)
        .where(and(eq(gymMembers.id, Number(gymMemberId)), eq(gymMembers.gymId, gymId)))
        .limit(1);
      memberRow = found;
    } else if (memberCode) {
      const [found] = await db
        .select()
        .from(gymMembers)
        .where(
          and(
            eq(sql`UPPER(${gymMembers.memberCode})`, String(memberCode).trim().toUpperCase()),
            eq(gymMembers.gymId, gymId),
          ),
        )
        .limit(1);
      memberRow = found;
    }

    if (!memberRow) {
      res.status(404).json({ error: 'العضو غير موجود في هذه الصالة.' });
      return;
    }

    const [activeSub] = await db
      .select()
      .from(gymMemberSubscriptions)
      .where(
        and(
          eq(gymMemberSubscriptions.gymId, gymId),
          eq(gymMemberSubscriptions.gymMemberId, memberRow.id),
          eq(gymMemberSubscriptions.status, 'active'),
        ),
      )
      .orderBy(desc(gymMemberSubscriptions.endDate))
      .limit(1);

    const hasValidSub = Boolean(activeSub && (!activeSub.endDate || activeSub.endDate > new Date()));
    if (!hasValidSub && !overrideExpired) {
      res.status(402).json({
        error: 'اشتراك العضو منتهي أو غير مفعّل. يمكنك استخدام خيار السماح الاستثنائي.',
        requiresOverride: true,
      });
      return;
    }

    // Check if member currently has an open check-in today
    const [openCheckin] = await db
      .select({ id: attendance.id })
      .from(attendance)
      .where(
        and(
          eq(attendance.gymId, gymId),
          eq(attendance.gymMemberId, memberRow.id),
          isNull(attendance.checkOutAt),
        ),
      )
      .limit(1);

    if (openCheckin) {
      res.status(409).json({ error: 'العضو مسجل دخول حالياً ولم يقم بتسجيل الخروج بعد.' });
      return;
    }

    let validatedClassId: number | null = null;
    if (classId) {
      const parsedClassId = parsePositiveInt(classId);
      if (!parsedClassId) {
        res.status(400).json({ error: 'معرف الحصة غير صالح.' });
        return;
      }
      const [clsRow] = await db
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.id, parsedClassId), eq(classes.gymId, gymId)))
        .limit(1);
      if (!clsRow) {
        res.status(404).json({ error: 'الحصة غير موجودة ضمن صالتك.' });
        return;
      }
      validatedClassId = clsRow.id;
    }

    const [created] = await db
      .insert(attendance)
      .values({
        gymId,
        gymMemberId: memberRow.id,
        classId: validatedClassId,
        recordedByUserId: req.authUser!.id,
        overrideExpired: !hasValidSub && Boolean(overrideExpired),
        notes: notes ? String(notes).trim() : null,
      })
      .returning();

    if (memberRow.userId) {
      await db.insert(notifications).values({
        gymId,
        recipientUserId: memberRow.userId,
        targetScope: 'member',
        title: 'تم تسجيل حضورك في الصالة',
        message: `أهلاً ${memberRow.fullName}، نتمنى لك تمريناً موفقاً اليوم!`,
        type: 'success',
        isRead: false,
      });
    }

    res.status(201).json({ record: created, memberName: memberRow.fullName });
  } catch (error) {
    console.error('Attendance check-in error:', error);
    res.status(500).json({ error: 'تعذر تسجيل الحضور.' });
  }
});

router.post('/gym/attendance/:id/checkout', requireAuth, requireGymScope, requirePermission('attendance:checkin'), async (req: AuthRequest, res) => {
  try {
    const gymId = req.authUser!.gymId!;
    const id = parsePositiveInt(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid attendance ID.' });
      return;
    }

    const [updated] = await db
      .update(attendance)
      .set({ checkOutAt: new Date() })
      .where(and(eq(attendance.id, id), eq(attendance.gymId, gymId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    res.json({ record: updated });
  } catch (error) {
    console.error('Attendance checkout error:', error);
    res.status(500).json({ error: 'تعذر تسجيل الخروج.' });
  }
});

export default router;
