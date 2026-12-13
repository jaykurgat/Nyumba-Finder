
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useEffect, use } from 'react';
import { upload } from '@vercel/blob/client';
import { PropertyImage } from "@/components/properties/PropertyImage";
import { trackGoogleAdsConversion } from "@/components/analytics/GoogleAnalytics";
import { InteractiveLocationMap } from "@/components/properties/InteractiveLocationMap";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Trash2, Home, MapPin, Navigation, Search, X, Sparkles, Video } from "lucide-react";
import type { Property } from "@/types/property";
import { PROPERTY_AMENITIES } from "@/lib/property-amenities";

const phoneRegex = new RegExp(
  /^([+]?[\s0-9]+)?(\d{3}|[(]?[0-9]+[)])?([-]?[\s]?[0-9])+$/
);

const isUploadedVideoUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && (url.hostname.endsWith('.public.blob.vercel-storage.com') || url.hostname.endsWith('.blob.vercel-storage.com'))
      && url.pathname.startsWith('/property-videos/');
  } catch {
    return false;
  }
};

const formSchema = z.object({
  title: z.string().min(5, "Title must be at least 5 characters.").max(100, "Title cannot exceed 100 characters."),
  description: z.string().min(20, "Description must be at least 20 characters.").max(1000, "Description cannot exceed 1000 characters."),
  countyId: z.string().min(1, "Please select a county."),
  location: z.string().min(2, "Please specify a location."),
  locationNodeId: z.string().min(1, "Please select a town, city or estate."),
  propertyCategory: z.enum(["RESIDENTIAL", "COMMERCIAL", "LAND"]),
  propertyType: z.string().min(2, "Please select a property type."),
  listingType: z.enum(["FOR_RENT", "FOR_SALE", "SHORT_STAY"]),
  availability: z.enum(["AVAILABLE", "UNAVAILABLE", "SOLD"]),
  price: z.coerce.number().positive("Price must be a positive number."),
  shortStayMinNights: z.coerce.number().int().positive().optional().or(z.literal("")),
  shortStayMaxNights: z.coerce.number().int().positive().optional().or(z.literal("")),
  cleaningFee: z.preprocess((val) => (val === undefined || val === null || String(val).trim() === "" ? undefined : Number(val)), z.number().nonnegative().optional()),
  securityDeposit: z.preprocess((val) => (val === undefined || val === null || String(val).trim() === "" ? undefined : Number(val)), z.number().nonnegative().optional()),
  maxGuests: z.coerce.number().int().positive().optional().or(z.literal("")),
  bedrooms: z.coerce.number().int().min(0, "Number of bedrooms cannot be negative."),
  bathrooms: z.coerce.number().int().min(0, "Bathrooms cannot be negative."),
  area: z.preprocess(
    (val) => (String(val).trim() === "" || val === undefined || val === null ? undefined : Number(val)),
    z.number().positive("Area must be a positive number if provided.").optional()
  ),
  phoneNumber: z.string()
    .refine(val => val === "" || val === undefined || val === null || phoneRegex.test(val), { message: "Invalid phone number format." })
    .optional()
    .or(z.literal('')),
  amenities: z.array(z.string()).optional().default([]),
  images: z.array(z.string()).optional().default([]), // For client-side preview only
  videos: z.array(z.string().url("Enter a valid video link.")).max(5, "Add up to five videos.").optional().default([]),
}).superRefine((values, context) => {
  if (values.propertyCategory === "RESIDENTIAL" && values.propertyType !== "Land" && values.bathrooms < 1) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["bathrooms"], message: "Must have at least 1 bathroom." });
  }
});

type FormSchemaType = z.infer<typeof formSchema>;

export default function ListPropertyPage() {
  const router = useRouter();
  const searchParamsHook = useSearchParams();
  const { toast } = useToast();

  const [isLoading, setIsLoading] = useState(false);
  const [duplicateImages, setDuplicateImages] = useState<Array<{ id: string; kind: string; title: string; location: string; status: string; similarity: number }>>([]);
  const [customAmenity, setCustomAmenity] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedVideoUrls, setUploadedVideoUrls] = useState<string[]>([]);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [isEditMode, setIsEditMode] = useState(false);
  const [propertyIdToEdit, setPropertyIdToEdit] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState("List Your Property");
  const [locationSuggestions, setLocationSuggestions] = useState<any[]>([]);
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false);
  const [locationSearching, setLocationSearching] = useState(false);
  const [counties, setCounties] = useState<any[]>([]);
  const [countiesLoading, setCountiesLoading] = useState(true);
  const [countiesError, setCountiesError] = useState<string | null>(null);
  const [selectedTownId, setSelectedTownId] = useState("");
  const [towns, setTowns] = useState<any[]>([]);
  const [townsLoading, setTownsLoading] = useState(false);
  const [areas, setAreas] = useState<any[]>([]);
  const [areasLoading, setAreasLoading] = useState(false);
  const [mapPosition, setMapPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [locationSource, setLocationSource] = useState<"USER_SELECTED" | "BROWSER_GEOLOCATION">("USER_SELECTED");
  const [partnerContacts, setPartnerContacts] = useState<{id:string; companyName:string; contactName:string; phone:string|null; whatsapp:string|null; email:string|null}[]>([]);
  const [canManagePartnerContacts, setCanManagePartnerContacts] = useState(false);
  const [selectedPartnerContactId, setSelectedPartnerContactId] = useState("");
  const [partnerMode, setPartnerMode] = useState<"none" | "existing" | "new">("none");
  const [partnerDetails, setPartnerDetails] = useState({ companyName: "", contactName: "", phone: "", whatsapp: "", email: "" });

  const form = useForm<FormSchemaType>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      description: "",
      countyId: "",
      location: "",
      locationNodeId: "",
      propertyCategory: "RESIDENTIAL",
      propertyType: "Apartment",
      listingType: "FOR_RENT",
      availability: "AVAILABLE",
      shortStayMinNights: "",
      shortStayMaxNights: "",
      maxGuests: "",
      price: "" as unknown as number, // Keep as empty string for controlled input
      bedrooms: "" as unknown as number,
      bathrooms: "" as unknown as number,
      area: "" as unknown as number,
      phoneNumber: "",
      amenities: [],
      images: [],
      videos: [],
    },
  });

  const watchedImages = form.watch('images');
  const watchedVideos = form.watch('videos');
  const watchedLocation = form.watch('location');
  const watchedCountyId = form.watch('countyId');
  const watchedListingType = form.watch('listingType');
  const watchedPropertyType = form.watch('propertyType');
  const watchedPropertyCategory = form.watch('propertyCategory');
  const selectedAmenities = form.watch('amenities') || [];
  const amenitiesList = Array.from(new Set([...PROPERTY_AMENITIES, ...selectedAmenities]));

  useEffect(() => {
    let cancelled = false;
    fetch("/api/partner-contacts/options", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : { contacts: [] })
      .then((data) => { if (!cancelled) { setCanManagePartnerContacts(data.authorized === true); setPartnerContacts(Array.isArray(data.contacts) ? data.contacts : []); } })
      .catch(() => { if (!cancelled) { setCanManagePartnerContacts(false); setPartnerContacts([]); } });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadCounties() {
      setCountiesLoading(true);
      setCountiesError(null);

      try {
        const response = await fetch('/api/counties', { cache: 'no-store' });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || 'County request failed (' + response.status + ')');
        }

        if (!Array.isArray(data.counties)) {
          throw new Error('County API returned an invalid response.');
        }

        if (!cancelled) setCounties(data.counties);
      } catch (error) {
        console.error('Failed to load counties:', error);
        if (!cancelled) {
          setCounties([]);
          setCountiesError(error instanceof Error ? error.message : 'Could not load counties.');
        }
      } finally {
        if (!cancelled) setCountiesLoading(false);
      }
    }

    loadCounties();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!watchedCountyId) {
      setTowns([]);
      setAreas([]);
      setSelectedTownId("");
      form.setValue('location', '', { shouldValidate: true, shouldDirty: true });
      form.setValue('locationNodeId', '', { shouldValidate: true, shouldDirty: true });
      return;
    }

    let cancelled = false;
    setTownsLoading(true);

    fetch('/api/locations?' + new URLSearchParams({
      countyId: watchedCountyId,
      level: 'TOWN',
    }).toString(), { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Failed to load towns and cities.');
        return data;
      })
      .then((data) => {
        if (!cancelled) setTowns(Array.isArray(data.locations) ? data.locations : []);
      })
      .catch((error) => {
        console.error('Failed to load towns and cities:', error);
        if (!cancelled) setTowns([]);
      })
      .finally(() => {
        if (!cancelled) setTownsLoading(false);
      });

    return () => { cancelled = true; };
  }, [watchedCountyId, form]);

  useEffect(() => {
    if (!selectedTownId) {
      setAreas([]);
      return;
    }
    let cancelled = false;
    setAreasLoading(true);
    fetch('/api/locations?' + new URLSearchParams({ parentId: selectedTownId, level: 'RESIDENTIAL' }).toString(), { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'Failed to load area suggestions.');
        return data;
      })
      .then((data) => {
        if (!cancelled) setAreas(Array.isArray(data.locations) ? data.locations : []);
      })
      .catch((error) => {
        console.error('Failed to load area suggestions:', error);
        if (!cancelled) setAreas([]);
      })
      .finally(() => { if (!cancelled) setAreasLoading(false); });
    return () => { cancelled = true; };
  }, [selectedTownId]);

  useEffect(() => {
    const editId = searchParamsHook.get('edit');
    if (editId) {
      setIsEditMode(true);
      setPropertyIdToEdit(editId);
      setPageTitle("Edit Property");
      setIsLoading(true);
      const fetchPropertyData = async () => {
        try {
          const response = await fetch(`/api/properties/${editId}`);
          if (!response.ok) {
            throw new Error("Failed to fetch property data for editing.");
          }
          const data: Property = await response.json();
          if (!data.canEdit) {
            throw new Error("You can only edit a property listed from your own account. If this is your listing and you cannot access it, contact NyumbaFinder support.");
          }
          form.reset({
            ...data,
            countyId: data.countyId || "",
            availability: data.availability || "AVAILABLE",
            price: data.price || ("" as unknown as number),
            bedrooms: data.bedrooms === undefined || data.bedrooms === null ? ("" as unknown as number) : data.bedrooms,
            bathrooms: data.bathrooms || ("" as unknown as number),
            area: data.area === undefined || data.area === null ? ("" as unknown as number) : data.area,
            phoneNumber: data.phoneNumber || "",
            images: data.images || [],
            videos: (data.videos || []).filter((url) => !isUploadedVideoUrl(url)),
            locationNodeId: data.locationNodeId || "",
          });
          setUploadedVideoUrls((data.videos || []).filter(isUploadedVideoUrl));
          setSelectedTownId(data.locationNodeId || "");
          setSelectedPartnerContactId(typeof (data as any).partnerContactId === "string" ? (data as any).partnerContactId : "");
          const savedPartner = (data as any).partnerContact;
          setPartnerMode(savedPartner ? "existing" : "none");
          setPartnerDetails({ companyName: savedPartner?.companyName || "", contactName: savedPartner?.contactName || "", phone: savedPartner?.phone || "", whatsapp: savedPartner?.whatsapp || "", email: savedPartner?.email || "" });
          setMapPosition(data.latitude != null && data.longitude != null ? { lat: data.latitude, lng: data.longitude } : null);
          setLocationSource("USER_SELECTED");
        } catch (error) {
          console.error("Error fetching property to edit:", error);
          toast({
            title: "Error Loading Property",
            description: "Could not load property data for editing. Please try again.",
            variant: "destructive",
          });
          router.push('/list-property'); // Or perhaps back to the properties page
        } finally {
          setIsLoading(false);
        }
      };
      fetchPropertyData();
    } else {
        setIsEditMode(false);
        setPropertyIdToEdit(null);
        setSelectedPartnerContactId("");
        setPartnerMode("none");
        setPartnerDetails({ companyName: "", contactName: "", phone: "", whatsapp: "", email: "" });
        setUploadedVideoUrls([]);
        setPageTitle("List Your Property");
        form.reset({ // Reset to default empty values if not in edit mode
             title: "",
             description: "",
             countyId: "",
             location: "",
             locationNodeId: "",
             propertyCategory: "RESIDENTIAL",
             propertyType: "Apartment",
             listingType: "FOR_RENT",
             availability: "AVAILABLE",
             shortStayMinNights: "",
             shortStayMaxNights: "",
             cleaningFee: undefined,
             securityDeposit: undefined,
             maxGuests: "",
             price: "" as unknown as number,
             bedrooms: "" as unknown as number,
             bathrooms: "" as unknown as number,
             area: "" as unknown as number,
             phoneNumber: "",
             amenities: [],
             images: [],
      videos: [],
        });
    }
  }, [searchParamsHook, form, router, toast]);


  const compressImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const image = new Image();
        image.onload = () => {
          // Resize without cropping: the complete property photo remains visible.
          const maxDimension = 2000;
          const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
          let width = Math.max(1, Math.round(image.width * scale));
          let height = Math.max(1, Math.round(image.height * scale));
          const targetBytes = 600 * 1024;
          const qualityLevels = [0.84, 0.78, 0.72, 0.66, 0.60];

          for (let resizePass = 0; resizePass < 4; resizePass += 1) {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d');
            if (!context) {
              reject(new Error('Could not process image.'));
              return;
            }
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            context.drawImage(image, 0, 0, width, height);

            let bestResult = '';
            for (const quality of qualityLevels) {
              const result = canvas.toDataURL('image/jpeg', quality);
              const headerEnd = result.indexOf(',') + 1;
              const estimatedBytes = Math.ceil((result.length - headerEnd) * 0.75);
              bestResult = result;
              if (estimatedBytes <= targetBytes) {
                resolve(result);
                return;
              }
            }

            if (Math.max(width, height) <= 1000 || resizePass === 3) {
              resolve(bestResult);
              return;
            }

            // If quality reduction alone is insufficient, scale down proportionally.
            width = Math.max(1, Math.round(width * 0.85));
            height = Math.max(1, Math.round(height * 0.85));
          }
        };
        image.onerror = () => reject(new Error('Could not load image.'));
        image.src = reader.result as string;
      };
      reader.onerror = () => reject(new Error('Could not read image.'));
      reader.readAsDataURL(file);
    });

  const processImageFiles = async (selectedFiles: File[]) => {
    const imageFiles = selectedFiles.filter((file) => file.type.startsWith('image/'));
    if (!imageFiles.length) return;

    const currentImages = form.getValues('images') || [];
    const remainingSlots = 10 - currentImages.length;
    if (remainingSlots <= 0) {
      toast({ title: "Maximum images reached", description: "A property can have up to 10 photos.", variant: "destructive" });
      return;
    }

    const filesToProcess = imageFiles.slice(0, remainingSlots);
    if (filesToProcess.length < imageFiles.length) {
      toast({ title: "Photo limit", description: `Only ${remainingSlots} more photo(s) can be added. The first ${remainingSlots} selected image(s) will be used.` });
    }

    setIsUploading(true);
    try {
      const dataUris = await Promise.all(filesToProcess.map(compressImage));
      form.setValue('images', [...(form.getValues('images') || []), ...dataUris].slice(0, 10), { shouldValidate: true, shouldDirty: true });
    } catch (error) {
      console.error("Error processing images:", error);
      toast({ title: "Image Processing Error", description: "Could not process the selected image(s). Please try again.", variant: "destructive" });
    } finally {
      setIsUploading(false);
    }
  };

  const handleImageChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    await processImageFiles(files);
    event.target.value = '';
  };

  const handleVideoFiles = async (files: File[]) => {
    const supportedTypes = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
    const supportedExtensions = /\.(mp4|webm|mov)$/i;
    const validFiles = files.filter((file) => supportedTypes.has(file.type) || (!file.type && supportedExtensions.test(file.name)));
    if (validFiles.length !== files.length) {
      toast({ title: 'Unsupported video format', description: 'Upload MP4, WebM or MOV videos.', variant: 'destructive' });
    }
    if (!validFiles.length) return;

    const existingCount = (form.getValues('videos') || []).length + uploadedVideoUrls.length;
    const slots = Math.max(0, 5 - existingCount);
    if (!slots) {
      toast({ title: 'Video limit reached', description: 'A listing can have up to five videos.', variant: 'destructive' });
      return;
    }
    const filesToUpload = validFiles.slice(0, slots);
    if (filesToUpload.length < validFiles.length) {
      toast({ title: 'Video limit', description: `Only ${slots} more video(s) can be added. The first ${slots} selected file(s) will be uploaded.` });
    }

    for (const file of filesToUpload) {
      if (file.size === 0 || file.size > 100 * 1024 * 1024) {
        toast({ title: 'Video size limit', description: `${file.name} must be 100 MB or smaller.`, variant: 'destructive' });
        continue;
      }
      setIsUploading(true);
      setVideoUploadProgress(0);
      try {
        const extension = file.name.match(/\.(mp4|webm|mov)$/i)?.[1]?.toLowerCase() || (file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4');
        const result = await upload(`property-videos/${crypto.randomUUID()}.${extension}`, file, {
          access: 'public',
          handleUploadUrl: '/api/property-videos/upload',
          contentType: file.type || (extension === 'webm' ? 'video/webm' : extension === 'mov' ? 'video/quicktime' : 'video/mp4'),
          multipart: file.size > 5 * 1024 * 1024,
          onUploadProgress: ({ percentage }) => setVideoUploadProgress(Math.round(percentage)),
        });
        setUploadedVideoUrls((current) => [...current, result.url].slice(0, 5));
      } catch (error) {
        console.error('Property video upload failed:', error);
        toast({ title: 'Video upload failed', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' });
      } finally {
        setIsUploading(false);
        setVideoUploadProgress(0);
      }
    }
  };

  const handleVideoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    await handleVideoFiles(Array.from(event.target.files || []));
    event.target.value = '';
  };

  const moveImage = (fromIndex: number, toIndex: number) => {
    const images = [...(form.getValues('images') || [])];
    if (toIndex < 0 || toIndex >= images.length || fromIndex === toIndex) return;
    const [moved] = images.splice(fromIndex, 1);
    images.splice(toIndex, 0, moved);
    form.setValue('images', images, { shouldValidate: true, shouldDirty: true });
  };

  const handleImageDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const files = Array.from(event.dataTransfer.files || []);
    if (files.length) {
      void processImageFiles(files);
      return;
    }
    const fromIndex = Number(event.dataTransfer.getData('text/plain'));
    const targetIndex = Number(event.currentTarget.dataset.imageIndex);
    if (Number.isInteger(fromIndex) && Number.isInteger(targetIndex) && event.dataTransfer.getData('application/x-nyumbafinder-image-order') === 'true') {
      moveImage(fromIndex, targetIndex);
    }
  };

  async function onSubmit(values: FormSchemaType, confirmDuplicateImages = false) {
    setIsLoading(true);

    try {
      const apiUrl = isEditMode && propertyIdToEdit
        ? `/api/properties/${propertyIdToEdit}`
        : '/api/properties';

      const formData = new FormData();
      formData.append('title', values.title);
      formData.append('description', values.description);
      formData.append('countyId', values.countyId);
      formData.append('location', values.location);
      formData.append('locationNodeId', values.locationNodeId);
      if (mapPosition) {
        formData.append('latitude', String(mapPosition.lat));
        formData.append('longitude', String(mapPosition.lng));
      }
      formData.append('locationSource', locationSource);
      formData.append('propertyCategory', values.propertyCategory);
      formData.append('propertyType', values.propertyType);
      formData.append('listingType', values.listingType);
      if (isEditMode) formData.append('availability', values.availability);
      formData.append('pricePeriod', values.listingType === 'FOR_SALE' ? 'ONE_TIME' : values.listingType === 'SHORT_STAY' ? 'NIGHT' : 'MONTH');
      formData.append('price', String(Number(values.price)));
      formData.append('bedrooms', String(Number(values.bedrooms)));
      formData.append('bathrooms', String(Number(values.bathrooms)));
      if (values.shortStayMinNights !== '' && values.shortStayMinNights !== undefined) formData.append('shortStayMinNights', String(Number(values.shortStayMinNights)));
      if (values.shortStayMaxNights !== '' && values.shortStayMaxNights !== undefined) formData.append('shortStayMaxNights', String(Number(values.shortStayMaxNights)));
      if (values.cleaningFee !== undefined && String(values.cleaningFee) !== '') formData.append('cleaningFee', String(Number(values.cleaningFee)));
      if (values.securityDeposit !== undefined && String(values.securityDeposit) !== '') formData.append('securityDeposit', String(Number(values.securityDeposit)));
      if (values.maxGuests !== '' && values.maxGuests !== undefined) formData.append('maxGuests', String(Number(values.maxGuests)));
      if (values.area !== undefined && values.area !== null && String(values.area) !== '') formData.append('area', String(Number(values.area)));
      formData.append('phoneNumber', values.phoneNumber || '');
      formData.append('partnerContactId', partnerMode === "existing" ? selectedPartnerContactId : "");
      formData.append('partnerMode', partnerMode);
      if (partnerMode === "new" || (partnerMode === "existing" && selectedPartnerContactId)) formData.append('partnerContact', JSON.stringify(partnerDetails));
      formData.append('amenities', JSON.stringify(values.amenities || []));
      formData.append('videos', JSON.stringify([...(values.videos || []), ...uploadedVideoUrls].slice(0, 5)));
      if (confirmDuplicateImages) formData.append('confirmDuplicateImages', 'true');

      const existingImages: string[] = [];
      const imageOrder: ({ type: 'existing'; url: string } | { type: 'upload'; index: number })[] = [];
      let uploadIndex = 0;
      for (const image of values.images || []) {
        if (image.startsWith('data:')) {
          const [meta, base64] = image.split(',');
          const mimeType = meta.match(/data:(.*?);base64/)?.[1] || 'image/jpeg';
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          formData.append('images', new File([bytes], `property-image-${Date.now()}-${uploadIndex}.jpg`, { type: mimeType }));
          imageOrder.push({ type: 'upload', index: uploadIndex });
          uploadIndex += 1;
        } else if (image) {
          existingImages.push(image);
          imageOrder.push({ type: 'existing', url: image });
        }
      }

      if (isEditMode) {
        formData.append('existingImages', JSON.stringify(existingImages));
        formData.append('imageOrder', JSON.stringify(imageOrder));
      }

      const response = await fetch(apiUrl, {
        method: isEditMode ? 'PUT' : 'POST',
        body: formData,
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: "An unknown error occurred with the server." }));
        if (response.status === 409 && Array.isArray(errorData.duplicateImages)) {
          setDuplicateImages(errorData.duplicateImages);
          toast({ title: 'Similar photos found', description: 'Review the matching listings before continuing.' });
          return;
        }
        throw new Error(errorData.message || `Server responded with ${response.status}`);
      }

      setDuplicateImages([]);
      const result = await response.json();
      if (!isEditMode) {
        trackGoogleAdsConversion(process.env.NEXT_PUBLIC_GOOGLE_ADS_PROPERTY_LISTING_LABEL);
      }
      toast({
        title: isEditMode ? "Property Updated!" : "Property Listed!",
        description: result.message || `Your property has been successfully ${isEditMode ? 'updated' : 'submitted'}.`,
      });

      const adminPromotionFlow = searchParamsHook.get('adminPromote') === '1';
      const savedPropertyId = isEditMode && propertyIdToEdit ? propertyIdToEdit : result.propertyId || '';
      router.push(adminPromotionFlow && savedPropertyId ? `/admin/promotions?property=${savedPropertyId}` : `/properties/${savedPropertyId}`);
      router.refresh();
    } catch (error) {
      console.error(`Failed to ${isEditMode ? 'update' : 'list'} property via API:`, error);
      toast({
        title: isEditMode ? "Update Failed" : "Listing Failed",
        description: error instanceof Error ? error.message : `Could not ${isEditMode ? 'update' : 'list'} your property. Please try again.`,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }

  // Show loading state specifically when fetching data for edit mode before form is dirty or submitted
  if (isEditMode && isLoading && !form.formState.isDirty && !form.formState.isSubmitted) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-3xl flex flex-col justify-center items-center min-h-[50vh]">
        <Home className="h-16 w-16 text-primary animate-pulse-slow" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fbfaf6]">
      <div className="container mx-auto max-w-4xl px-4 py-8 md:py-12">
        <div className="mb-8 max-w-2xl">
          <p className="mb-2 text-sm font-medium text-primary">NyumbaFinder</p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{pageTitle}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground md:text-base">Add the details tenants need to discover and compare your property. We’ll use the location you choose to make it easier to find in relevant searches.</p>
        </div>
        <Card className="overflow-hidden rounded-none border bg-background shadow-sm">
          <CardHeader className="border-b bg-background px-5 py-5 md:px-7">
            <CardTitle className="text-base font-semibold">Property information</CardTitle>
          </CardHeader>
          <CardContent className="px-5 py-6 md:px-7 md:py-8">
              <Form {...form}>
                <form onSubmit={form.handleSubmit(values => onSubmit(values))} className="space-y-6" suppressHydrationWarning>
                  <FormField
                    control={form.control}
                    name="title"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Property Title</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g., Modern 3 Bedroom Apartment in Kileleshwa" {...field} suppressHydrationWarning />
                        </FormControl>
                        <FormDescription>A catchy title for your listing.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                   <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Describe the property in detail..."
                            className="resize-y min-h-[100px]"
                            {...field}
                            suppressHydrationWarning
                          />
                        </FormControl>
                         <FormDescription>Highlight key features and selling points.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="rounded-none border bg-card p-5 shadow-sm md:p-6">
                    <div className="mb-5 flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-none bg-primary/10 text-primary"><MapPin className="h-5 w-5" /></div>
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight">Where is the property?</h2>
                        <p className="mt-1 text-sm text-muted-foreground">Choose the county, then select the town or city and enter the local area.</p>
                      </div>
                    </div>

                    <div className="space-y-5">
                      <FormField control={form.control} name="countyId" render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-foreground">County <span className="text-primary">*</span></FormLabel>
                          <select
                            value={field.value}
                            disabled={countiesLoading || !!countiesError}
                            onChange={(event) => {
                              const value = event.target.value;
                              field.onChange(value);
                              setSelectedTownId("");
                              setTowns([]);
                              form.setValue('location', '', { shouldValidate: true, shouldDirty: true });
                              form.setValue('locationNodeId', '', { shouldValidate: true, shouldDirty: true });
                              setMapPosition(null);
                            }}
                            className="flex h-11 w-full rounded-none border bg-background px-3 text-sm outline-none transition focus:ring-2 focus:ring-primary/20"
                          >
                            <option value="">{countiesLoading ? 'Loading counties...' : countiesError ? 'Unable to load counties' : 'Select a county'}</option>
                            {counties.map((county) => <option key={county.id} value={county.id}>{county.name}</option>)}
                          </select>
                          {countiesError && <p className="text-xs text-destructive">{countiesError}</p>}
                          {!countiesLoading && !countiesError && counties.length === 0 && <p className="text-xs text-destructive">No counties were returned by the server.</p>}
                          <FormMessage />
                        </FormItem>
                      )} />

                      <div className="grid gap-5 md:grid-cols-2">
                        <div className="space-y-2">
                          <FormLabel>Town / City <span className="text-primary">*</span></FormLabel>
                          <select
                            value={selectedTownId}
                            disabled={!watchedCountyId || townsLoading}
                            onChange={(event) => {
                              const townId = event.target.value;
                              const town = towns.find((item) => item.id === townId);
                              setSelectedTownId(townId);
                              form.setValue('locationNodeId', townId, { shouldValidate: true, shouldDirty: true });
                              // Town / City and Area / Estate are separate fields.
                              // Selecting a town must never copy the town name into the area field.
                              form.setValue('location', '', { shouldValidate: true, shouldDirty: true });
                              setMapPosition(town?.latitude != null && town?.longitude != null ? { lat: town.latitude, lng: town.longitude } : null);
                              setLocationSource("USER_SELECTED");
                            }}
                            className="flex h-11 w-full rounded-none border bg-background px-3 text-sm outline-none transition focus:ring-2 focus:ring-primary/20"
                          >
                            <option value="">{!watchedCountyId ? 'Select county first' : townsLoading ? 'Loading towns and cities...' : towns.length ? 'Select a town or city' : 'No towns or cities available'}</option>
                            {towns.map((town) => (
                              <option key={town.id} value={town.id}>{town.name}</option>
                            ))}
                          </select>
                          <p className="text-xs text-muted-foreground">Choose the town or city where the property is located.</p>
                          {form.formState.errors.locationNodeId && (
                            <p className="text-xs text-primary">
                              {form.formState.errors.locationNodeId.message}
                            </p>
                          )}
                        </div>

                        <FormField control={form.control} name="location" render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-foreground">Area / Estate / Neighborhood <span className="text-primary">*</span></FormLabel>
                            <FormControl>
                              <Input
                                list="property-area-suggestions"
                                placeholder={areasLoading ? "Loading area suggestions..." : "e.g., Kilimani, Kapsoya, Milimani"}
                                value={field.value}
                                disabled={!selectedTownId}
                                onChange={(event) => field.onChange(event.target.value)}
                              />
                            </FormControl>
                            {areas.length > 0 && (
                              <datalist id="property-area-suggestions">
                                {areas.map((area) => <option key={area.id} value={area.name} />)}
                              </datalist>
                            )}
                            <FormDescription>
                              Enter the local area tenants would normally use when describing the property. If it is not in our verified suggestions, it will be flagged for admin verification — your listing can still go live.
                            </FormDescription>
                            {form.formState.errors.location?.message && (
                              <p className="text-xs text-primary">
                                {form.formState.errors.location.message}
                              </p>
                            )}
                          </FormItem>
                        )} />
                      </div>

                      <div className="rounded-none border bg-[#fbfaf6] p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex gap-3">
                            <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-none bg-background text-primary shadow-sm">
                              <Navigation className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="text-sm font-medium">Property map location <span className="font-normal text-muted-foreground">(Optional)</span></p>
                              <p className="mt-1 text-xs leading-5 text-muted-foreground">Place the pin where the property is located. You can use your current location or move the pin manually. The map location helps tenants find the property in the right area.</p>
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0 rounded-none"
                            onClick={() => {
                              if (!navigator.geolocation) {
                                toast({ title: "Location unavailable", description: "Your browser does not support location access.", variant: "destructive" });
                                return;
                              }
                              navigator.geolocation.getCurrentPosition(
                                (position) => {
                                  setMapPosition({ lat: position.coords.latitude, lng: position.coords.longitude });
                                  setLocationSource("BROWSER_GEOLOCATION");
                                },
                                () => toast({ title: "Location not available", description: "Allow location access or continue using the selected area.", variant: "destructive" }),
                                { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
                              );
                            }}
                          >
                            Use my location
                          </Button>
                        </div>

                        <div className="mt-4">
                          <InteractiveLocationMap
                            value={mapPosition}
                            onChange={(position) => {
                              setMapPosition(position);
                              setLocationSource("USER_SELECTED");
                            }}
                            heightClassName="h-64 md:h-72"
                          />
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                          <span>{mapPosition ? "Location pin selected. Drag the pin to adjust it." : "Set the property location by dragging the pin or tapping the map."}</span>
                          {mapPosition && (
                            <button type="button" className="shrink-0 hover:text-foreground" onClick={() => setMapPosition(null)}>
                              Remove pin
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>


                  <FormField
                    control={form.control}
                    name="listingType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Listing Type</FormLabel>
                        <FormControl>
                          <select {...field} className="h-11 w-full rounded-none border bg-background px-3 text-sm">
                            <option value="FOR_RENT">For Rent</option>
                            <option value="FOR_SALE">For Sale</option>
                            <option value="SHORT_STAY">Short Stay</option>
                          </select>
                        </FormControl>
                        <FormDescription>
                          Choose whether you are renting, selling, or offering the property for short stays.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {isEditMode && <FormField
                    control={form.control}
                    name="availability"
                    render={({ field }) => (
                      <FormItem className="rounded-none border border-[#d9ded4] bg-white p-4">
                        <FormLabel>Listing availability</FormLabel>
                        <FormControl>
                          <select {...field} className="h-11 w-full rounded-none border bg-background px-3 text-sm">
                            <option value="AVAILABLE">Available</option>
                            <option value="UNAVAILABLE">Unavailable</option>
                            <option value="SOLD">Sold</option>
                          </select>
                        </FormControl>
                        <FormDescription>Update this when the property is rented, no longer available, or sold. Visitors will see a clear status label on the listing.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />}

                  <FormField
                    control={form.control}
                    name="propertyCategory"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Property category</FormLabel>
                        <FormControl>
                          <select {...field} onChange={(event) => {
                            const category = event.target.value as "RESIDENTIAL" | "COMMERCIAL" | "LAND";
                            field.onChange(category);
                            const firstType = category === "RESIDENTIAL" ? "Apartment" : category === "COMMERCIAL" ? "Office Space" : "Land";
                            form.setValue("propertyType", firstType, { shouldValidate: true });
                            if (category === "LAND") {
                              form.setValue("bedrooms", 0, { shouldValidate: true });
                              form.setValue("bathrooms", 0, { shouldValidate: true });
                            } else if (watchedPropertyCategory !== "RESIDENTIAL") {
                              form.setValue("bedrooms", "" as unknown as number, { shouldValidate: true });
                              form.setValue("bathrooms", "" as unknown as number, { shouldValidate: true });
                            }
                          }} className="h-11 w-full border border-[#d9ded4] bg-white px-3 text-sm outline-none focus:border-[#244c2c]">
                            <option value="RESIDENTIAL">Residential</option>
                            <option value="COMMERCIAL">Commercial</option>
                            <option value="LAND">Land</option>
                          </select>
                        </FormControl>
                        <FormDescription>Choose the category that best describes this listing.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="propertyType"
                    render={({ field }) => {
                      const options = watchedPropertyCategory === "COMMERCIAL"
                        ? ["Office Space", "Retail Shop", "Showroom", "Warehouse", "Industrial Space", "Co-working Space", "Business Premises"]
                        : watchedPropertyCategory === "LAND"
                          ? ["Land"]
                          : ["Apartment", "Bedsitter", "Single Room", "Maisonette", "Townhouse", "Bungalow", "Villa", "House", "Shared accommodation"];
                      return <FormItem>
                        <FormLabel>Property type</FormLabel>
                        <FormControl>
                          <select {...field} onChange={(event) => {
                            const nextType = event.target.value;
                            field.onChange(nextType);
                            if (nextType === "Land") {
                              form.setValue("bedrooms", 0, { shouldValidate: true });
                              form.setValue("bathrooms", 0, { shouldValidate: true });
                            } else if (field.value === "Land") {
                              form.setValue("bedrooms", "" as unknown as number, { shouldValidate: true });
                              form.setValue("bathrooms", "" as unknown as number, { shouldValidate: true });
                            }
                          }} className="h-11 w-full border border-[#d9ded4] bg-white px-3 text-sm outline-none focus:border-[#244c2c]">
                            {options.map((type) => <option key={type} value={type}>{type}</option>)}
                          </select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>;
                    }}
                  />

                  <FormField
                    control={form.control}
                    name="phoneNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone Number <span className="text-muted-foreground">(Optional)</span></FormLabel>
                        <FormControl>
                          <Input type="tel" placeholder="e.g., 0712345678 or +254712345678" {...field} value={field.value ?? ""} suppressHydrationWarning />
                        </FormControl>
                        <FormDescription>Contact phone number for interested parties.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {canManagePartnerContacts && (
                    <section className="relative overflow-hidden rounded-2xl border-2 border-[#b38b43] bg-gradient-to-br from-[#fff8e8] via-[#fffdf7] to-[#f1e7d2] p-5 shadow-[0_12px_35px_rgba(91,65,25,0.13)] md:p-7">
                      <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#d9b96e] via-[#a87c32] to-[#725020]" />
                      <h2 className="text-lg font-semibold text-[#382b18]">Property partner details <span className="text-xs uppercase tracking-widest text-[#76551e]">Optional · Internal</span></h2>
                      <p className="mt-2 text-sm leading-6 text-[#6b5b42]">Private to Nyumba-Finder and never shown on public listings.</p>
                      <div className="mt-5 grid gap-3 sm:grid-cols-3">
                        <button type="button" onClick={() => { setPartnerMode("none"); setSelectedPartnerContactId(""); }} className="rounded-xl border border-[#d9c9a9] bg-white p-3 text-left text-sm text-[#44351e]">No partner<span className="block text-xs">Leave blank</span></button>
                        <button type="button" onClick={() => setPartnerMode("existing")} className="rounded-xl border border-[#d9c9a9] bg-white p-3 text-left text-sm text-[#44351e]">Use existing<span className="block text-xs">Reuse or update</span></button>
                        <button type="button" onClick={() => { setPartnerMode("new"); setSelectedPartnerContactId(""); setPartnerDetails({ companyName: "", contactName: "", phone: "", whatsapp: "", email: "" }); }} className="rounded-xl border border-[#d9c9a9] bg-white p-3 text-left text-sm text-[#44351e]">Add new contact<span className="block text-xs">Enter details here</span></button>
                      </div>
                      {partnerMode === "existing" && <div className="mt-4"><label className="mb-2 block text-sm font-medium text-[#44351e]">Saved partner contact</label><select value={selectedPartnerContactId} onChange={(event) => { const id = event.target.value; setSelectedPartnerContactId(id); const contact = partnerContacts.find((item) => item.id === id); if (contact) setPartnerDetails({ companyName: contact.companyName || "", contactName: contact.contactName || "", phone: contact.phone || "", whatsapp: contact.whatsapp || "", email: contact.email || "" }); }} className="h-11 w-full rounded-lg border border-[#d4c29d] bg-white px-3 text-sm"><option value="">Choose a contact</option>{partnerContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.companyName}{contact.contactName ? " — " + contact.contactName : ""}</option>)}</select>{partnerContacts.length === 0 && <p className="mt-2 text-sm text-[#796342]">No saved contacts yet. Choose Add new contact to create one here.</p>}</div>}
                      {(partnerMode === "new" || (partnerMode === "existing" && selectedPartnerContactId)) && <div className="mt-4 grid gap-4 rounded-xl border border-[#d8c49a] bg-white/90 p-4 sm:grid-cols-2">{([{key:"companyName",label:"Agency / company name",required:true},{key:"contactName",label:"Contact person",required:false},{key:"phone",label:"Phone number",required:false},{key:"whatsapp",label:"WhatsApp number",required:false},{key:"email",label:"Email address",required:false}] as const).map((field) => <label key={field.key} className="block space-y-1.5 text-sm font-medium text-[#44351e]">{field.label}{field.required && " *"}<input required={!!field.required} type={field.key === "email" ? "email" : "text"} value={partnerDetails[field.key]} onChange={(event) => setPartnerDetails((current) => ({ ...current, [field.key]: event.target.value }))} className="h-11 w-full rounded-lg border border-[#d4c29d] bg-white px-3 text-sm" /></label>)}</div>}
                      <p className="mt-4 rounded-lg border border-[#c7b07f]/60 bg-[#f7edd7]/80 px-3 py-2.5 text-xs leading-5 text-[#6d5937]">🔒 Private internal information — never shown to tenants.</p>
                    </section>
                  )}
                   <div className={`grid grid-cols-1 gap-4 ${watchedPropertyType === "Land" || watchedPropertyCategory === "COMMERCIAL" ? "md:grid-cols-2" : "md:grid-cols-3"}`}>
                       <FormField
                        control={form.control}
                        name="price"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>{watchedListingType === 'FOR_SALE' ? 'Sale Price (KES)' : watchedListingType === 'SHORT_STAY' ? 'Nightly Price (KES)' : 'Monthly Rent (KES)'}</FormLabel>
                            <FormControl>
                              <Input type="number" placeholder={watchedListingType === 'FOR_SALE' ? 'e.g., 15000000' : watchedListingType === 'SHORT_STAY' ? 'e.g., 5000' : 'e.g., 50000'} {...field} value={field.value ?? ""} suppressHydrationWarning />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                       {watchedPropertyCategory === "RESIDENTIAL" && watchedPropertyType !== "Land" && <FormField
                        control={form.control}
                        name="bedrooms"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Bedrooms</FormLabel>
                            <FormControl>
                              <Input type="number" placeholder="e.g., 2 (0 for Studio)" {...field} min="0" value={field.value ?? ""} suppressHydrationWarning/>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />}
                       {watchedPropertyType !== "Land" && <FormField
                        control={form.control}
                        name="bathrooms"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Bathrooms</FormLabel>
                            <FormControl>
                              <Input type="number" placeholder="e.g., 1" {...field} min="1" value={field.value ?? ""} suppressHydrationWarning/>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />}
                   </div>

                   {watchedListingType === 'SHORT_STAY' && (
                    <div className="rounded-none border bg-card p-5 shadow-sm md:p-6">
                      <h2 className="text-base font-semibold">Short-stay details</h2>
                      <p className="mt-1 text-sm text-muted-foreground">Optional details for furnished, holiday, serviced, or Airbnb-style stays.</p>
                      <div className="mt-5 grid gap-4 md:grid-cols-3">
                        <FormField control={form.control} name="shortStayMinNights" render={({ field }) => (
                          <FormItem><FormLabel>Minimum nights</FormLabel><FormControl><Input type="number" min="1" placeholder="e.g., 1" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="shortStayMaxNights" render={({ field }) => (
                          <FormItem><FormLabel>Maximum nights <span className="text-muted-foreground">(Optional)</span></FormLabel><FormControl><Input type="number" min="1" placeholder="e.g., 30" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="maxGuests" render={({ field }) => (
                          <FormItem><FormLabel>Maximum guests <span className="text-muted-foreground">(Optional)</span></FormLabel><FormControl><Input type="number" min="1" placeholder="e.g., 4" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="cleaningFee" render={({ field }) => (
                          <FormItem><FormLabel>Cleaning fee (KES) <span className="text-muted-foreground">(Optional)</span></FormLabel><FormControl><Input type="number" min="0" placeholder="e.g., 1000" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="securityDeposit" render={({ field }) => (
                          <FormItem><FormLabel>Security deposit (KES) <span className="text-muted-foreground">(Optional)</span></FormLabel><FormControl><Input type="number" min="0" placeholder="e.g., 5000" {...field} value={field.value ?? ""} /></FormControl><FormMessage /></FormItem>
                        )} />
                      </div>
                    </div>
                  )}

                  <FormField
                    control={form.control}
                    name="area"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{watchedPropertyCategory === "LAND" ? "Land size (Square Meters)" : watchedPropertyCategory === "COMMERCIAL" ? "Floor area (Square Meters)" : "Area (Square Meters)"} <span className="text-muted-foreground">(Optional)</span></FormLabel>
                        <FormControl>
                           <Input type="number" placeholder="e.g., 100" {...field} value={field.value ?? ""} suppressHydrationWarning />
                        </FormControl>
                        <FormDescription>Enter the size of the property.</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                   <FormField
                      control={form.control}
                      name="amenities"
                      render={() => (
                        <FormItem>
                          <div className="mb-4">
                            <FormLabel className="text-base">Amenities</FormLabel>
                            <FormDescription>Select available amenities or add a feature that is not listed.</FormDescription>
                          </div>
                          <div className="mb-4 flex gap-2">
                            <Input value={customAmenity} onChange={(event) => setCustomAmenity(event.target.value)} placeholder="Add another amenity" maxLength={60} />
                            <Button type="button" variant="outline" onClick={() => {
                              const value = customAmenity.trim();
                              if (value && !selectedAmenities.some((item) => item.toLowerCase() === value.toLowerCase())) {
                                form.setValue('amenities', [...selectedAmenities, value], { shouldDirty: true, shouldValidate: true });
                              }
                              setCustomAmenity("");
                            }}>Add</Button>
                          </div>
                          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                          {amenitiesList.map((item) => (
                            <FormField
                              key={item}
                              control={form.control}
                              name="amenities"
                              render={({ field }) => {
                                return (
                                  <FormItem
                                    key={item}
                                    className="flex flex-row items-start space-x-3 space-y-0"
                                  >
                                    <FormControl>
                                      <Checkbox
                                        checked={field.value?.includes(item)}
                                        onCheckedChange={(checked) => {
                                          return checked
                                            ? field.onChange([...(field.value || []), item])
                                            : field.onChange(
                                                field.value?.filter(
                                                  (value) => value !== item
                                                )
                                              )
                                        }}
                                        suppressHydrationWarning
                                      />
                                    </FormControl>
                                    <FormLabel className="font-normal">
                                      {item}
                                    </FormLabel>
                                  </FormItem>
                                )
                              }}
                            />
                          ))}
                          </div>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                        control={form.control}
                        name="images"
                        render={() => (
                          <FormItem>
                            <FormLabel>Property Images</FormLabel>
                            <FormControl>
                              <div
                                tabIndex={0}
                                onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }}
                                onDrop={(event) => { event.preventDefault(); void processImageFiles(Array.from(event.dataTransfer.files || [])); }}
                                onPaste={(event) => {
                                  const pastedFiles = Array.from(event.clipboardData.items)
                                    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
                                    .map((item) => item.getAsFile())
                                    .filter((file): file is File => Boolean(file));
                                  if (pastedFiles.length) {
                                    event.preventDefault();
                                    void processImageFiles(pastedFiles);
                                  }
                                }}
                                className="rounded-xl border-2 border-dashed border-muted-foreground/30 bg-muted/20 p-6 text-center outline-none transition-colors focus:border-primary hover:border-primary/60"
                              >
                                <div className="mx-auto flex max-w-xl flex-col items-center gap-2">
                                  <div className="rounded-full bg-primary/10 p-3 text-primary"><Home className="h-6 w-6" /></div>
                                  <p className="font-medium">Drop property photos here</p>
                                  <p className="text-sm text-muted-foreground">Or paste a copied image here with Ctrl+V / ⌘V</p>
                                  <p className="text-xs text-muted-foreground">Up to 10 photos · JPG, PNG, WebP and other image formats</p>
                                  <Input
                                    type="file"
                                    multiple
                                    accept="image/*"
                                    onChange={handleImageChange}
                                    disabled={isUploading || (watchedImages && watchedImages.length >= 10)}
                                    className="mt-2 max-w-xs"
                                    suppressHydrationWarning
                                  />
                                </div>
                              </div>
                            </FormControl>
                            <FormDescription>
                              Photos are resized and compressed without cropping. Drag thumbnails below to reorder them; the first photo is the main image.
                              {watchedImages && watchedImages.length >= 10 && " Maximum images reached."}
                            </FormDescription>
                            <FormMessage />
                             {isUploading && (
                                <div className="flex items-center text-sm text-muted-foreground">
                                 <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  Processing images...
                                </div>
                            )}
                          </FormItem>
                        )}
                      />

                    {watchedImages && watchedImages.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <p className="text-sm font-medium">Property Images ({watchedImages.length} selected):</p>
                          <Button variant="outline" size="sm" type="button" onClick={() => form.setValue('images', [], { shouldValidate: true, shouldDirty: true })}>
                            <Trash2 className="mr-2 h-4 w-4" /> Clear All Images
                          </Button>
                        </div>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                          {watchedImages.map((uri, index) => (
                            <div
                              key={uri + index}
                              draggable
                              data-image-index={index}
                              onDragStart={(event) => {
                                event.dataTransfer.setData('text/plain', String(index));
                                event.dataTransfer.setData('application/x-nyumbafinder-image-order', 'true');
                                event.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                              onDrop={handleImageDrop}
                              className="relative cursor-grab overflow-hidden rounded-lg border bg-background shadow-sm active:cursor-grabbing"
                              aria-label={`Photo ${index + 1}; drag to reorder`}
                            >
                              <PropertyImage
                                src={uri}
                                alt={`Property photo ${index + 1}`}
                                sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                                minHeightClassName="min-h-[150px]"
                                maxHeightClassName="max-h-[240px]"
                              />
                              {index === 0 && (
                                <span className="absolute left-2 top-2 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow">
                                  Main photo
                                </span>
                              )}
                              <Button
                                type="button"
                                variant="destructive"
                                size="icon"
                                className="absolute right-2 top-2 h-8 w-8"
                                onClick={() => {
                                  const nextImages = (form.getValues('images') || []).filter((_, imageIndex) => imageIndex !== index);
                                  form.setValue('images', nextImages, { shouldValidate: true, shouldDirty: true });
                                }}
                                aria-label={`Remove photo ${index + 1}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                              {index !== 0 && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  className="absolute bottom-2 left-2 right-2 h-8 text-xs"
                                  onClick={() => moveImage(index, 0)}
                                >
                                  Set as main
                                </Button>
                              )}
                              <div className="absolute bottom-2 right-2 rounded-full bg-black/70 px-2 py-1 text-xs text-white">{index + 1}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}


                    <FormField
                      control={form.control}
                      name="videos"
                      render={({ field }) => (
                        <FormItem className="rounded-none border bg-background p-4">
                          <FormLabel className="flex items-center gap-2"><Video className="h-4 w-4 text-primary" />Property videos (optional)</FormLabel>
                          <FormControl>
                            <Textarea
                              value={(field.value || []).join("\n")}
                              onChange={(event) => field.onChange(event.target.value.split(/\r?\n/).map((url) => url.trim()).filter(Boolean))}
                              rows={3}
                              placeholder={"Paste one video link per line\nYouTube, Vimeo, or a direct MP4/WebM link"}
                            />
                          </FormControl>
                          <FormDescription>Paste YouTube, Vimeo or another video link. Uploaded MP4, WebM and MOV clips play on the listing too. Up to five videos total.</FormDescription>
                          <FormMessage />
                          <div className="mt-4 rounded-xl border border-dashed border-muted-foreground/30 bg-muted/20 p-4">
                            <label className="block text-sm font-semibold">Upload a property video</label>
                            <p className="mt-1 text-xs text-muted-foreground">MP4, WebM or MOV · up to 100 MB each · up to five videos total.</p>
                            <Input type="file" multiple accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" onChange={handleVideoChange} disabled={isUploading || (watchedVideos || []).length + uploadedVideoUrls.length >= 5} className="mt-3 max-w-md" />
                            {isUploading && <div className="mt-3" role="status"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Uploading video…</span><span>{videoUploadProgress}%</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${videoUploadProgress}%` }} /></div></div>}
                            {uploadedVideoUrls.length > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2">{uploadedVideoUrls.map((url, index) => <div key={url} className="overflow-hidden rounded-lg border bg-background"><video src={url} controls playsInline preload="metadata" className="aspect-video w-full bg-black" aria-label={`Uploaded property video ${index + 1}`} /><div className="flex items-center justify-between gap-2 p-2"><span className="truncate text-xs text-muted-foreground">Uploaded video {index + 1}</span><button type="button" onClick={() => setUploadedVideoUrls((current) => current.filter((item) => item !== url))} className="shrink-0 rounded-md border px-2.5 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/5">Remove</button></div></div>)}</div>}
                          </div>
                        </FormItem>
                      )}
                    />

                  <div className="mb-5 rounded-none border border-primary/15 bg-gradient-to-br from-primary/[0.05] via-background to-accent/[0.06] p-5">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-primary/10 text-primary"><Sparkles className="h-4 w-4" /></div>
                      <div>
                        <p className="text-sm font-semibold">Want more visibility?</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">Once your listing is active, you can request Sponsored placement to give it additional visibility in relevant searches.</p>
                        <a href={propertyIdToEdit ? '/promote?property=' + propertyIdToEdit : '/promote'} className="mt-3 inline-flex text-sm font-semibold text-primary underline-offset-4 hover:underline">View sponsored placement options</a>
                      </div>
                    </div>
                  </div>

                  {duplicateImages.length > 0 && <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Some photos look similar to listings already in Nyumba-Finder.</p><ul className="mt-2 space-y-1 text-xs">{duplicateImages.map(candidate => <li key={candidate.kind + candidate.id}>{candidate.title} · {candidate.location || 'Location not listed'} · {candidate.similarity}% similar · {candidate.kind === 'PENDING_IMPORT' ? 'pending import' : candidate.status.toLowerCase()}</li>)}</ul><div className="mt-3 flex flex-wrap gap-2"><Button type="button" disabled={isLoading || isUploading} onClick={() => form.handleSubmit(values => onSubmit(values, true))()}>{isLoading ? 'Checking photos…' : 'Continue after review'}</Button><Button type="button" variant="outline" onClick={() => setDuplicateImages([])}>Review and change photos</Button></div><p className="mt-2 text-xs">Your listing will still follow the usual review and publication rules.</p></div>}
                  <Button type="submit" className="w-full" disabled={isLoading || isUploading || duplicateImages.length > 0}>
                    {isLoading ? (
                        <>
                         <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                         {isEditMode ? 'Updating Property...' : 'Listing Property...'}
                        </>
                    ) : (
                       isEditMode ? 'Update Property' : 'List Property'
                    )}
                  </Button>
                </form>
              </Form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
