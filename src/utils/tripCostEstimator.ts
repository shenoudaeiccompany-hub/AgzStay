import type {
  Chalet,
  DepartureHubCity,
  TripCostEstimate,
  TripTransportMode,
} from '@/types/chalet';

interface RouteDistanceEstimate {
  fromCairoKm: number;
  fromAlexKm: number;
  tollOneWayEgp: number;
  busTicketRoundTripPerPersonEgp: number;
  defaultBeachPassPerPersonEgp: number;
}

const ROUTE_PRESETS: { matchers: string[]; estimate: RouteDistanceEstimate }[] = [
  {
    matchers: ['الساحل', 'العلمين', 'سيدي عبد الرحمن', 'مراسي', 'هاسيندا', 'رأس الحكمة', 'فوكا'],
    estimate: {
      fromCairoKm: 285,
      fromAlexKm: 135,
      tollOneWayEgp: 100,
      busTicketRoundTripPerPersonEgp: 720,
      defaultBeachPassPerPersonEgp: 350,
    },
  },
  {
    matchers: ['مرسى مطروح', 'عجيبة', 'شاطئ الغرام'],
    estimate: {
      fromCairoKm: 440,
      fromAlexKm: 290,
      tollOneWayEgp: 110,
      busTicketRoundTripPerPersonEgp: 860,
      defaultBeachPassPerPersonEgp: 150,
    },
  },
  {
    matchers: ['السخنة', 'الجلالة', 'السويس'],
    estimate: {
      fromCairoKm: 135,
      fromAlexKm: 340,
      tollOneWayEgp: 70,
      busTicketRoundTripPerPersonEgp: 420,
      defaultBeachPassPerPersonEgp: 250,
    },
  },
  {
    matchers: ['الجونة', 'الغردقة', 'سهل حشيش', 'سفاجا', 'البحر الأحمر', 'مرسى علم'],
    estimate: {
      fromCairoKm: 465,
      fromAlexKm: 675,
      tollOneWayEgp: 140,
      busTicketRoundTripPerPersonEgp: 1100,
      defaultBeachPassPerPersonEgp: 300,
    },
  },
  {
    matchers: ['شرم الشيخ', 'دهب', 'نويبع', 'جنوب سيناء', 'راس سدر'],
    estimate: {
      fromCairoKm: 490,
      fromAlexKm: 690,
      tollOneWayEgp: 160,
      busTicketRoundTripPerPersonEgp: 1050,
      defaultBeachPassPerPersonEgp: 250,
    },
  },
  {
    matchers: ['الإسكندرية', 'المعمورة', 'سان ستيفانو', 'المنتزه', 'العجمي'],
    estimate: {
      fromCairoKm: 220,
      fromAlexKm: 18,
      tollOneWayEgp: 70,
      busTicketRoundTripPerPersonEgp: 460,
      defaultBeachPassPerPersonEgp: 150,
    },
  },
  {
    matchers: ['دمياط', 'رأس البر', 'بورسعيد', 'جمصة', 'الإسماعيلية'],
    estimate: {
      fromCairoKm: 195,
      fromAlexKm: 265,
      tollOneWayEgp: 60,
      busTicketRoundTripPerPersonEgp: 440,
      defaultBeachPassPerPersonEgp: 120,
    },
  },
];

const DEFAULT_ROUTE_ESTIMATE: RouteDistanceEstimate = {
  fromCairoKm: 180,
  fromAlexKm: 240,
  tollOneWayEgp: 60,
  busTicketRoundTripPerPersonEgp: 450,
  defaultBeachPassPerPersonEgp: 0,
};

function resolveRouteEstimate(chalet: Chalet): RouteDistanceEstimate {
  const haystack = `${chalet.governorate} ${chalet.city} ${chalet.areaOrVillage}`.toLowerCase();
  for (const preset of ROUTE_PRESETS) {
    if (preset.matchers.some((m) => haystack.includes(m.toLowerCase()))) {
      return preset.estimate;
    }
  }
  return DEFAULT_ROUTE_ESTIMATE;
}

/**
 * Computes an upfront total financial estimate for an Egyptian trip:
 * accommodation + cleaning + optional beach access passes + round-trip travel/fuel.
 */
export function estimateTripTotalCost(params: {
  chalet: Chalet;
  accommodationSubtotal: number;
  nights: number;
  guests: number;
  departureCity: DepartureHubCity;
  transportMode: TripTransportMode;
  includeBeachPasses?: boolean;
}): TripCostEstimate {
  const { chalet, accommodationSubtotal } = params;
  const nights = Math.max(1, Math.round(params.nights || 1));
  const guests = Math.max(1, Math.round(params.guests || 1));
  const route = resolveRouteEstimate(chalet);

  const distanceKmOneWay =
    params.departureCity === 'الإسكندرية' ? route.fromAlexKm : route.fromCairoKm;

  let estimatedTransportFee = 0;
  if (params.transportMode === 'car') {
    // Round-trip fuel (~9.5L/100km at ~15.25 EGP/L ≈ 1.45 EGP/km * 2) + highway tolls round-trip
    const roundTripFuel = Math.round(distanceKmOneWay * 2 * 1.45);
    const roundTripTolls =
      params.departureCity === 'الإسكندرية' && route.fromAlexKm <= 30
        ? 0
        : route.tollOneWayEgp * 2;
    estimatedTransportFee = Math.max(50, Math.round((roundTripFuel + roundTripTolls) / 10) * 10);
  } else {
    // Round-trip bus/superjet fare adjusted slightly when departing from Alexandria
    const alexFactor =
      params.departureCity === 'الإسكندرية'
        ? route.fromAlexKm <= 30
          ? 0.25
          : Math.max(0.55, route.fromAlexKm / Math.max(1, route.fromCairoKm))
        : 1;
    const roundTripPerPerson = Math.round(route.busTicketRoundTripPerPersonEgp * alexFactor);
    estimatedTransportFee = Math.max(80, Math.round((roundTripPerPerson * guests) / 10) * 10);
  }

  const cleaningFee = Math.max(0, Math.round(chalet.cleaningFee ?? 0));
  const includesPasses = Boolean(chalet.includesPasses);
  const shouldEstimateBeachPasses =
    !includesPasses && (params.includeBeachPasses ?? route.defaultBeachPassPerPersonEgp > 0);
  const beachPassesFee = shouldEstimateBeachPasses
    ? route.defaultBeachPassPerPersonEgp * guests
    : 0;

  const totalEstimatedCost =
    Math.max(0, Math.round(accommodationSubtotal)) +
    cleaningFee +
    beachPassesFee +
    estimatedTransportFee;

  const perPersonCost = Math.round(totalEstimatedCost / guests);

  return {
    nights,
    guests,
    departureCity: params.departureCity,
    transportMode: params.transportMode,
    accommodationSubtotal: Math.max(0, Math.round(accommodationSubtotal)),
    cleaningFee,
    beachPassesFee,
    estimatedTransportFee,
    distanceKmOneWay,
    totalEstimatedCost,
    perPersonCost,
    includesPasses,
  };
}
