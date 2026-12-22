"use client";

import type { ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bath, BedDouble, ChevronDown, MapPin, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

const amenities = ["Parking","Swimming Pool","Gym","Security","Balcony","Garden","Internet Ready","Servant Quarters","Lift","Water Included","Beach Access","Air Conditioning"];

const schema = z.object({
  propertyCategory: z.string().optional(),
  listingType: z.string().optional(),
  location: z.string().optional(),
  minPrice: z.coerce.number().positive("Enter a valid minimum").optional().or(z.literal("")),
  maxPrice: z.coerce.number().positive("Enter a valid maximum").optional().or(z.literal("")),
  minBedrooms: z.string().optional(),
  minBathrooms: z.string().optional(),
  amenities: z.array(z.string()).optional(),
}).refine(function (data) {
  return !(data.minPrice && data.maxPrice && Number(data.minPrice) > Number(data.maxPrice));
}, { message: "Maximum price must be greater than minimum price", path: ["maxPrice"] });

type Values = z.infer<typeof schema>;

export function PropertySearchForm({ onFormSubmit, isInSheet = false }: { onFormSubmit?: () => void; isInSheet?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [open, setOpen] = useState<string | null>(null);
  const [locations, setLocations] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/locations?level=SEARCHABLE", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Location suggestions unavailable")))
      .then((data) => {
        if (!cancelled) {
          const names: string[] = Array.isArray(data.locations) ? data.locations.map((item: { name?: string }) => item.name).filter((name: unknown): name is string => typeof name === "string") : [];
          setLocations(Array.from(new Set<string>(names)).sort((a, b) => a.localeCompare(b)));
        }
      })
      .catch(() => { if (!cancelled) setLocations([]); });
    return () => { cancelled = true; };
  }, []);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      propertyCategory: params.get("propertyCategory") || "ALL",
      listingType: params.get("listingType") || "ALL",
      location: params.get("location") || "",
      minPrice: params.get("minPrice") ? Number(params.get("minPrice")) : "",
      maxPrice: params.get("maxPrice") ? Number(params.get("maxPrice")) : "",
      minBedrooms: params.get("minBedrooms") || "all",
      minBathrooms: params.get("minBathrooms") || "all",
      amenities: params.getAll("amenities"),
    },
  });

  useEffect(function () {
    form.reset({
      propertyCategory: params.get("propertyCategory") || "ALL",
      listingType: params.get("listingType") || "ALL",
      location: params.get("location") || "",
      minPrice: params.get("minPrice") ? Number(params.get("minPrice")) : "",
      maxPrice: params.get("maxPrice") ? Number(params.get("maxPrice")) : "",
      minBedrooms: params.get("minBedrooms") || "all",
      minBathrooms: params.get("minBathrooms") || "all",
      amenities: params.getAll("amenities"),
    });
  }, [params, form]);

  const v = form.watch();
  const amenityCount = v.amenities?.length || 0;
  const priceActive = Boolean(v.minPrice || v.maxPrice);
  const bedsActive = Boolean(v.minBedrooms && v.minBedrooms !== "all");
  const bathsActive = Boolean(v.minBathrooms && v.minBathrooms !== "all");

  const listingType = v.listingType || "ALL";
  const pricePeriodLabel = listingType === "FOR_SALE" ? "Sale price" : listingType === "SHORT_STAY" ? "Nightly price" : listingType === "FOR_RENT" ? "Monthly rent" : "Price";
  const priceLabel = useMemo(function () {
    if (v.minPrice && v.maxPrice) return "KSh " + Number(v.minPrice).toLocaleString() + " – " + Number(v.maxPrice).toLocaleString();
    if (v.minPrice) return "KSh " + Number(v.minPrice).toLocaleString() + "+";
    if (v.maxPrice) return "Up to KSh " + Number(v.maxPrice).toLocaleString();
    return pricePeriodLabel;
  }, [v.minPrice, v.maxPrice, pricePeriodLabel]);

  const bedsLabel = v.minBedrooms === "0" ? "Studio" : v.minBedrooms && v.minBedrooms !== "all" ? v.minBedrooms + "+ beds" : "Beds";
  const bathsLabel = v.minBathrooms && v.minBathrooms !== "all" ? v.minBathrooms + "+ baths" : "Baths";

  function submit(data: Values) {
    const next = new URLSearchParams();
    if (data.propertyCategory && data.propertyCategory !== "ALL") next.set("propertyCategory", data.propertyCategory);
    if (data.listingType) next.set("listingType", data.listingType);
    if (data.location?.trim()) next.set("location", data.location.trim());
    if (data.minPrice) next.set("minPrice", String(data.minPrice));
    if (data.maxPrice) next.set("maxPrice", String(data.maxPrice));
    if (data.minBedrooms && data.minBedrooms !== "all") next.set("minBedrooms", data.minBedrooms);
    if (data.minBathrooms && data.minBathrooms !== "all") next.set("minBathrooms", data.minBathrooms);
    (data.amenities || []).forEach(function (item) { next.append("amenities", item); });
    router.push(next.toString() ? "/properties?" + next.toString() : "/properties");
    setOpen(null);
    onFormSubmit?.();
  }

  function clear() {
    form.reset({ propertyCategory: "ALL", listingType: "ALL", location: "", minPrice: "", maxPrice: "", minBedrooms: "all", minBathrooms: "all", amenities: [] });
    router.push("/properties");
    setOpen(null);
    onFormSubmit?.();
  }

  if (isInSheet) {
    return (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(submit)} className="space-y-6">
          <CategoryField form={form} />
          <ListingTypeField form={form} />
          <LocationField form={form} locations={locations} />
          <Panel title="Price range" description={pricePeriodLabel}>
            <PriceFields form={form} />
          </Panel>
          {v.propertyCategory !== "COMMERCIAL" && v.propertyCategory !== "LAND" && <Panel title="Bedrooms" description="Minimum bedrooms">
            <ChoiceGrid value={v.minBedrooms || "all"} options={["all","0","1","2","3","4"]} labels={["Any","Studio","1+","2+","3+","4+"]} onChange={function (x) { form.setValue("minBedrooms", x); }} />
          </Panel>}
          {v.propertyCategory !== "COMMERCIAL" && v.propertyCategory !== "LAND" && <Panel title="Bathrooms" description="Minimum bathrooms">
            <ChoiceGrid value={v.minBathrooms || "all"} options={["all","1","2","3","4","5"]} labels={["Any","1+","2+","3+","4+","5+"]} onChange={function (x) { form.setValue("minBathrooms", x); }} />
          </Panel>}
          <AmenityPanel form={form} />
          <div className="sticky bottom-0 -mx-4 flex gap-2 border-t bg-background px-4 py-4">
            <Button type="button" variant="ghost" onClick={clear} className="flex-1">Clear all</Button>
            <Button type="submit" className="flex-[2]">Show results</Button>
          </div>
        </form>
      </Form>
    );
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="relative border border-[#d9ded4] bg-white p-2 shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center">
          <CategoryField form={form} compact />
          <ListingTypeField form={form} compact />
          <LocationField form={form} locations={locations} compact />
          <div className="hidden h-8 w-px bg-border lg:block" />
          <FilterMenu name="price" label={priceLabel} active={priceActive} open={open === "price"} setOpen={setOpen} icon={null}>
            <PriceFields form={form} />
          </FilterMenu>
          {v.propertyCategory !== "COMMERCIAL" && v.propertyCategory !== "LAND" && <>
            <FilterMenu name="beds" label={bedsLabel} active={bedsActive} open={open === "beds"} setOpen={setOpen} icon={<BedDouble className="h-4 w-4" />}>
              <ChoiceGrid value={v.minBedrooms || "all"} options={["all","0","1","2","3","4"]} labels={["Any","Studio","1+","2+","3+","4+"]} onChange={function (x) { form.setValue("minBedrooms", x); }} />
            </FilterMenu>
            <FilterMenu name="baths" label={bathsLabel} active={bathsActive} open={open === "baths"} setOpen={setOpen} icon={<Bath className="h-4 w-4" />}>
              <ChoiceGrid value={v.minBathrooms || "all"} options={["all","1","2","3","4","5"]} labels={["Any","1+","2+","3+","4+","5+"]} onChange={function (x) { form.setValue("minBathrooms", x); }} />
            </FilterMenu>
          </>}
          <FilterMenu name="more" label={amenityCount ? "More filters (" + amenityCount + ")" : "More filters"} active={amenityCount > 0} open={open === "more"} setOpen={setOpen} icon={<SlidersHorizontal className="h-4 w-4" />}>
            <AmenityPanel form={form} />
          </FilterMenu>
          <Button type="submit" className="h-11 gap-2 px-5 lg:ml-1"><Search className="h-4 w-4" /><span>Search</span></Button>
        </div>
      </form>
    </Form>
  );
}

function CategoryField({ form, compact = false }: { form: any; compact?: boolean }) {
  return <div className={compact ? "flex min-h-12 items-center px-3 lg:min-w-[150px]" : "space-y-2"}>
    {!compact && <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Property category</p>}
    <FormField control={form.control} name="propertyCategory" render={function ({ field }: any) {
      return <FormItem className={compact ? "w-full space-y-0" : ""}><FormControl>
        <select {...field} onChange={(event) => { field.onChange(event.target.value); form.setValue("minBedrooms", "all"); form.setValue("minBathrooms", "all"); }} className="h-10 w-full border border-border/70 bg-background px-3 text-sm font-medium outline-none focus:border-primary">
          <option value="RESIDENTIAL">Residential</option><option value="COMMERCIAL">Commercial</option><option value="LAND">Land</option><option value="ALL">All categories</option>
        </select>
      </FormControl></FormItem>;
    }} />
  </div>;
}

function ListingTypeField({ form, compact = false }: { form: any; compact?: boolean }) {
  return (
    <div className={compact ? "flex min-h-12 items-center px-3 lg:min-w-[145px]" : "space-y-2"}>
      {!compact && <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Listing type</p>}
      <FormField control={form.control} name="listingType" render={function ({ field }: any) {
        return <FormItem className={compact ? "w-full space-y-0" : ""}>
          <FormControl>
            <div className="relative w-full">
              <select {...field} className={(compact ? "h-10 w-full rounded-lg border border-border/70 bg-background px-3 pr-9 text-sm font-medium shadow-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 " : "h-11 w-full appearance-none rounded-xl border bg-background px-3 pr-10 text-sm shadow-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/15 ") + "appearance-none"}>
                <option value="ALL">All listings</option>
                <option value="FOR_RENT">For Rent</option>
                <option value="FOR_SALE">For Sale</option>
                <option value="SHORT_STAY">Short Stay</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </div>
          </FormControl>
          {!compact && <FormMessage />}
        </FormItem>;
      }} />
    </div>
  );
}

function LocationField({ form, locations, compact = false }: { form: any; locations: string[]; compact?: boolean }) {
  const value = String(form.watch("location") || "");
  const [predictions, setPredictions] = useState<any[]>([]);
  const [focused, setFocused] = useState(false);
  const requestNumber = useRef(0);
  const sessionToken = useRef<any>(null);
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  useEffect(() => {
    let cancelled = false;
    const query = value.trim();
    if (!apiKey || query.length < 3) {
      setPredictions([]);
      return;
    }
    const currentRequest = ++requestNumber.current;
    const timer = window.setTimeout(async () => {
      try {
        if (!(window as any).google?.maps?.importLibrary) {
          await new Promise<void>((resolve, reject) => {
            const existing = document.getElementById("nyumbafinder-google-maps") as HTMLScriptElement | null;
            if (existing) {
              existing.addEventListener("load", () => resolve(), { once: true });
              existing.addEventListener("error", () => reject(new Error("Google Maps failed to load")), { once: true });
              return;
            }
            const script = document.createElement("script");
            script.id = "nyumbafinder-google-maps";
            script.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(apiKey) + "&v=weekly&libraries=places";
            script.async = true;
            script.defer = true;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error("Google Maps failed to load"));
            document.head.appendChild(script);
          });
        }
        const places = await (window as any).google.maps.importLibrary("places");
        if (!sessionToken.current) sessionToken.current = new places.AutocompleteSessionToken();
        const result = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query,
          includedRegionCodes: ["ke"],
          language: "en",
          region: "ke",
          sessionToken: sessionToken.current,
        });
        if (!cancelled && currentRequest === requestNumber.current) {
          setPredictions((result.suggestions || []).filter((item: any) => item.placePrediction).slice(0, 5));
        }
      } catch {
        if (!cancelled) setPredictions([]);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [value, apiKey]);

  async function choosePrediction(prediction: any) {
    try {
      const place = prediction.placePrediction.toPlace();
      await place.fetchFields({ fields: ["formattedAddress", "location"] });
      form.setValue("location", place.formattedAddress || prediction.placePrediction.text.toString(), { shouldDirty: true });
    } catch {
      form.setValue("location", prediction.placePrediction.text.toString(), { shouldDirty: true });
    }
    sessionToken.current = null;
    setPredictions([]);
    setFocused(false);
  }

  return (
    <div className={compact ? "flex min-h-12 flex-1 items-center gap-3 px-3" : "space-y-2"}>
      {!compact && <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Location</p>}
      <FormField control={form.control} name="location" render={function ({ field }: any) {
        return (
          <FormItem className="relative min-w-0 flex-1 space-y-0">
            <FormControl>
              <div className={compact ? "flex items-center gap-3" : "flex items-center gap-3 border bg-background px-3"}>
                {compact && <MapPin className="h-5 w-5 shrink-0 text-primary" />}
                {!compact && <MapPin className="h-4 w-4 text-primary" />}
                <Input {...field} value={field.value || ""} onFocus={() => setFocused(true)} onBlur={() => window.setTimeout(() => setFocused(false), 150)} placeholder={compact ? "Search city, neighbourhood or estate" : "City, neighbourhood or estate"} className={compact ? "h-10 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" : "h-12 border-0 px-0 shadow-none focus-visible:ring-0"} />
              </div>
            </FormControl>
            {focused && (predictions.length > 0 || (value.trim().length >= 3 && locations.some((item) => item.toLowerCase().includes(value.trim().toLowerCase())))) && (
              <div className="absolute left-0 right-0 top-full z-[70] mt-1 overflow-hidden rounded-lg border bg-white shadow-xl">
                {locations.filter((item) => item.toLowerCase().includes(value.trim().toLowerCase())).slice(0, 5).map((item) => (
                  <button key={"local-" + item} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { form.setValue("location", item, { shouldDirty: true }); setPredictions([]); setFocused(false); }} className="block w-full border-b px-3 py-2.5 text-left text-sm hover:bg-[#f4f7f1]">{item}<span className="ml-2 text-[10px] text-[#75816f]">NyumbaFinder location</span></button>
                ))}
                {predictions.map((item, index) => (
                  <button key={"google-" + index} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => void choosePrediction(item)} className="block w-full border-b px-3 py-2.5 text-left text-sm hover:bg-[#f4f7f1]">{item.placePrediction.text.toString()}</button>
                ))}
                {predictions.length > 0 && <div className="flex justify-end px-3 py-1.5 text-[11px] font-medium tracking-tight"><span><span className="text-[#4285F4]">G</span><span className="text-[#EA4335]">o</span><span className="text-[#FBBC05]">o</span><span className="text-[#4285F4]">g</span><span className="text-[#34A853]">l</span><span className="text-[#EA4335]">e</span></span></div>}
              </div>
            )}
            <FormMessage />
          </FormItem>
        );
      }} />
    </div>
  );
}
function FilterMenu({ name, label, active, open, setOpen, icon, children }: { name: string; label: string; active: boolean; open: boolean; setOpen: (x: string | null) => void; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="relative">
      <Button type="button" variant="ghost" onClick={function () { setOpen(open ? null : name); }} className={"h-11 w-full justify-between gap-2 border px-3 lg:w-auto lg:justify-center " + (active || open ? "border-primary/30 bg-primary/5 text-primary" : "border-transparent")}>
        {icon}{label}<ChevronDown className={"h-4 w-4 " + (open ? "rotate-180" : "")} />
      </Button>
      {open && (
        <div className="absolute left-0 top-12 z-50 w-[330px] rounded-xl border bg-background p-5 shadow-xl">
          {children}
        </div>
      )}
    </div>
  );
}

function Panel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <section className="space-y-3"><div><h3 className="font-semibold">{title}</h3><p className="text-sm text-muted-foreground">{description}</p></div>{children}</section>;
}

function PriceFields({ form }: { form: any }) {
  const listingType = form.watch("listingType");
  const presets = listingType === "FOR_RENT"
    ? [{ label: "Up to 15k", min: "", max: 15000 }, { label: "15–30k", min: 15000, max: 30000 }, { label: "30–50k", min: 30000, max: 50000 }, { label: "50k+", min: 50000, max: "" }]
    : listingType === "FOR_SALE"
      ? [{ label: "Up to 5M", min: "", max: 5000000 }, { label: "5–10M", min: 5000000, max: 10000000 }, { label: "10–20M", min: 10000000, max: 20000000 }, { label: "20M+", min: 20000000, max: "" }]
      : listingType === "SHORT_STAY"
        ? [{ label: "Up to 3k", min: "", max: 3000 }, { label: "3–6k", min: 3000, max: 6000 }, { label: "6–10k", min: 6000, max: 10000 }, { label: "10k+", min: 10000, max: "" }]
        : [];
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3">
      <FormField control={form.control} name="minPrice" render={function ({ field }: any) { return <FormItem><label className="mb-1 block text-xs font-medium text-muted-foreground">Minimum (KSh)</label><FormControl><Input type="number" inputMode="numeric" placeholder="Any" {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>; }} />
      <FormField control={form.control} name="maxPrice" render={function ({ field }: any) { return <FormItem><label className="mb-1 block text-xs font-medium text-muted-foreground">Maximum (KSh)</label><FormControl><Input type="number" inputMode="numeric" placeholder="Any" {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>; }} />
    </div>
    {presets.length > 0 && <div><p className="mb-2 text-[11px] font-medium text-muted-foreground">{listingType === "FOR_RENT" ? "Quick monthly rent ranges" : listingType === "FOR_SALE" ? "Quick purchase price ranges" : "Quick nightly budget ranges"}</p><div className="grid grid-cols-2 gap-2">{presets.map((preset) => {
      const active = String(form.getValues("minPrice") || "") === String(preset.min) && String(form.getValues("maxPrice") || "") === String(preset.max);
      return <button key={preset.label} type="button" onClick={() => { form.setValue("minPrice", preset.min, { shouldDirty: true, shouldValidate: true }); form.setValue("maxPrice", preset.max, { shouldDirty: true, shouldValidate: true }); }} className={"rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors " + (active ? "border-[#244c2c] bg-[#edf2e9] text-[#244c2c]" : "border-border bg-background text-foreground hover:border-[#aab9a1] hover:bg-[#f8f9f5]")}>{preset.label}</button>;
    })}</div></div>}
  </div>;
}

function ChoiceGrid({ value, options, labels, onChange }: { value: string; options: string[]; labels: string[]; onChange: (x: string) => void }) {
  return <div className="grid grid-cols-3 overflow-hidden">{options.map(function (x, i) {
    return <button type="button" key={x} onClick={function () { onChange(x); }} className={"min-h-11 border px-2 text-sm " + (value === x ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}>{labels[i]}</button>;
  })}</div>;
}

function AmenityPanel({ form }: { form: any }) {
  const selected = form.watch("amenities") || [];
  return <Panel title="Amenities" description="Choose the features you care about">
    <div className="grid max-h-64 grid-cols-2 gap-1 overflow-y-auto">
      {amenities.map(function (item) {
        const checked = selected.includes(item);
        return <label key={item} className={"flex cursor-pointer items-center gap-2 px-2 py-2.5 text-sm hover:bg-muted " + (checked ? "text-primary" : "")}>
          <Checkbox checked={checked} onCheckedChange={function (next) {
            form.setValue("amenities", next ? selected.concat(item) : selected.filter(function (x: string) { return x !== item; }));
          }} />
          <span>{item}</span>
        </label>;
      })}
    </div>
    {selected.length > 0 && <button type="button" onClick={function () { form.setValue("amenities", []); }} className="mt-2 flex items-center gap-1 text-sm font-medium text-primary"><X className="h-3.5 w-3.5" /> Clear amenities</button>}
  </Panel>;
}
