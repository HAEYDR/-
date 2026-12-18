export type ClassCategoryKey =
  | 'bodybuilding'
  | 'fitness'
  | 'cardio'
  | 'martial_arts'
  | 'crossfit'
  | 'yoga_mobility'
  | 'swimming'
  | 'weight_loss'
  | 'pilates_core';

export interface ClassCategoryMetaItem {
  key: ClassCategoryKey;
  labelAr: string;
  labelEn: string;
  defaultImageDescAr: string;
  defaultImageDescEn: string;
  defaultImagePath: string | null;
  gradientClass: string;
}

export const CLASS_CATEGORY_META: Record<ClassCategoryKey, ClassCategoryMetaItem> = {
  bodybuilding: {
    key: 'bodybuilding',
    labelAr: 'كمال الأجسام والقوة',
    labelEn: 'Bodybuilding & Strength',
    defaultImageDescAr: 'تدريب الأوزان الحرة والأجهزة لبناء الكتلة العضلية والقوة البدنية',
    defaultImageDescEn: 'Free weights and strength racks focused on hypertrophy and power',
    defaultImagePath: '/src/assets/images/class_bodybuilding_1797388933789.jpg',
    gradientClass: 'from-slate-900 via-zinc-800 to-amber-950',
  },
  fitness: {
    key: 'fitness',
    labelAr: 'اللياقة الوظيفية',
    labelEn: 'Functional Fitness',
    defaultImageDescAr: 'تمارين اللياقة الشاملة باستخدام الكيتل بيل والحبال والحركة الوظيفية',
    defaultImageDescEn: 'Full-body functional training with kettlebells, ropes, and turf drills',
    defaultImagePath: '/src/assets/images/class_fitness_1797388932984.jpg',
    gradientClass: 'from-emerald-950 via-slate-900 to-slate-950',
  },
  cardio: {
    key: 'cardio',
    labelAr: 'الكارديو والتحمل',
    labelEn: 'Cardio & Endurance',
    defaultImageDescAr: 'جلسات جري ودراجات وتجديف عالية الكثافة لرفع كفاءة القلب والتحمل',
    defaultImageDescEn: 'High-output running, cycling, and rowing intervals for cardiovascular endurance',
    defaultImagePath: '/src/assets/images/class_cardio_1797388932492.jpg',
    gradientClass: 'from-sky-950 via-slate-900 to-indigo-950',
  },
  martial_arts: {
    key: 'martial_arts',
    labelAr: 'الملاكمة والفنون القتالية',
    labelEn: 'Boxing & Martial Arts',
    defaultImageDescAr: 'تدريبات الملاكمة والكيك بوكسنغ والقتال التكتيكي مع أكياس اللكم',
    defaultImageDescEn: 'Heavy bag striking, footwork, and tactical conditioning sessions',
    defaultImagePath: '/src/assets/images/class_martial_arts_1797388932966.jpg',
    gradientClass: 'from-rose-950 via-slate-900 to-zinc-950',
  },
  crossfit: {
    key: 'crossfit',
    labelAr: 'كروس فت ورفع الأولمبي',
    labelEn: 'CrossFit & Olympic Lifting',
    defaultImageDescAr: 'تمارين رفع الأثقال الأولمبية والجمباز والتحمل العالي',
    defaultImageDescEn: 'Barbell Olympic lifts, rig gymnastics, and metabolic conditioning',
    defaultImagePath: '/src/assets/images/class_crossfit_1797388934596.jpg',
    gradientClass: 'from-amber-950 via-stone-900 to-slate-950',
  },
  yoga_mobility: {
    key: 'yoga_mobility',
    labelAr: 'اليوغا والمرونة',
    labelEn: 'Yoga & Mobility',
    defaultImageDescAr: 'جلسات الإطالة العميقة والتنفس وتحسين مرونة المفاصل والتعافي العضلي',
    defaultImageDescEn: 'Guided mobility flow, deep stretching, breathwork, and muscular recovery',
    defaultImagePath: null,
    gradientClass: 'from-teal-900 via-emerald-950 to-slate-950',
  },
  swimming: {
    key: 'swimming',
    labelAr: 'السباحة واللياقة المائية',
    labelEn: 'Swimming & Aquatics',
    defaultImageDescAr: 'تمارين السباحة واللياقة المائية لتقوية الجسم بدون إجهاد المفاصل',
    defaultImageDescEn: 'Lap swimming and low-impact aquatic conditioning for full-body stamina',
    defaultImagePath: null,
    gradientClass: 'from-cyan-900 via-sky-950 to-slate-950',
  },
  weight_loss: {
    key: 'weight_loss',
    labelAr: 'حرق الدهون والتنحيف',
    labelEn: 'Fat Burn & Conditioning',
    defaultImageDescAr: 'برامج تدريبية متدرجة لحرق السعرات وتحسين التمثيل الغذائي',
    defaultImageDescEn: 'Structured metabolic circuits tailored for steady fat loss and stamina',
    defaultImagePath: null,
    gradientClass: 'from-orange-950 via-slate-900 to-zinc-950',
  },
  pilates_core: {
    key: 'pilates_core',
    labelAr: 'بيلاتس وتقوية الجذع',
    labelEn: 'Pilates & Core',
    defaultImageDescAr: 'تمارين الثبات وتقوية عضلات الجذع والعمود الفقري والتوازن',
    defaultImageDescEn: 'Controlled core stability, spinal alignment, and posture control',
    defaultImagePath: null,
    gradientClass: 'from-indigo-950 via-slate-900 to-slate-950',
  },
};

export const CLASS_CATEGORIES = Object.values(CLASS_CATEGORY_META);

export function normalizeClassCategory(category?: string | null): ClassCategoryKey {
  if (category && category in CLASS_CATEGORY_META) {
    return category as ClassCategoryKey;
  }
  return 'fitness';
}

export function resolveClassImageDescription(
  category: string | null | undefined,
  customDescription: string | null | undefined,
  lang: 'ar' | 'en',
): string {
  if (customDescription && customDescription.trim().length > 0) {
    return customDescription.trim();
  }
  const meta = CLASS_CATEGORY_META[normalizeClassCategory(category)];
  return lang === 'ar' ? meta.defaultImageDescAr : meta.defaultImageDescEn;
}
