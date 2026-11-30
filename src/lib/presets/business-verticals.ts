import type {
  BusinessVerticalId,
  CardGradientConfig,
  Merchant,
  RewardMilestone,
} from '@/types/domain';

export type { BusinessVerticalId };

export type StampIconId =
  | 'coffee'
  | 'scissors'
  | 'sparkles'
  | 'utensils'
  | 'dumbbell'
  | 'shopping-bag'
  | 'paw-print'
  | 'car'
  | 'star';

export interface VerticalPushTemplate {
  id: string;
  title: string;
  message: string;
}

export interface BusinessVerticalPreset {
  id: BusinessVerticalId;
  label: string;
  shortDesc: string;
  stampIcon: StampIconId;
  defaultBrandColor: string;
  defaultSecondaryColor: string;
  defaultGradient: CardGradientConfig;
  defaultReward: string;
  defaultMilestones: RewardMilestone[];
  defaultPromos: [string, string, string];
  pushTemplates: [
    VerticalPushTemplate,
    VerticalPushTemplate,
    VerticalPushTemplate,
    VerticalPushTemplate,
  ];
}

export const BUSINESS_VERTICALS: Record<BusinessVerticalId, BusinessVerticalPreset> = {
  cafe: {
    id: 'cafe',
    label: 'Cafetería & Tostaduría',
    shortDesc: 'Café de especialidad, panadería artesanal y bebidas de autor',
    stampIcon: 'coffee',
    defaultBrandColor: '#D49A45',
    defaultSecondaryColor: '#1E1108',
    defaultGradient: {
      preset: 'roasted_gold',
      from: '#241407',
      via: '#140b04',
      to: '#080402',
      angle: 165,
    },
    defaultReward: 'Bebida de especialidad gratis (cualquier tamaño)',
    defaultMilestones: [
      { id: 'cafe-m1', stamp_number: 3, reward: 'Shot extra de espresso o leche vegetal sin costo', icon: 'coffee' },
      { id: 'cafe-m2', stamp_number: 6, reward: 'Pieza de panadería artesanal de cortesía', icon: 'cookie' },
      { id: 'cafe-m3', stamp_number: 10, reward: 'Bebida de especialidad gratis a tu elección', icon: 'gift' },
    ],
    defaultPromos: [
      'Bebida de especialidad de cortesía',
      '2x1 en espresso y métodos filtrados',
      'Doble sello de fidelidad en tu próxima visita',
    ],
    pushTemplates: [
      {
        id: 'cafe-push-1',
        title: 'Mañana de Doble Sello',
        message: 'Hoy de 8:00 a 12:00 suma 2 sellos en cualquier bebida de barra. ¡Te esperamos!',
      },
      {
        id: 'cafe-push-2',
        title: 'Maridaje Dulce de Cortesía',
        message: 'En la compra de tu bebida favorita hoy llévate un acompañamiento artesanal con 50% OFF.',
      },
      {
        id: 'cafe-push-3',
        title: 'Tu Próximo Café Está Cerca',
        message: 'Presenta tu tarjeta digital hoy y recibe upgrade a tamaño grande sin costo adicional.',
      },
      {
        id: 'cafe-push-4',
        title: 'Nuevo Lote de Temporada',
        message: 'Estrenamos grano de origen único en barra. Ven a probarlo y suma sello extra hoy.',
      },
    ],
  },

  barbershop: {
    id: 'barbershop',
    label: 'Barbería & Grooming',
    shortDesc: 'Cortes de precisión, ritual de toalla caliente y cuidado de barba',
    stampIcon: 'scissors',
    defaultBrandColor: '#C9A461',
    defaultSecondaryColor: '#141619',
    defaultGradient: {
      preset: 'obsidian_brass',
      from: '#1D2026',
      via: '#111317',
      to: '#07080A',
      angle: 160,
    },
    defaultReward: 'Corte Clásico + Ritual de Barba sin costo',
    defaultMilestones: [
      { id: 'barber-m1', stamp_number: 3, reward: 'Perfilado de cejas o toalla caliente de cortesía', icon: 'sparkles' },
      { id: 'barber-m2', stamp_number: 6, reward: '50% de descuento en arreglo de barba', icon: 'percent' },
      { id: 'barber-m3', stamp_number: 10, reward: 'Servicio completo Corte + Barba gratis', icon: 'gift' },
    ],
    defaultPromos: [
      'Ritual de barba y toalla caliente gratis',
      '20% OFF en productos de styling y aceites',
      'Doble sello reservando entre semana',
    ],
    pushTemplates: [
      {
        id: 'barber-push-1',
        title: 'Martes de Grooming VIP',
        message: 'Reserva hoy y recibe perfilado de barba o mascarilla negra de cortesía con tu corte.',
      },
      {
        id: 'barber-push-2',
        title: 'Doble Sello Entre Semana',
        message: 'Visítanos de lunes a miércoles y acelera tu próximo servicio completo gratis.',
      },
      {
        id: 'barber-push-3',
        title: 'Línea de Cuidado con 20% OFF',
        message: 'Solo por 48 horas: 20% de descuento en ceras, bálsamos y aceites para barba.',
      },
      {
        id: 'barber-push-4',
        title: 'Tu Silla te Espera',
        message: '¿Listo para renovar tu look? Muestra tu pase digital y obtén prioridad en agenda hoy.',
      },
    ],
  },

  beauty_spa: {
    id: 'beauty_spa',
    label: 'Estética, Uñas & Spa',
    shortDesc: 'Cabinas faciales, manicura de autor, masajes y bienestar integral',
    stampIcon: 'sparkles',
    defaultBrandColor: '#E2A7B5',
    defaultSecondaryColor: '#23131A',
    defaultGradient: {
      preset: 'velvet_rose',
      from: '#2D1621',
      via: '#1B0D14',
      to: '#0E060A',
      angle: 160,
    },
    defaultReward: 'Sesión Spa / Tratamiento Facial de cortesía',
    defaultMilestones: [
      { id: 'spa-m1', stamp_number: 3, reward: 'Hidratación profunda de manos o aromaterapia', icon: 'sparkles' },
      { id: 'spa-m2', stamp_number: 6, reward: '30% OFF en tu siguiente servicio estético', icon: 'percent' },
      { id: 'spa-m3', stamp_number: 10, reward: 'Tratamiento signature completo de cortesía', icon: 'gift' },
    ],
    defaultPromos: [
      'Sesión facial hidratante de cortesía',
      'Upgrade a esmaltado o masaje premium',
      'Doble sello en tu cita de bienestar',
    ],
    pushTemplates: [
      {
        id: 'spa-push-1',
        title: 'Momento Glow para Ti',
        message: 'Agenda esta semana y recibe diagnóstico facial + ampolleta hidratante sin costo.',
      },
      {
        id: 'spa-push-2',
        title: 'Jueves de Doble Sello',
        message: 'Cualquier servicio de cabina o manicura suma 2 sellos en tu pase VIP hoy.',
      },
      {
        id: 'spa-push-3',
        title: 'Invita y Consiéntete',
        message: 'Ven acompañada hoy y ambas reciben 25% OFF en su segundo tratamiento.',
      },
      {
        id: 'spa-push-4',
        title: 'Beneficio Exclusivo de Miembro',
        message: 'Presenta tu tarjeta digital y disfruta té botánico + aromaterapia de bienvenida.',
      },
    ],
  },

  restaurant: {
    id: 'restaurant',
    label: 'Restaurante & Cocina',
    shortDesc: 'Gastronomía casual o de autor, bistró, grill y experiencias culinarias',
    stampIcon: 'utensils',
    defaultBrandColor: '#E07A47',
    defaultSecondaryColor: '#1E110C',
    defaultGradient: {
      preset: 'terracotta_ember',
      from: '#2A140D',
      via: '#190B07',
      to: '#0B0503',
      angle: 165,
    },
    defaultReward: 'Plato fuerte de cortesía o experiencia para compartir',
    defaultMilestones: [
      { id: 'rest-m1', stamp_number: 3, reward: 'Bebida de la casa o entrada chica gratis', icon: 'cup' },
      { id: 'rest-m2', stamp_number: 6, reward: 'Postre artesanal de cortesía en tu mesa', icon: 'sparkles' },
      { id: 'rest-m3', stamp_number: 10, reward: 'Plato fuerte de la carta sin costo', icon: 'gift' },
    ],
    defaultPromos: [
      'Entrada o postre del chef de cortesía',
      '2x1 en coctelería de autor seleccionada',
      'Doble sello en cenas de lunes a jueves',
    ],
    pushTemplates: [
      {
        id: 'rest-push-1',
        title: 'Postre de la Casa Hoy',
        message: 'Muestra tu tarjeta digital al ordenar tu plato fuerte y disfruta nuestro postre signature gratis.',
      },
      {
        id: 'rest-push-2',
        title: 'Noche de Doble Sello',
        message: 'Cena con nosotros hoy y acumula 2 sellos en tu cuenta por cada visita.',
      },
      {
        id: 'rest-push-3',
        title: 'Happy Hour para Miembros',
        message: '2x1 en bebidas seleccionadas presentando tu pase de fidelidad de 17:00 a 20:00.',
      },
      {
        id: 'rest-push-4',
        title: 'Sugerencia del Chef',
        message: 'Preparamos un especial fuera de carta por tiempo limitado. ¡Ven a probarlo hoy!',
      },
    ],
  },

  fitness: {
    id: 'fitness',
    label: 'Fitness, Studio & Wellness',
    shortDesc: 'Gimnasios boutique, pilates, box, yoga y entrenamiento funcional',
    stampIcon: 'dumbbell',
    defaultBrandColor: '#34D399',
    defaultSecondaryColor: '#0A1914',
    defaultGradient: {
      preset: 'emerald_kinetic',
      from: '#0E2920',
      via: '#081913',
      to: '#040C09',
      angle: 155,
    },
    defaultReward: 'Clase grupal o sesión personalizada gratis',
    defaultMilestones: [
      { id: 'fit-m1', stamp_number: 3, reward: 'Bebida isotónica o shake proteico de cortesía', icon: 'cup' },
      { id: 'fit-m2', stamp_number: 6, reward: 'Pase de invitado gratis para entrenar con un amigo', icon: 'star' },
      { id: 'fit-m3', stamp_number: 10, reward: 'Sesión 1-a-1 o clase premium gratis', icon: 'gift' },
    ],
    defaultPromos: [
      'Pase de invitado gratis para tu próxima sesión',
      'Shake post-entreno de cortesía',
      'Doble sello en clases matutinas',
    ],
    pushTemplates: [
      {
        id: 'fit-push-1',
        title: 'Reto de Constancia: Doble Sello',
        message: 'Completa tu entrenamiento hoy y suma 2 sellos hacia tu recompensa VIP.',
      },
      {
        id: 'fit-push-2',
        title: 'Trae a tu Partner Gratis',
        message: 'Esta semana tu pase digital incluye 1 acceso de invitado sin costo para tu clase.',
      },
      {
        id: 'fit-push-3',
        title: 'Boost de Recuperación',
        message: 'Al terminar tu sesión de hoy reclama 30% OFF en barra de proteína y electrolitos.',
      },
      {
        id: 'fit-push-4',
        title: 'Cupos Abiertos de la Semana',
        message: 'Reserva tu lugar en las clases de esta semana antes de que se agoten.',
      },
    ],
  },

  retail: {
    id: 'retail',
    label: 'Boutique & Retail',
    shortDesc: 'Tiendas de moda, accesorios, diseño, concept stores y comercio local',
    stampIcon: 'shopping-bag',
    defaultBrandColor: '#A78BFA',
    defaultSecondaryColor: '#151126',
    defaultGradient: {
      preset: 'amethyst_atelier',
      from: '#20183B',
      via: '#130E24',
      to: '#080610',
      angle: 160,
    },
    defaultReward: 'Bono de compra o artículo seleccionado de cortesía',
    defaultMilestones: [
      { id: 'ret-m1', stamp_number: 3, reward: '10% OFF acumulable en tu próxima compra', icon: 'percent' },
      { id: 'ret-m2', stamp_number: 6, reward: 'Empaque premium o accesorio sorpresa de regalo', icon: 'sparkles' },
      { id: 'ret-m3', stamp_number: 10, reward: '25% OFF total o producto seleccionado gratis', icon: 'gift' },
    ],
    defaultPromos: [
      '20% OFF exclusivo para miembros VIP',
      'Acceso anticipado a nueva colección',
      'Doble sello en compras superiores al ticket medio',
    ],
    pushTemplates: [
      {
        id: 'ret-push-1',
        title: 'Preventa Privada VIP',
        message: 'Accede antes que nadie a los nuevos lanzamientos de temporada con 15% OFF hoy.',
      },
      {
        id: 'ret-push-2',
        title: 'Fin de Semana de Doble Sello',
        message: 'Cada compra realizada hoy suma doble sello en tu tarjeta de miembro.',
      },
      {
        id: 'ret-push-3',
        title: 'Regalo Sorpresa en Tienda',
        message: 'Presenta tu pase digital en caja y recibe un detalle exclusivo en tu compra de hoy.',
      },
      {
        id: 'ret-push-4',
        title: 'Últimas Piezas con Beneficio',
        message: 'Solo 48h: descuentos especiales en cápsula seleccionada para clientes frecuentes.',
      },
    ],
  },

  pets: {
    id: 'pets',
    label: 'Mascotas & Pet Care',
    shortDesc: 'Veterinarias, estética canina, pet shops y guarderías de mascotas',
    stampIcon: 'paw-print',
    defaultBrandColor: '#F59E0B',
    defaultSecondaryColor: '#1E1608',
    defaultGradient: {
      preset: 'amber_paws',
      from: '#2B1F09',
      via: '#191205',
      to: '#0B0802',
      angle: 165,
    },
    defaultReward: 'Baño & Spa completo o bolsa de snacks premium gratis',
    defaultMilestones: [
      { id: 'pet-m1', stamp_number: 3, reward: 'Snack natural o juguete sorpresa para tu mascota', icon: 'star' },
      { id: 'pet-m2', stamp_number: 6, reward: 'Corte de uñas y limpieza de oídos sin costo', icon: 'sparkles' },
      { id: 'pet-m3', stamp_number: 10, reward: 'Sesión completa de baño y estética gratis', icon: 'gift' },
    ],
    defaultPromos: [
      'Baño hidratante o grooming de cortesía',
      '15% OFF en alimento y premios naturales',
      'Doble sello en tu próxima visita con tu mascota',
    ],
    pushTemplates: [
      {
        id: 'pet-push-1',
        title: 'Día de Consentir a tu Mejor Amigo',
        message: 'Agenda baño o estética hoy y llévate una bolsa de premios naturales gratis.',
      },
      {
        id: 'pet-push-2',
        title: 'Doble Sello Pet Lover',
        message: 'Todas tus visitas y compras de hoy suman 2 sellos en tu pase de fidelidad.',
      },
      {
        id: 'pet-push-3',
        title: 'Recordatorio de Bienestar',
        message: 'Mantén a tu mascota feliz: 20% OFF en chequeo preventivo y desparasitación esta semana.',
      },
      {
        id: 'pet-push-4',
        title: 'Nuevos Accesorios en Tienda',
        message: 'Llegaron nuevos juguetes y collares de temporada. Muestra tu pase y obtén 15% OFF.',
      },
    ],
  },

  automotive: {
    id: 'automotive',
    label: 'Automotriz & Detailing',
    shortDesc: 'Car wash premium, detailing cerámico, lubricentros y talleres de confianza',
    stampIcon: 'car',
    defaultBrandColor: '#38BDF8',
    defaultSecondaryColor: '#0A1622',
    defaultGradient: {
      preset: 'cobalt_steel',
      from: '#0F2236',
      via: '#091522',
      to: '#040A11',
      angle: 160,
    },
    defaultReward: 'Lavado Premium + Encerado Express sin costo',
    defaultMilestones: [
      { id: 'auto-m1', stamp_number: 3, reward: 'Aspirado profundo e hidratación de plásticos', icon: 'sparkles' },
      { id: 'auto-m2', stamp_number: 6, reward: '50% OFF en tratamiento de cera o descontaminado', icon: 'percent' },
      { id: 'auto-m3', stamp_number: 10, reward: 'Servicio de Lavado Full Detailing gratis', icon: 'gift' },
    ],
    defaultPromos: [
      'Lavado premium exterior e interior gratis',
      'Upgrade a protección cerámica express',
      'Doble sello de lunes a miércoles',
    ],
    pushTemplates: [
      {
        id: 'auto-push-1',
        title: 'Tu Auto Impecable Hoy',
        message: 'Ven hoy y recibe sellador hidrofóbico de parabrisas de cortesía con tu lavado.',
      },
      {
        id: 'auto-push-2',
        title: 'Martes de Doble Sello',
        message: 'Suma 2 sellos en cualquier servicio de lavado o detailing entre semana.',
      },
      {
        id: 'auto-push-3',
        title: 'Revisión Preventiva Gratis',
        message: 'Presenta tu pase digital y obtén chequeo de presión, fluidos y batería sin costo.',
      },
      {
        id: 'auto-push-4',
        title: '20% OFF en Detailing Interior',
        message: 'Renueva el interior de tu vehículo con sanitización e hidratación de piel esta semana.',
      },
    ],
  },

  custom: {
    id: 'custom',
    label: 'Negocio Personalizado',
    shortDesc: 'Programa de lealtad flexible adaptado a cualquier comercio o servicio',
    stampIcon: 'star',
    defaultBrandColor: '#D4AF37',
    defaultSecondaryColor: '#121216',
    defaultGradient: {
      preset: 'midnight_gold',
      from: '#1B1B22',
      via: '#101015',
      to: '#060609',
      angle: 160,
    },
    defaultReward: 'Recompensa exclusiva por tu lealtad',
    defaultMilestones: [
      { id: 'cust-m1', stamp_number: 3, reward: 'Beneficio sorpresa de bienvenida VIP', icon: 'star' },
      { id: 'cust-m2', stamp_number: 6, reward: '25% de descuento en tu consumo favorito', icon: 'percent' },
      { id: 'cust-m3', stamp_number: 10, reward: 'Recompensa principal de cortesía', icon: 'gift' },
    ],
    defaultPromos: [
      'Beneficio exclusivo para clientes frecuentes',
      '20% OFF en tu próxima visita',
      'Doble sello por tiempo limitado',
    ],
    pushTemplates: [
      {
        id: 'cust-push-1',
        title: 'Hoy Sumas Doble Sello',
        message: 'Visítanos hoy y obtén 2 sellos en tu tarjeta digital para desbloquear tu premio antes.',
      },
      {
        id: 'cust-push-2',
        title: 'Beneficio VIP de la Semana',
        message: 'Presenta tu pase en caja y recibe un 15% de descuento especial en tu compra.',
      },
      {
        id: 'cust-push-3',
        title: '¡Estás Muy Cerca de tu Premio!',
        message: 'Te faltan pocos sellos para canjear tu recompensa. ¡Te esperamos pronto!',
      },
      {
        id: 'cust-push-4',
        title: 'Sorpresa para Miembros Activos',
        message: 'Gracias por tu preferencia. Hoy tienes un detalle especial esperando por ti.',
      },
    ],
  },
};

export const BUSINESS_VERTICAL_LIST: BusinessVerticalPreset[] = Object.values(BUSINESS_VERTICALS);

const VALID_VERTICAL_IDS = new Set<string>(Object.keys(BUSINESS_VERTICALS));

export function isBusinessVerticalId(value: unknown): value is BusinessVerticalId {
  return typeof value === 'string' && VALID_VERTICAL_IDS.has(value);
}

export function getVerticalPreset(id?: string | null): BusinessVerticalPreset {
  if (isBusinessVerticalId(id)) {
    return BUSINESS_VERTICALS[id];
  }
  return BUSINESS_VERTICALS.custom;
}

export interface VerticalBookingCopy {
  headingPrefix: string;
  noun: string;
  countLabel: string;
  unitSingular: string;
  unitPlural: string;
  notesPlaceholder: string;
}

const VERTICAL_BOOKING_COPY: Record<BusinessVerticalId, VerticalBookingCopy> = {
  cafe: {
    headingPrefix: 'Agenda tu Mesa en',
    noun: 'tu mesa',
    countLabel: 'Número de Comensales *',
    unitSingular: 'persona',
    unitPlural: 'personas',
    notesPlaceholder: 'Mesa junto a la ventana, cata de café, reunión...',
  },
  barbershop: {
    headingPrefix: 'Agenda tu Cita en',
    noun: 'tu cita',
    countLabel: 'Número de Personas *',
    unitSingular: 'persona',
    unitPlural: 'personas',
    notesPlaceholder: 'Corte clásico, ritual de barba, barbero preferido...',
  },
  beauty_spa: {
    headingPrefix: 'Agenda tu Sesión en',
    noun: 'tu sesión',
    countLabel: 'Número de Personas *',
    unitSingular: 'persona',
    unitPlural: 'personas',
    notesPlaceholder: 'Manicura, facial hidratante, masaje relajante...',
  },
  restaurant: {
    headingPrefix: 'Agenda tu Mesa en',
    noun: 'tu mesa',
    countLabel: 'Número de Comensales *',
    unitSingular: 'persona',
    unitPlural: 'personas',
    notesPlaceholder: 'Mesa en terraza, aniversario, alergias alimentarias...',
  },
  fitness: {
    headingPrefix: 'Reserva tu Clase en',
    noun: 'tu clase',
    countLabel: 'Cupos a Reservar *',
    unitSingular: 'cupo',
    unitPlural: 'cupos',
    notesPlaceholder: 'Clase de pilates, entrenamiento funcional, primera vez...',
  },
  retail: {
    headingPrefix: 'Agenda tu Visita en',
    noun: 'tu visita',
    countLabel: 'Número de Asistentes *',
    unitSingular: 'persona',
    unitPlural: 'personas',
    notesPlaceholder: 'Asesoría de estilo, prueba de colección, regalo especial...',
  },
  pets: {
    headingPrefix: 'Agenda tu Cita en',
    noun: 'tu cita',
    countLabel: 'Número de Mascotas *',
    unitSingular: 'mascota',
    unitPlural: 'mascotas',
    notesPlaceholder: 'Baño y peluquería, raza/tamaño, cuidados especiales...',
  },
  automotive: {
    headingPrefix: 'Agenda tu Turno en',
    noun: 'tu turno',
    countLabel: 'Número de Vehículos *',
    unitSingular: 'vehículo',
    unitPlural: 'vehículos',
    notesPlaceholder: 'Lavado premium, detailing interior, modelo del vehículo...',
  },
  custom: {
    headingPrefix: 'Agenda tu Reserva en',
    noun: 'tu reserva',
    countLabel: 'Número de Personas *',
    unitSingular: 'persona',
    unitPlural: 'personas',
    notesPlaceholder: 'Detalles de tu visita, solicitud especial...',
  },
};

export function getVerticalBookingCopy(id?: string | null): VerticalBookingCopy {
  return VERTICAL_BOOKING_COPY[isBusinessVerticalId(id) ? id : 'custom'];
}

/**
 * Normaliza texto eliminando diacríticos (acentos/ñ) y separadores de slug
 * para que las expresiones regulares con `\b` coincidan de forma exacta
 * incluso con palabras acentuadas como "Café Canelo", "Barbería" o "Estética".
 */
function normalizeForKeywordMatching(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_./]+/g, ' ')
    .toLowerCase();
}

const VERTICAL_KEYWORDS: Array<{ id: BusinessVerticalId; patterns: RegExp }> = [
  {
    id: 'cafe',
    patterns:
      /\b(cafe|cafeteria|coffee|espresso|roast\w*|tostad\w*|latte|cappuccino|barista|panaderia|pasteleria|bakery|reposteria|matcha)\b/i,
  },
  {
    id: 'pets',
    patterns:
      /\b(pet\w*|mascota\w*|vet|veterinar\w*|perro\w*|gato\w*|canin\w*|felin\w*|huella\w*)\b/i,
  },
  {
    id: 'barbershop',
    patterns: /\b(barber\w*|peluqueria|shave|grooming|fade|navaja|barba)\b/i,
  },
  {
    id: 'beauty_spa',
    patterns:
      /\b(spa|estetica|belleza|beauty|salon|unas|nails|manicur\w*|pedicur\w*|facial\w*|lash\w*|cejas|masaje\w*|depilacion|skincare)\b/i,
  },
  {
    id: 'restaurant',
    patterns:
      /\b(restauran\w*|bistro|cocina|grill|asador|parrilla|sushi|pizz\w*|burger\w*|hamburgues\w*|taco\w*|taqueria|fonda|gastro\w*|cevicher\w*|trattoria|comedor)\b/i,
  },
  {
    id: 'fitness',
    patterns:
      /\b(gym|gimnasio|fitness|crossfit|pilates|yoga|studio|entrena\w*|boxing|boxeo|calistenia|spinning|cycling|athletic|wellness)\b/i,
  },
  {
    id: 'retail',
    patterns:
      /\b(boutique|tienda|shop|store|ropa|moda|atelier|concept|zapateria|joyeria|accesorios|libreria|floristeria|optica)\b/i,
  },
  {
    id: 'automotive',
    patterns:
      /\b(automotriz|autolavado|automovil\w*|autos|car\s*wash|carwash|lavadero|detailing|detallado|taller|lubricentro|llanta\w*|serviteca|vehiculo\w*|mecanic\w*)\b/i,
  },
];

export function inferMerchantVertical(
  merchant?: Partial<Pick<Merchant, 'business_vertical' | 'name' | 'slug' | 'reward_description'>> | null
): BusinessVerticalId {
  if (!merchant) return 'custom';
  if (isBusinessVerticalId(merchant.business_vertical)) {
    return merchant.business_vertical;
  }

  const rawHaystack = [merchant.name, merchant.slug, merchant.reward_description]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');

  if (!rawHaystack) return 'custom';

  const normalizedHaystack = normalizeForKeywordMatching(rawHaystack);

  for (const entry of VERTICAL_KEYWORDS) {
    if (entry.patterns.test(normalizedHaystack)) {
      return entry.id;
    }
  }

  return 'custom';
}
