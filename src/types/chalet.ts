export type RouteSection =
  | 'home'
  | 'bookings'
  | 'support'
  | 'pricing'
  | 'owner'
  | 'admin'
  | 'shortlist'
  | 'privacy'
  | 'terms'
  | 'not-found'
  | 'north-coast'
  | 'ain-sokhna'
  | 'el-gouna'
  | 'sheikh-zayed'
  | 'alexandria';

export type PropertyType =
  | 'شقة مفروشة'
  | 'شقة فاضية'
  | 'شاليه'
  | 'فيلا'
  | 'استوديو';

export type AdvertiserRoleLabel = 'مالك مباشر' | 'مكتب / وسيط';

export type AdvertiserTypeCode = 'owner' | 'broker';

export type ProfileRole = 'guest' | 'owner' | 'admin';

export type DepositType = 'percent' | 'fixed';

export type AmenityId =
  | 'wifi'
  | 'ac'
  | 'elevator'
  | 'pool'
  | 'family'
  | 'sea-view'
  | 'garden'
  | 'parking'
  | 'beachfront'
  | 'free-beach-access'
  | 'pets-allowed'
  | 'youth-allowed'
  | 'mixed-guests'
  | 'generator-solar'
  | 'fiber-work'
  | 'near-services';

export type GuestPolicyFilter = 'all' | 'family' | 'youth' | 'mixed';

export type ProximityFilter = 'all' | 'beachfront' | 'sea-view' | 'compound-pool';

export interface AdvertiserProfileTarget {
  ownerId?: string;
  ownerName: string;
  slug?: string;
}

export type ListingAvailabilityStatus = 'active' | 'hidden' | 'rented' | 'pending_review';

export type SortOption = 'featured' | 'newest' | 'price-asc' | 'price-desc' | 'rating-desc';

export type ViewMode = 'grid' | 'map';

export type RentalSegment = 'all' | 'vacation' | 'monthly';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface Chalet {
  id: string;
  ownerId?: string;
  isDemo?: boolean;
  title: string;
  description: string;
  governorate: string;
  city: string;
  areaOrVillage: string;
  propertyType: PropertyType;
  advertiserRole: AdvertiserRoleLabel;
  ownerName: string;
  /**
   * Optional: Only populated on local demo items or for the authenticated owner/admin
   * from `chalet_contacts`. Public listings in `chalets` do NOT expose phone numbers;
   * renters obtain contact details via `reveal_listing_contact`.
   */
  ownerPhone?: string;
  isFeatured: boolean;
  ownerVerified?: boolean;
  verifiedLivePhotos?: boolean;
  isVerified?: boolean;
  guestType?: 'all' | 'families_only' | 'youth_allowed' | 'mixed' | 'family' | 'youth';
  viewType?: ProximityFilter;
  includesPasses?: boolean;
  icalImportUrl?: string;
  allowCoBrokering?: boolean;
  cobrokerCommission?: number;
  depositType: DepositType;
  depositValue: number;
  pricePerNight: number;
  weekendPrice?: number;
  seasonalPrice?: number;
  seasonalLabel?: string;
  seasonalStart?: string;
  seasonalEnd?: string;
  monthlyPrice?: number;
  cleaningFee?: number;
  securityDeposit?: number;
  ratingAvg?: number;
  ratingCount?: number;
  bedrooms: number;
  bathrooms: number;
  areaSqm?: number;
  maxGuests: number;
  beachDistanceMeters?: number;
  coordinates: Coordinates;
  images: string[];
  amenities: AmenityId[];
  blockedDates: string[];
  rules: string[];
  availabilityStatus: ListingAvailabilityStatus;
  createdAt?: string;
  updatedAt?: string;
  lastConfirmedAt?: string;
  isSuspended?: boolean;
  viewsCount?: number;
  revealsCount?: number;
  whatsappClicks?: number;
}

export type SubscriptionPlanId = 'free' | 'starter' | 'pro' | 'enterprise';

export type SubscriptionStatus = 'pending' | 'active' | 'rejected' | 'expired';

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  badge: string;
  price: number;
  maxUnits: number;
  features: string[];
  isFeaturedEligible: boolean;
  priorityLabel: string;
  sortOrder?: number;
}

export interface PendingSubscriptionInfo {
  id?: string;
  planId?: string;
  planName: string;
  createdAt?: string;
  status?: string;
}

export interface MySubscriptionSummary {
  planId: SubscriptionPlanId | string;
  planName: string;
  usedUnits: number;
  maxUnits: number;
  expiresAt?: string | null;
  status: 'active' | 'pending' | 'rejected' | 'free' | 'expired';
  isFeaturedEligible: boolean;
  pendingRequest: PendingSubscriptionInfo | null;
  adminNote?: string | null;
}

export interface SubscriptionRecord {
  id: string;
  userId?: string;
  ownerName: string;
  ownerPhone: string;
  planId: SubscriptionPlanId | string;
  planName: string;
  price: number;
  maxUnits: number;
  receiptPath?: string;
  receiptUrl?: string;
  status: SubscriptionStatus;
  adminNote?: string;
  expiresAt?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  phone: string;
  advertiserType: AdvertiserTypeCode;
  role: ProfileRole;
  verificationStatus?: string;
  isSuspended?: boolean;
  suspendedReason?: string;
  suspendedAt?: string;
}

export interface AuthUserSummary {
  id: string;
  email: string;
}

export interface FilterState {
  rentalSegment: RentalSegment;
  searchQuery: string;
  governorate: string;
  city: string;
  areaOrVillage: string;
  propertyType: PropertyType | 'الكل';
  advertiserRole: AdvertiserRoleLabel | 'الكل';
  guestPolicy: GuestPolicyFilter;
  proximity: ProximityFilter;
  minPrice: number | null;
  maxPrice: number | null;
  minBedrooms: number | null;
  minBathrooms: number | null;
  minGuests: number | null;
  minRating: number | null;
  amenities: AmenityId[];
  verifiedOnly: boolean;
  instantAvailability: boolean;
  checkInDate: string;
  checkOutDate: string;
  sortBy: SortOption;
  favoritesOnly: boolean;
}

export type RentalDuration = 'daily' | 'weekly' | 'monthly';

export interface BookingRangeLike {
  chaletId: string;
  checkIn: string;
  checkOut?: string;
  nights?: number;
  status?: string;
}

export type VerificationDocumentType =
  | 'national-id'
  | 'resort-card'
  | 'ownership-contract'
  | 'authorization';

export type OwnerVerificationStatus = 'unverified' | 'pending' | 'verified';

export interface OwnerVerificationRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  phone: string;
  documentType: VerificationDocumentType;
  documentNumber: string;
  documentPath: string;
  status: OwnerVerificationStatus;
  rejectionReason?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export interface ChaletRevealStat {
  chaletId: string;
  totalReveals: number;
  revealsLast7Days: number;
  lastRevealedAt?: string;
}

export interface ChaletViewStat {
  chaletId: string;
  totalViews: number;
  viewsLast7Days: number;
  revealsCount?: number;
  whatsappClicks?: number;
}

export interface OwnerViewAnalytics {
  totalViews: number;
  viewsLast7Days: number;
  totalReveals?: number;
  totalWhatsappClicks?: number;
  perChaletViews: Record<string, ChaletViewStat>;
}

export interface AdminOwnerSummary {
  ownerId: string;
  name: string;
  phone: string;
  advertiserType: AdvertiserTypeCode;
  role: ProfileRole;
  verificationStatus: string;
  isSuspended: boolean;
  suspendedReason: string;
  suspendedAt?: string;
  totalUnits: number;
  activeUnits: number;
  createdAt?: string;
}

export interface OwnerRevealStats {
  totalReveals: number;
  revealsLast7Days: number;
  revealsLast30Days: number;
  perChalet: Record<string, ChaletRevealStat>;
}

export interface BrokerCatalogProfile {
  ownerId: string;
  slug: string;
  displayName: string;
  bio: string;
  updatedAt?: string;
}

export type ListingReportStatus = 'open' | 'resolved' | 'dismissed';

export interface ListingReportRecord {
  id: string;
  chaletId: string;
  chaletTitle?: string;
  reporterId?: string;
  reason: string;
  details: string;
  status: ListingReportStatus;
  adminNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface ChaletPricingRuleInput {
  weekendPrice?: number | null;
  seasonalPrice?: number | null;
  seasonalLabel?: string;
  seasonalStart?: string;
  seasonalEnd?: string;
}

export interface ChaletReviewRecord {
  id: string;
  chaletId: string;
  reviewerName: string;
  rating: number;
  comment: string;
  isApproved: boolean;
  isVerifiedInteraction?: boolean;
  interactionSource?: string;
  createdAt: string;
}

export type NotificationType =
  | 'verification'
  | 'subscription'
  | 'report'
  | 'inquiry'
  | 'booking'
  | 'system';

export interface UserNotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  linkSection?: RouteSection;
  isRead: boolean;
  createdAt: string;
}

export type BookingStatus =
  | 'pending'
  | 'approved'
  | 'payment_submitted'
  | 'confirmed'
  | 'modified'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'expired'
  | 'pending_verification';

export interface ServerBookingQuote {
  nights: number;
  regularNights: number;
  weekendNights: number;
  seasonalNights: number;
  unitPrice: number;
  totalPrice: number;
  depositAmount: number;
  remainingAmount: number;
  isAvailable: boolean;
  checkinTime: string;
  checkoutTime: string;
  cancellationPolicy: string;
}

export interface BookingRecord {
  id: string;
  chaletId: string;
  renterId: string;
  chaletTitle: string;
  resort: string;
  destinationLabel: string;
  ownerName: string;
  guestName: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rentalDuration: RentalDuration;
  guests: number;
  totalPrice: number;
  depositAmount: number;
  remainingAmount: number;
  policyAccepted: boolean;
  notes: string;
  status: BookingStatus;
  cancellationPolicy?: string;
  cancellationReason?: string;
  rejectionReason?: string;
  modificationNote?: string;
  approvedAt?: string;
  confirmedAt?: string;
  modifiedAt?: string;
  cancelledAt?: string;
  completedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface BookingAuditEvent {
  id: string;
  action: string;
  summaryAr: string;
  createdAt: string;
}

export type SupportTicketCategory =
  | 'booking_modify'
  | 'booking_cancel'
  | 'complaint'
  | 'inquiry'
  | 'technical';

export type SupportTicketStatus = 'open' | 'replied' | 'closed';

export interface SupportTicketRecord {
  id: string;
  ticketCode: string;
  userId?: string;
  bookingId?: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  category: SupportTicketCategory;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  adminReply?: string;
  respondedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuditLogRecord {
  id: string;
  actorId?: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summaryAr: string;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  createdAt: string;
}

export type AiLeadInquiryStatus = 'new' | 'contacted' | 'archived';

export interface AiLeadInquiryRecord {
  id: string;
  chaletId: string;
  ownerId?: string;
  chaletTitle: string;
  visitorName: string;
  visitorPhone: string;
  checkIn?: string;
  checkOut?: string;
  nights: number;
  guests: number;
  estimatedTotal: number;
  summaryText: string;
  source: 'auto_responder' | 'whatsapp_summary' | 'hold_24h' | 'video_tour';
  status: AiLeadInquiryStatus;
  createdAt: string;
}

export interface ChaletIcalSettings {
  chaletId: string;
  importUrl: string;
  autoSyncEnabled: boolean;
  lastSyncedAt?: string;
  lastSyncCount: number;
  updatedAt?: string;
}

export interface CoBrokeringSetting {
  chaletId: string;
  ownerId: string;
  isEnabled: boolean;
  commissionPercent: number;
  brokerNote: string;
  contactPhone: string;
  updatedAt?: string;
}

export interface CoBrokeringMarketplaceItem {
  setting: CoBrokeringSetting;
  chalet: Chalet;
}

export interface NotificationWebhookConfig {
  userId?: string;
  webhookUrl: string;
  isEnabled: boolean;
  events: string[];
  updatedAt?: string;
}

export interface SmartPricingInsight {
  chaletId: string;
  sampleSize: number;
  marketAverage: number;
  marketMedian: number;
  recommendedMin: number;
  recommendedMax: number;
  deltaPercent: number;
  status: 'competitive' | 'above_market' | 'below_market' | 'insufficient_data';
  scopeLabel: string;
  headlineAr: string;
  adviceAr: string;
}

export interface NearbyAlternativeRecommendation {
  chalet: Chalet;
  reasonTag: string;
  score: number;
}

export type RentalRequestStatus = 'active' | 'fulfilled' | 'closed';

export interface RentalRequestOfferRecord {
  id: string;
  requestId: string;
  hostId: string;
  hostName: string;
  hostPhone: string;
  chaletId?: string;
  chaletTitle: string;
  offeredPrice: number;
  message: string;
  createdAt: string;
}

export interface RentalRequestRecord {
  id: string;
  requesterId?: string;
  requesterName: string;
  requesterPhone: string;
  governorate: string;
  areaOrVillage: string;
  checkIn?: string;
  checkOut?: string;
  bedrooms: number;
  guests: number;
  maxBudget: number;
  notes: string;
  status: RentalRequestStatus;
  createdAt: string;
  offers?: RentalRequestOfferRecord[];
}

export type DepartureHubCity = 'القاهرة' | 'الإسكندرية';
export type TripTransportMode = 'car' | 'bus';

export interface TripCostEstimate {
  nights: number;
  guests: number;
  departureCity: DepartureHubCity;
  transportMode: TripTransportMode;
  accommodationSubtotal: number;
  cleaningFee: number;
  beachPassesFee: number;
  estimatedTransportFee: number;
  distanceKmOneWay: number;
  totalEstimatedCost: number;
  perPersonCost: number;
  includesPasses: boolean;
}

export interface AreaDemandMetric {
  governorate: string;
  cityLabel: string;
  unitCount: number;
  averageNightlyPrice: number;
  minNightlyPrice: number;
  maxNightlyPrice: number;
  demandScore: number;
  demandLabel: string;
}

export interface MarketDemandInsights {
  topAreas: AreaDemandMetric[];
  portfolioAveragePrice: number;
  aboveMarketCount: number;
  belowMarketCount: number;
  competitiveCount: number;
  alerts: {
    chaletId: string;
    title: string;
    unitPrice: number;
    marketAverage: number;
    deltaPercent: number;
    direction: 'above_market' | 'below_market';
    adviceAr: string;
  }[];
}
