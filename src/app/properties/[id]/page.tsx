"use client";

import { PropertyImage } from '@/components/properties/PropertyImage';
import { getVideoPresentation } from '@/components/properties/PropertyVideoGallery';
import { InteractiveLocationMap } from '@/components/properties/InteractiveLocationMap';
import { NearbyPlaces } from '@/components/properties/NearbyPlaces';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { Property } from '@/types/property';
import {
  AlertTriangle,
  Bath,
  BedDouble,
  Check,
  Edit3,
  Home,
  Heart,
  MapPin,
  Phone,
  Ruler,
  ShieldAlert,
  Sparkles,
  Video,
  Play,
  ExternalLink,
} from 'lucide-react';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from "@/components/ui/carousel";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import Link from 'next/link';
import { useEffect, useState, use, useRef } from 'react';
import { Skeleton } from '@/components/ui/skeleton';

async function fetchPropertyById(id: string): Promise<Property | null> {
  try {
    const response = await fetch('/api/properties/' + id, { cache: 'no-store' });

    if (!response.ok) {
      if (response.status === 404) return null;
      let message = 'Failed to fetch property details.';
      try {
        const data = await response.json();
        message = data.message || message;
      } catch {
        // Keep the default message when the response is not JSON.
      }
      throw new Error(message);
    }

    return await response.json();
  } catch (error) {
    console.error('[PropertyDetail Page] Error fetching property:', error);
    throw error;
  }
}

function ImageCarousel({ images, videos, title, statusLabel }: { images: string[]; videos?: string[]; title: string; statusLabel: string | null }) {
  const photoItems = images?.filter((src) =>
    src.startsWith('data:') || src.startsWith('http') || src.startsWith('/')
  ).map((src) => ({ kind: 'image' as const, src })) ?? [];
  const videoItems = (videos ?? []).map((url) => {
    const presentation = getVideoPresentation(url);
    return presentation ? { kind: 'video' as const, url, presentation } : null;
  }).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const mediaItems = [...photoItems, ...videoItems];
  const unavailable = Boolean(statusLabel);
  const mediaContainerRef = useRef<HTMLDivElement>(null);
  const [carouselApi, setCarouselApi] = useState<CarouselApi | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!carouselApi) return;
    const syncSelectedSlide = () => setSelectedIndex(carouselApi.selectedScrollSnap());
    syncSelectedSlide();
    carouselApi.on('select', syncSelectedSlide);
    return () => { carouselApi.off('select', syncSelectedSlide); };
  }, [carouselApi]);

  useEffect(() => {
    mediaContainerRef.current?.querySelectorAll('video').forEach((video) => {
      const slide = video.closest('[data-media-index]');
      if (slide && Number(slide.getAttribute('data-media-index')) !== selectedIndex) video.pause();
    });
  }, [selectedIndex]);

  if (mediaItems.length === 0) {
    return (
      <div className="relative overflow-hidden rounded-none border bg-muted shadow-sm">
        {statusLabel && <span className="absolute left-4 top-4 z-20 rounded-md border border-red-200 bg-red-700 px-4 py-2 text-sm font-extrabold tracking-[0.14em] text-white shadow-lg">{statusLabel}</span>}
        <PropertyImage
          src="https://placehold.co/1200x800.png"
          alt={title + ' - No Image Available'}
          sizes="(max-width: 1024px) 100vw, 66vw"
          priority
          minHeightClassName="min-h-[240px] md:min-h-[400px]"
          maxHeightClassName="max-h-[56vh]"
          imageClassName={unavailable ? 'grayscale brightness-90' : undefined}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Carousel setApi={setCarouselApi} className="relative w-full overflow-hidden rounded-none border bg-background shadow-sm">
        {statusLabel && <span className="absolute left-4 top-4 z-20 rounded-md border border-red-200 bg-red-700 px-4 py-2 text-sm font-extrabold tracking-[0.14em] text-white shadow-lg">{statusLabel}</span>}
        <CarouselContent ref={mediaContainerRef}>
          {mediaItems.map((item, index) => (
            <CarouselItem data-media-index={index} key={(item.kind === 'image' ? item.src : item.url) + index}>
              {item.kind === 'image' ? (
                <PropertyImage
                  src={item.src}
                  alt={title + ' - Photo ' + (index + 1)}
                  sizes="(max-width: 1024px) 100vw, 66vw"
                  priority={index === 0}
                  minHeightClassName="min-h-[300px] md:min-h-[500px]"
                  maxHeightClassName="max-h-[72vh]"
                  fillContainer
                  imageClassName={unavailable ? 'grayscale brightness-90' : undefined}
                />
              ) : (
                <div className="relative aspect-video min-h-[240px] overflow-hidden bg-black md:min-h-[400px]">
                  <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold tracking-wide text-white">
                    <Video className="h-3.5 w-3.5" aria-hidden="true" /> VIDEO
                  </span>
                  {item.presentation.kind === 'embed' ? (selectedIndex === index ? (
                    <iframe
                      src={item.presentation.src}
                      title={title + ' video ' + (index + 1)}
                      className="absolute inset-0 h-full w-full"
                      loading="lazy"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                    />
                  ) : null) : item.presentation.kind === 'file' ? (
                    <video src={item.presentation.src} controls playsInline preload="metadata" className="absolute inset-0 h-full w-full" aria-label={title + ' video ' + (index + 1)}>
                      Your browser does not support video playback. <a href={item.url}>Open the video</a>.
                    </video>
                  ) : (
                    <a href={item.presentation.src} target="_blank" rel="noopener noreferrer" className="flex h-full min-h-[240px] w-full flex-col items-center justify-center gap-3 bg-[#f5f7f3] p-5 text-center text-sm font-semibold text-[#31543a] transition hover:bg-[#edf2e9]">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#31543a] text-white"><Play className="ml-0.5 h-5 w-5" fill="currentColor" /></span>
                      <span className="flex items-center gap-1.5">Watch property video <ExternalLink className="h-3.5 w-3.5" /></span>
                    </a>
                  )}
                </div>
              )}
            </CarouselItem>
          ))}
        </CarouselContent>
        {mediaItems.length > 1 && (
          <>
            <CarouselPrevious className="absolute left-4 top-1/2 z-10 hidden -translate-y-1/2 md:flex" />
            <CarouselNext className="absolute right-4 top-1/2 z-10 hidden -translate-y-1/2 md:flex" />
          </>
        )}
      </Carousel>
      {mediaItems.length > 1 && (
        <p className="text-center text-xs text-muted-foreground">
          Swipe or use the arrows to view all {mediaItems.length} media items.
        </p>
      )}
    </div>
  );
}

function DetailStat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof BedDouble;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-none border bg-background px-4 py-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function PropertyDetailSkeleton() {
  return (
    <div className="container mx-auto max-w-6xl px-3 py-5 sm:px-4 md:py-6">
      <Skeleton className="mb-4 h-4 w-40" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <AspectRatio ratio={16 / 10} className="overflow-hidden rounded-none bg-muted">
            <Skeleton className="h-full w-full" />
          </AspectRatio>
          <Card>
            <CardContent className="space-y-5 p-6">
              <Skeleton className="h-9 w-3/4" />
              <Skeleton className="h-5 w-1/2" />
              <div className="grid grid-cols-3 gap-2">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4">
          <Card><CardContent className="space-y-4 p-4"><Skeleton className="h-10 w-3/4" /><Skeleton className="h-11 w-full" /></CardContent></Card>
          <Card><CardContent className="h-64 p-0"><Skeleton className="h-full w-full rounded-none" /></CardContent></Card>
        </div>
      </div>
    </div>
  );
}

export default function PropertyDetailPage({ params: paramsProp }: { params: Promise<{ id: string }> }) {
  const params = use(paramsProp);
  const [property, setProperty] = useState<Property | null>(null);
  const [relatedProperties, setRelatedProperties] = useState<Property[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPhoneNumber, setShowPhoneNumber] = useState(false);
  const [reportType, setReportType] = useState('Incorrect information');
  const [reportDescription, setReportDescription] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportMessage, setReportMessage] = useState('');
  const [canPromoteListing, setCanPromoteListing] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/saved-properties?propertyId=' + encodeURIComponent(params.id), { cache: 'no-store' })
      .then(async (response) => {
        if (response.ok) {
          const data = await response.json();
          if (active) setIsSaved(Boolean(data.saved));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [params.id]);

  const toggleSaved = async () => {
    if (saveBusy) return;
    setSaveBusy(true);
    try {
      const response = await fetch('/api/saved-properties', {
        method: isSaved ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ propertyId: params.id }),
      });
      if (response.status === 401) {
        window.location.href = '/account?mode=login';
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        window.alert(data.message || 'Unable to update your saved listings.');
        return;
      }
      setIsSaved(Boolean(data.saved));
    } catch {
      window.alert('Connection issue. Please try saving this property again.');
    } finally {
      setSaveBusy(false);
    }
  };

  const trackContactEvent = (action: 'show_phone' | 'click_to_call') => {
    if (typeof window === 'undefined') return;
    const analyticsWindow = window as Window & {
      gtag?: (command: string, eventName: string, eventParams: Record<string, string>) => void;
    };
    analyticsWindow.gtag?.('event', 'property_contact_action', {
      action,
      property_id: property?.id ?? params.id,
      property_location: property?.location ?? 'unknown',
      listing_type: property?.listingType ?? 'unknown',
    });
  };

  useEffect(() => {
    let active = true;
    fetch('/api/admin/dashboard', { cache: 'no-store' })
      .then((response) => { if (active) setCanPromoteListing(response.ok); })
      .catch(() => { if (active) setCanPromoteListing(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setRelatedProperties([]);
    fetch('/api/properties/' + encodeURIComponent(params.id) + '/related', { cache: 'no-store', signal: controller.signal })
      .then((response) => response.ok ? response.json() : { properties: [] })
      .then((data: { properties?: Property[] }) => {
        if (!controller.signal.aborted && Array.isArray(data.properties)) setRelatedProperties(data.properties);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [params.id]);

  useEffect(() => {
    if (!params?.id) {
      setError('No property ID provided.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    fetchPropertyById(params.id)
      .then((data) => {
        if (data) {
          setProperty(data);
        } else {
          setError('The property you are looking for does not exist or could not be loaded.');
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'An unexpected error occurred while fetching property details.');
      })
      .finally(() => setIsLoading(false));
  }, [params?.id]);

  if (isLoading) return <PropertyDetailSkeleton />;

  if (error || !property) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-destructive" />
        <h1 className="mb-2 text-3xl font-semibold">Property Not Found</h1>
        <p className="mx-auto mb-6 max-w-md text-muted-foreground">{error || 'This property could not be loaded.'}</p>
        <Button asChild>
          <Link href="/properties">Back to Properties</Link>
        </Button>
      </div>
    );
  }

  const pricePeriodLabel = property.listingType === 'FOR_SALE' ? 'For Sale' : property.listingType === 'SHORT_STAY' ? 'per night' : property.pricePeriod === 'WEEK' ? 'per week' : 'per month';

  return (
    <main className="min-h-screen bg-[#fbfaf6]">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-5 md:py-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link href="/properties" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            ← Back to properties
          </Link>
          <div className="flex items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={toggleSaved} disabled={saveBusy} aria-pressed={isSaved}>
            <Heart className={"mr-2 h-4 w-4 " + (isSaved ? "fill-current text-primary" : "")} />
            {isSaved ? "Saved" : "Save"}
          </Button>
          {property.canEdit && <Button variant="outline" size="sm" asChild className="rounded-none">
            <Link href={'/list-property?edit=' + property.id}>
              <Edit3 className="mr-2 h-3.5 w-3.5" />
              Edit Property
            </Link>
          </Button>}
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-3">
            <ImageCarousel images={property.images || []} videos={property.videos} title={property.title} statusLabel={property.availability === 'SOLD' ? 'SOLD' : property.availability === 'UNAVAILABLE' ? 'UNAVAILABLE' : null} />

            <section className="rounded-none border bg-background shadow-sm">
              <div className="border-b px-4 py-4 md:px-5">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-primary/10 text-primary">
                    <Home className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-xl font-semibold leading-tight tracking-tight md:text-2xl">{property.title}</h1>
                    {property.availability && property.availability !== 'AVAILABLE' && <span className="mt-2 inline-flex rounded-full border border-red-200 bg-red-700 px-3 py-1 text-xs font-extrabold tracking-[0.12em] text-white">{property.availability === 'SOLD' ? 'SOLD' : 'UNAVAILABLE'}</span>}
                    <div className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <MapPin className="h-4 w-4 shrink-0 text-primary" />
                      <span>{property.location}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-4 px-4 py-3 md:px-5">
                <div className="grid gap-2 sm:grid-cols-3">
                  <DetailStat
                    icon={BedDouble}
                    label="Bedrooms"
                    value={property.propertyCategory !== 'RESIDENTIAL' || property.propertyType === 'Land' ? 'Not applicable' : property.bedrooms === 0 ? 'Studio' : String(property.bedrooms)}
                  />
                  <DetailStat
                    icon={Bath}
                    label="Bathrooms"
                    value={property.propertyCategory !== 'RESIDENTIAL' || property.propertyType === 'Land' ? 'Not applicable' : String(property.bathrooms)}
                  />
                  {property.area !== undefined && property.area > 0 ? (
                    <DetailStat icon={Ruler} label="Floor area" value={property.area + ' m²'} />
                  ) : (
                    <DetailStat icon={Home} label="Property type" value={property.propertyType || 'Property'} />
                  )}
                </div>

                {property.listingType === 'SHORT_STAY' && (
                  <div className="rounded-none border bg-[#fbfaf6] p-3">
                    <p className="text-sm font-semibold">Short-stay details</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-3 text-sm">
                      {property.shortStayMinNights != null && <div><span className="text-muted-foreground">Minimum stay</span><p className="font-medium">{property.shortStayMinNights} night{property.shortStayMinNights === 1 ? '' : 's'}</p></div>}
                      {property.shortStayMaxNights != null && <div><span className="text-muted-foreground">Maximum stay</span><p className="font-medium">{property.shortStayMaxNights} nights</p></div>}
                      {property.maxGuests != null && <div><span className="text-muted-foreground">Maximum guests</span><p className="font-medium">{property.maxGuests}</p></div>}
                      {property.cleaningFee != null && <div><span className="text-muted-foreground">Cleaning fee</span><p className="font-medium">Ksh {property.cleaningFee.toLocaleString()}</p></div>}
                      {property.securityDeposit != null && <div><span className="text-muted-foreground">Security deposit</span><p className="font-medium">Ksh {property.securityDeposit.toLocaleString()}</p></div>}
                    </div>
                  </div>
                )}

                <div>
                  <h2 className="mb-2 text-base font-semibold">About this property</h2>
                  <p className="whitespace-pre-line text-sm leading-5 text-muted-foreground">
                    {property.description}
                  </p>
                </div>

                {property.amenities && property.amenities.length > 0 && (
                  <div className="border-t pt-4">
                    <h2 className="mb-3 text-base font-semibold">Amenities & features</h2>
                    <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                      {property.amenities.map((amenity, index) => (
                        <div key={index} className="flex items-center gap-2.5 text-sm">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-none bg-primary/10 text-primary">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                          <span>{amenity}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

{canPromoteListing && (
            <section className="overflow-hidden rounded-none border border-primary/15 bg-gradient-to-br from-primary/[0.06] via-background to-accent/[0.08] shadow-sm">
              <div className="p-3 md:p-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-primary/10 text-primary"><Sparkles className="h-4 w-4" /></div>
                  <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">More visibility</p><h2 className="mt-1 text-base font-semibold tracking-tight">Promote this listing</h2><p className="mt-1.5 text-sm leading-5 text-muted-foreground">Give this property a premium sponsored placement so it can stand out more prominently in relevant searches. Sponsored listings remain subject to the same listing and search rules.</p></div>
                </div>
                <Button asChild className="mt-3 w-full rounded-none sm:w-auto"><Link href={'/promote?property=' + property.id}>Explore sponsored placement</Link></Button>
              </div>
            </section>
            )}

            {property.latitude != null && property.longitude != null ? (
              <NearbyPlaces latitude={property.latitude} longitude={property.longitude} />
            ) : (
              <section className="border bg-background p-5">
                <h2 className="text-base font-semibold">Neighbourhood map</h2>
                <p className="mt-2 text-sm text-muted-foreground">A map and nearby amenities will appear when this listing has a usable location pin. The landlord can add or correct the property location.</p>
                <p className="mt-1 text-xs text-muted-foreground">{property.location}</p>
              </section>
            )}
          </div>

          <aside className="space-y-4">
            <Card className="overflow-hidden rounded-none border shadow-sm">
              <div className="border-b bg-primary/[0.04] px-4 py-4">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">{property.listingType === 'FOR_SALE' ? 'Sale price' : property.listingType === 'SHORT_STAY' ? 'Short-stay price' : 'Monthly rent'}</p>
                <p className="mt-1 text-2xl font-semibold tracking-tight">
                  Ksh {property.price.toLocaleString()}
                  {property.listingType !== 'FOR_SALE' && <span className="ml-1 text-sm font-medium text-muted-foreground">{pricePeriodLabel}</span>}
                </p>
              </div>
              <CardContent className="space-y-3 p-4">
                <div className="rounded-none border bg-[#fbfaf6] p-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-background text-primary shadow-sm">
                      <Phone className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">Contact landlord</p>
                      <p className="mt-1 text-xs text-muted-foreground">Reach out about availability and viewing.</p>
                    </div>
                  </div>

                  {property.phoneNumber ? (
                    showPhoneNumber ? (
                      <a
                        href={'tel:' + property.phoneNumber}
                        onClick={() => trackContactEvent('click_to_call')}
                        className="mt-3 flex h-10 items-center justify-center rounded-none bg-accent px-4 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent/90"
                      >
                        <Phone className="mr-2 h-4 w-4" />
                        {property.phoneNumber}
                      </a>
                    ) : (
                      <Button
                        className="mt-3 h-10 w-full rounded-none bg-accent text-accent-foreground hover:bg-accent/90"
                        onClick={() => { trackContactEvent('show_phone'); setShowPhoneNumber(true); }}
                      >
                        <Phone className="mr-2 h-4 w-4" />
                        Show phone number
                      </Button>
                    )
                  ) : (
                    <p className="mt-4 text-sm text-muted-foreground">Phone number not provided.</p>
                  )}
                </div>

                <div className="flex items-start gap-2 px-1 text-xs leading-5 text-muted-foreground">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{property.location}</span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-none border shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">At a glance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between border-b pb-3 text-sm">
                  <span className="text-muted-foreground">Listing</span>
                  <span className="font-medium">{property.listingType === 'FOR_SALE' ? 'For Sale' : property.listingType === 'SHORT_STAY' ? 'Short Stay' : 'For Rent'}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-3 text-sm">
                  <span className="text-muted-foreground">Property type</span>
                  <span className="font-medium">{property.propertyType || '—'}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-3 text-sm">
                  <span className="text-muted-foreground">Bedrooms</span>
                  <span className="font-medium">{property.propertyCategory !== 'RESIDENTIAL' || property.propertyType === 'Land' ? 'Not applicable' : property.bedrooms === 0 ? 'Studio' : property.bedrooms}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-3 text-sm">
                  <span className="text-muted-foreground">Bathrooms</span>
                  <span className="font-medium">{property.propertyType === 'Land' ? 'Not applicable' : property.bathrooms}</span>
                </div>
                {property.area !== undefined && property.area > 0 && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Floor area</span>
                    <span className="font-medium">{property.area} m²</span>
                  </div>
                )}
              </CardContent>
            </Card>

            <section className="rounded-none border bg-background shadow-sm">
              <div className="border-b px-4 py-3 md:px-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-none bg-muted text-muted-foreground">
                    <ShieldAlert className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold">Something wrong with this listing?</h2>
                    <p className="text-xs text-muted-foreground">Help us keep NyumbaFinder accurate and safe.</p>
                  </div>
                </div>
              </div>
              <div className="space-y-2.5 p-4">
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="h-9 w-full rounded-none border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option>Incorrect information</option>
                  <option>No longer available</option>
                  <option>Duplicate listing</option>
                  <option>Wrong location</option>
                  <option>Possible scam</option>
                  <option>Inappropriate content</option>
                </select>
                <textarea
                  value={reportDescription}
                  onChange={(e) => setReportDescription(e.target.value)}
                  placeholder="Optional details"
                  className="min-h-20 w-full resize-y rounded-none border bg-background p-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                />
                <Button
                  variant="outline"
                  className="h-9 w-full rounded-none sm:w-auto"
                  disabled={reportSent || reportBusy}
                  onClick={async () => {
                    setReportBusy(true);
                    setReportError('');
                    setReportMessage('');
                    try {
                      const response = await fetch('/api/property-reports', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          propertyId: property.id,
                          type: reportType,
                          description: reportDescription,
                        }),
                      });
                      const data = await response.json();
                      if (!response.ok) throw new Error(data.message || 'Unable to submit report. Please try again.');
                      setReportSent(true);
                      setReportDescription('');
                      const notices = data.notifications;
                      const inApp = notices?.inAppCreated > 0
                        ? 'Report received. The responsible NyumbaFinder accounts have been notified.'
                        : 'Report received, but in-app notifications could not be created.';
                      const email = notices?.emailConfigured
                        ? notices.emailSent > 0
                          ? `Email notifications sent: ${notices.emailSent}.`
                          : notices.emailFailed > 0 ? 'Some email notifications could not be sent.' : ''
                        : 'Email notifications are not configured.';
                      setReportMessage([inApp, email].filter(Boolean).join('\n'));
                    } catch (reason) {
                      setReportError(reason instanceof Error ? reason.message : 'Unable to submit report. Please try again.');
                    } finally {
                      setReportBusy(false);
                    }
                  }}
                >
                  {reportBusy ? 'Sending report…' : reportSent ? 'Report submitted' : 'Submit report'}
                </Button>
                {reportError && <p role="alert" className="text-sm text-red-700">{reportError}</p>}
                {reportMessage && <p role="status" className="whitespace-pre-line text-sm leading-5 text-[#315c3d]">{reportMessage}</p>}
              </div>
            </section>
          </aside>
        </div>
        {relatedProperties.length > 0 && (
          <section className="mt-5 rounded-none border bg-background p-3 shadow-sm sm:p-4">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Picked for you</p>
                <h2 className="mt-0.5 text-lg font-semibold tracking-tight">Similar homes worth a look</h2>
                <p className="mt-1 text-xs text-muted-foreground">Matched by location, price and property features.</p>
              </div>
              <Link href="/properties" className="text-xs font-semibold text-primary hover:underline">Browse all listings</Link>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {relatedProperties.map((item) => (
                <Link key={item.id} href={'/properties/' + item.id} className="group min-w-0 overflow-hidden rounded-none border transition-colors hover:border-primary/40">
                  <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                    <PropertyImage src={item.images?.[0] || 'https://placehold.co/640x480.png'} alt={item.title} sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw" minHeightClassName="min-h-0" maxHeightClassName="max-h-52" />
                  </div>
                  <div className="space-y-1.5 p-2.5">
                    <p className="line-clamp-2 min-h-9 text-sm font-semibold leading-4 group-hover:text-primary">{item.title}</p>
                    <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{item.location}</p>
                    <p className="text-sm font-bold tracking-tight">Ksh {item.price.toLocaleString()}<span className="ml-1 text-[10px] font-medium text-muted-foreground">{item.listingType === 'SHORT_STAY' ? '/ night' : item.listingType === 'FOR_SALE' ? 'sale' : item.pricePeriod === 'WEEK' ? '/ week' : '/ month'}</span></p>
                    <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-muted-foreground">{item.propertyCategory === 'RESIDENTIAL' && item.propertyType !== 'Land' && <><span>{item.bedrooms === 0 ? 'Studio' : item.bedrooms + ' bed'}</span><span>{item.bathrooms} bath</span></>}{item.area ? <span>{item.area} m²</span> : null}</div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
