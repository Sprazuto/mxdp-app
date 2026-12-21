# Project Progress Log

## [Unreleased] - Initial Setup
- Initialized documentation and architecture specifications.

## 2026-10-23: Infrastructure & Configuration Complete

### Completed Tasks
- ✅ Initialized Next.js 14 (App Router) with TypeScript & Tailwind CSS
- ✅ Installed and configured Shadcn UI (`components.json` created)
- ✅ Installed core dependencies:
  - `@sanity/client`, `@sanity/image-url`, `next-sanity` (Sanity CMS)
  - `@supabase/supabase-js`, `@supabase/ssr` (Supabase Auth & Database)
  - `resend` (Email API)
  - `lucide-react` (Icons)
  - `clsx`, `tailwind-merge` (Utility functions)
  - `zod` (Validation)
- ✅ Created Sanity client in `src/lib/sanity/client.ts` with preview support
- ✅ Created Sanity config in `src/lib/sanity/config.ts`
- ✅ Created Sanity GROQ queries in `src/lib/sanity/queries.ts`
- ✅ Created Supabase client in `src/lib/supabase/client.ts` (browser & server)
- ✅ Created TypeScript types in `src/types/index.ts`
- ✅ Created `.env.local.example` with all required environment variables
- ✅ Created folder structure:
  - `src/lib/sanity/`
  - `src/lib/supabase/`
  - `src/types/`
  - `src/components/ui/`
  - `src/app/(public)/`
  - `src/app/(dashboard)/`
  - `src/app/api/`

### Files Created
- `.env.local.example`
- `src/lib/sanity/client.ts`
- `src/lib/sanity/config.ts`
- `src/lib/sanity/queries.ts`
- `src/lib/sanity/index.ts`
- `src/lib/supabase/client.ts`
- `src/lib/supabase/index.ts`
- `src/lib/utils.ts` (updated with clsx + tailwind-merge)
- `src/lib/index.ts`
- `src/types/index.ts`

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes
- ✅ Next.js 16.4.3 with Turbopack compiles without errors

## 2026-10-23: CMS Schemas & UI Components Complete

### Completed Tasks
- ✅ Defined Sanity.io schemas:
  - `sanity/schemas/siteSettings.ts` — site name, description, logo, favicon, contact info, social media, SEO settings
  - `sanity/schemas/program.ts` — title, slug, description, thumbnail, duration, age group, features, active flag, order
  - `sanity/schemas/facility.ts` — name, slug, description, thumbnail, gallery, features, CCTV flag, order
  - `sanity/schemas/teacher.ts` — name, slug, role, bio, photo, education, experience, specialties, social media, order
  - `sanity/schemas/index.ts` — barrel export with `schemaTypes` array
- ✅ Built UI components:
  - `src/components/Navbar.tsx` — glassmorphism navbar with mobile drawer (Sheet), dropdown navigation, primary/secondary CTAs
  - `src/components/Footer.tsx` — multi-column footer with links, social icons, contact info, dynamic copyright year
  - `src/components/HeroSection.tsx` — hero with gradient background, animated badge, CTA buttons, stat cards
- ✅ Updated `src/app/layout.tsx` — Indonesian locale, metadata (Open Graph, Twitter), Navbar + Footer integration
- ✅ Updated `src/app/page.tsx` — home page with HeroSection, features grid, CTA section

### Files Created
- `sanity/schemas/siteSettings.ts`
- `sanity/schemas/program.ts`
- `sanity/schemas/facility.ts`
- `sanity/schemas/teacher.ts`
- `sanity/schemas/index.ts`
- `src/components/Navbar.tsx`
- `src/components/Footer.tsx`
- `src/components/HeroSection.tsx`

### Files Modified
- `src/app/layout.tsx` — layout with components, Indonesian metadata
- `src/app/page.tsx` — home page with HeroSection
- `tsconfig.json` — excluded `sanity/` folder from TS check
- `TODOS.md` — marked CMS Schema & Dynamic Content complete, marked Navbar & Hero complete

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes
- ✅ Next.js 16.4.3 with Turbopack compiles without errors

## 2026-10-23: Educational Programs, Facilities & Teachers Sections Complete

### Completed Tasks
- ✅ **ProgramsSection** (`src/components/sections/ProgramsSection.tsx`):
  - Card grid layout with rounded-3xl, Soft Teal/Mint, Coral/Orange Pastel, Pastel Yellow color schemes
  - Age group badge, duration badge, feature list with colored bullets
  - Optimized thumbnail images via Sanity Image URL (`next/image` with fill, sizes)
  - "Lihat Detail" CTA button with hover animations
  - Fallback static data (Toddler, Playgroup, TK A, TK B) when Sanity CMS not configured
  - "Lihat Semua Program" link to `/program`

- ✅ **FacilitiesSection** (`src/components/sections/FacilitiesSection.tsx`):
  - Two-part section: Facilities Grid + Safety Features Grid
  - Facilities cards with thumbnail, CCTV badge, feature checkmarks, mini gallery carousel
  - 6 facility cards with distinct color schemes (Blue, Purple, Emerald, Amber, Pink, Orange)
  - Safety features section with gradient background (Red → Emerald) and 4 safety pillars
  - Fallback data for 6 facilities (Smart Classroom, STEAM Lab, Safe Play Area, Library, Music Room, Clinic)
  - "Lihat Semua Fasilitas" link to `/fasilitas`

- ✅ **TeachersSection** (`src/components/sections/TeachersSection.tsx`):
  - Teacher profile cards with avatar photos, name, role, specialties as chips
  - Education & experience badges with icons
  - Social media links (Globe for LinkedIn, MessageSquare for Instagram) on hover
  - 6 distinct color schemes for card accents
  - Fallback data for 6 teachers (Principal, TK A, TK B, Counselor, PE/Arts, Playgroup)
  - "Kenal Tim Kami" link to `/guru`

- ✅ **Home Page Integration** (`src/app/page.tsx`):
  - Converted to async Server Component
  - Sequential composition: HeroSection → ProgramsSection → FacilitiesSection → TeachersSection → CTA
  - All sections use RSC async data fetching with graceful fallbacks

- ✅ **Sanity Client Resilience**:
  - `src/lib/sanity/client.ts` now checks for valid config before creating client
  - `src/lib/sanity/queries.ts` returns empty arrays when Sanity not configured
  - `urlFor` helper returns null gracefully, components handle null with fallback UI

### Files Created
- `src/components/sections/ProgramsSection.tsx`
- `src/components/sections/FacilitiesSection.tsx`
- `src/components/sections/TeachersSection.tsx`

### Files Modified
- `src/app/page.tsx` — async home page with 3 new sections
- `src/lib/sanity/client.ts` — conditional client creation, `isSanityConfigured()`, safe `urlFor`
- `src/lib/sanity/queries.ts` — null-safe queries with fallback to empty arrays
- `TODOS.md` — marked Programs Grid, Facilities, Teachers sections complete

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes (strict mode, no `any`)
- ✅ Next.js 16.4.3 with Turbopack compiles without errors
- ✅ Static page generation works with fallback data

## 2026-10-23: Contact Form & Campus Map Integration Complete

### Completed Tasks
- ✅ **ContactSection** (`src/components/sections/ContactSection.tsx`):
  - Interactive form with fields: Parent Name, Child Name, Child Age, WhatsApp, Email (optional), Preferred Visit Date, Notes
  - React Hook Form + Zod validation (client & server-side)
  - Loading spinner, success message, error state with animated transitions
  - Floating WhatsApp CTA button with pre-filled message
  - Contact info cards (WhatsApp, Phone, Email) with icons
  - Integrated Campus Map below contact info

- ✅ **API Route** (`src/app/api/contact/route.ts`):
  - Zod validation on server-side
  - Supabase database insertion to `inquiries` table
  - Resend email notifications:
    - Admin notification with full inquiry details
    - Parent confirmation email with visit details
  - Graceful handling when Resend API key not configured (build-time safe)

- ✅ **CampusMap** (`src/components/ui/CampusMap.tsx` + `CampusMapInner.tsx`):
  - Leaflet + OpenStreetMap integration (100% free tier)
  - Dynamic import with `ssr: false` to avoid SSR issues
  - Custom marker with popup showing campus name & address
  - "Buka di Google Maps" button (ExternalLink)
  - "Lokasi Saya" button (Navigation)
  - Bottom address card with MapPin icon
  - Loading skeleton while map initializes
  - Error fallback with reload button

- ✅ **Home Page Integration** (`src/app/page.tsx`):
  - Added ContactSection before final CTA section
  - Full page composition: Hero → Programs → Facilities → Teachers → Contact → CTA

- ✅ **New Dependencies**:
  - `react-hook-form`, `@hookform/resolvers` for form handling
  - `leaflet`, `react-leaflet`, `@types/leaflet` for map

- ✅ **Validation Schema** (`src/lib/validations/contact.ts`):
  - Zod schema with proper type inference
  - All fields validated with Indonesian error messages

### Files Created
- `src/components/sections/ContactSection.tsx`
- `src/components/ui/CampusMap.tsx`
- `src/components/ui/CampusMapInner.tsx`
- `src/app/api/contact/route.ts`
- `src/lib/validations/contact.ts`

### Files Modified
- `src/app/page.tsx` — added ContactSection import and usage
- `TODOS.md` — marked Contact Form and Leaflet Map complete

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes (strict mode, no `any`)
- ✅ Next.js 16.4.3 with Turbopack compiles without errors
- ✅ Static page generation works with dynamic API route
- ✅ No `new Date()` in client components during prerender
- ✅ Resend client created lazily to avoid build-time errors

## 2026-10-23: SEO & Performance Optimization Complete

### Completed Tasks
- ✅ **Dynamic Metadata & OpenGraph** (`src/app/layout.tsx`):
  - `metadataBase` set to `https://mxdp.id` for absolute URL resolution
  - Complete title template: `%s | MXDP`
  - Comprehensive description with keywords (pendidikan, sekolah, TK, PAUD, playgroup, toddler)
  - Full OpenGraph tags: og:title, og:description, og:image (1200x630), og:url, og:type, og:siteName, og:locale
  - Twitter Card: summary_large_image with creator handle
  - Robots: index, follow
  - Verification: Google site verification placeholder
  - Theme color for mobile browsers

- ✅ **JSON-LD Structured Data** (`src/components/JsonLd.tsx`):
  - `EducationalOrganizationJsonLd` component with Schema.org `EducationalOrganization` type
  - Includes: name, alternateName, url, logo, description, slogan, foundingDate
  - PostalAddress: street, city, region, postalCode, country
  - GeoCoordinates: latitude (-6.9175), longitude (107.6191)
  - ContactPoint: telephone, whatsapp, email, hoursAvailable, languages
  - SameAs: Facebook, Instagram, YouTube, TikTok
  - OfferCatalog with 4 Course offerings (Toddler, Playgroup, TK A, TK B)
  - AmenityFeature: 6 facility features with CCTV, STEAM Lab, Safe Play Area, etc.

- ✅ **Automated Sitemap** (`src/app/sitemap.ts`):
  - Static routes: /, /program, /fasilitas, /guru, /kontak, /tentang, /visi-misi, /daftar
  - Proper changeFrequency (weekly/monthly/yearly) and priority values
  - Ready for dynamic routes when Sanity is connected

- ✅ **Robots.txt** (`src/app/robots.ts`):
  - Allow all public routes
  - Disallow: /api/, /admin/, /_next/, /static/, /private/
  - Sitemap reference

- ✅ **Image Optimization & CLS Prevention**:
  - All images use `next/image` with `fill` and `sizes` for responsive loading
  - Sanity Image URL optimization: `auto('format')`, `quality(80-85)`, explicit width/height
  - Hero section uses CSS gradients (no images) → zero CLS risk
  - Lazy loading is default for `next/image` (below-the-fold images)
  - Proper `alt` text on all images for accessibility

### Files Created
- `src/components/JsonLd.tsx`
- `src/app/sitemap.ts`
- `src/app/robots.ts`

### Files Modified
- `src/app/layout.tsx` — added metadataBase, JSON-LD component, enhanced OpenGraph/Twitter
- `TODOS.md` — marked all SEO & Performance tasks complete

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes (strict mode, no `any`)
- ✅ Next.js 16.4.3 with Turbopack compiles without errors
- ✅ Static pages: `/`, `/robots.txt` | Dynamic: `/api/contact`, `/sitemap.xml`
- ✅ Sitemap.xml and robots.txt generated at build time
- ✅ All 6 free-tier services integrated and build-verified

---

## 🎉 PHASE 1 COMPLETE — Core Setup & Public Profile

### Summary of All Phase 1 Deliverables

| Category | Components | Status |
|----------|------------|--------|
| **Infrastructure** | Next.js 14, TypeScript, Tailwind, Shadcn UI | ✅ |
| **CMS** | Sanity schemas (4 types), client, queries | ✅ |
| **Database/Auth** | Supabase client, server, ready for migrations | ✅ |
| **Email** | Resend config, API route, templates | ✅ |
| **Frontend Sections** | Hero, Programs, Facilities, Teachers, Contact | ✅ |
| **Map** | Leaflet + OSM CampusMap (SSR-safe) | ✅ |
| **SEO** | Metadata, OpenGraph, Twitter, JSON-LD, Sitemap, Robots | ✅ |
| **Performance** | next/image optimization, CLS prevention, lazy loading | ✅ |

### Tech Stack (All Free Tier)
- **Hosting**: Vercel Hobby
- **CMS**: Sanity Free (2 datasets, 1M CDN req/mo)
- **Database/Auth**: Supabase Free (500MB DB, 50k MAU)
- **Email**: Resend Free (3k emails/mo, 100/day)
- **Images**: Cloudinary Free (25 credits) / Sanity CDN
- **Maps**: Leaflet + OpenStreetMap (unlimited)
- **Forms**: React Hook Form + Zod

### Next Steps (Phase 2)
1. Sanity Studio deployment & content entry
2. Supabase migrations: `inquiries` table + RLS policies
3. Resend domain verification & email templates
4. Program/Facility/Teacher detail pages (`/program/[slug]`, etc.)
5. Dashboard/admin area for content management
6. Lighthouse CI integration for performance monitoring

---

## 2026-10-24: Phase 2 Complete — Database Setup, Sanity Studio & Dynamic Detail Pages

### Completed Tasks
- ✅ **Supabase SQL Migration** (`supabase/migrations/01_inquiries.sql`):
  - Created `inquiries` table with UUID PK, timestamps, parent_name, child_name, child_age, phone_number, email, preferred_visit_date, notes, status (default 'NEW')
  - Enabled Row Level Security (RLS)
  - Added policy for `anon` role to INSERT inquiries (public contact form)
  - Added policies for authenticated users to SELECT/UPDATE (future admin dashboard)

- ✅ **Sanity Studio Embedded Route**:
  - Created `/studio/[[...tool]]` route using `next-sanity/studio` (NextStudio component)
  - Created `sanity/sanity.config.ts` with schema types and structure tool plugin
  - Added `StudioClient.tsx` client component for dynamic import with `ssr: false`
  - Configured route group `(public)` to isolate public pages (with Navbar/Footer) from Studio
  - Created minimal root layout without Navbar/Footer
  - Created dedicated Studio layout with full-screen Sanity Studio

- ✅ **Dynamic Detail Pages (RSC with Fallback Data)**:
  - **Program Detail Page** (`src/app/program/[slug]/page.tsx`):
    - React Server Component with async data fetching
    - `generateMetadata` for dynamic SEO (title, description, OpenGraph, Twitter)
    - `generateStaticParams` for SSG/ISR with Sanity slugs + fallback
    - Hero section with thumbnail, age group badge, duration
    - Features grid, full description (Portable Text rendering), CTA section
    - Graceful fallback to static data when Sanity not configured
  
  - **Teacher Detail Page** (`src/app/guru/[slug]/page.tsx`):
    - React Server Component with async data fetching
    - `generateMetadata` for dynamic SEO (profile type OpenGraph)
    - `generateStaticParams` for SSG/ISR with Sanity slugs + fallback
    - Hero section with profile photo, role badge, social links
    - Bio (Portable Text), Education & Experience grids, Specialties chips
    - CTA section to schedule visit
    - Graceful fallback to static data when Sanity not configured

  - **Fallback Data Module** (`src/lib/fallback-data.ts`):
    - 4 educational programs (Toddler, Playgroup, TK A, TK B) with full descriptions
    - 6 teachers with bios, education, experience, specialties, social media
    - Proper TypeScript types matching Sanity schemas

- ✅ **Sanity Client Improvements**:
  - Added cache options (`next: { revalidate: 3600 }`) to all GROQ queries for ISR
  - Added `urlFor` null-safety for placeholder images
  - Exported `SanityImage` type from client for shared usage

- ✅ **Route Group Architecture**:
  - Moved public pages to `(public)` route group with full Navbar/Footer layout
  - Studio route at root level with minimal layout (no Navbar/Footer)
  - Root layout provides only HTML structure, fonts, globals.css

### Files Created
- `supabase/migrations/01_inquiries.sql`
- `sanity/sanity.config.ts`
- `src/app/studio/[[...tool]]/page.tsx`
- `src/app/studio/[[...tool]]/layout.tsx`
- `src/app/studio/[[...tool]]/StudioClient.tsx`
- `src/app/program/[slug]/page.tsx`
- `src/app/guru/[slug]/page.tsx`
- `src/lib/fallback-data.ts`
- `src/app/(public)/layout.tsx` (moved from root)
- `src/app/(public)/page.tsx` (moved from root)
- `src/app/(public)/program/` (moved from root)
- `src/app/(public)/guru/` (moved from root)

### Files Modified
- `src/app/layout.tsx` — minimal root layout without Navbar/Footer
- `src/lib/sanity/client.ts` — added `SanityImage` type, null-safe `urlFor`, placeholder handling
- `src/lib/sanity/queries.ts` — added cache options for ISR
- `src/types/index.ts` — import `SanityImage` from client
- `src/lib/fallback-data.ts` — import `SanityImage` from client
- `next.config.ts` — verified cacheComponents enabled
- `tsconfig.json` — verified sanity exclusion
- `TODOS.md` — marked all Phase 2 tasks complete

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes (strict mode, no `any`)
- ✅ Next.js 16.4.3 with Turbopack compiles without errors
- ✅ Static generation works for `/`, `/program/[slug]`, `/guru/[slug]` with fallback data
- ✅ Sanity Studio accessible at `/studio` (dynamic route)
- ✅ API routes (`/api/contact`) work dynamically
- ✅ All 6 free-tier services integrated and build-verified

---

## 2026-10-24: Phase 3 Complete — Digital Admission (PPDB) & Internal Admin Dashboard

### Completed Tasks
- ✅ **Supabase SQL Migration** (`supabase/migrations/02_ppdb_and_auth.sql`):
  - Created `registrations` table with UUID PK, timestamps, unique `registration_number`, parent/child fields, `program_applied`, status enum (PENDING/VERIFIED/ACCEPTED/REJECTED)
  - Enabled Row Level Security (RLS)
  - Added policy for `anon` role to INSERT registrations (public PPDB form)
  - Added policies for authenticated users to SELECT/UPDATE (admin dashboard)

- ✅ **PPDB Registration Form** (`/ppdb`):
  - Multi-step form: Parent Data → Child Data → Program Selection → Confirmation
  - React Hook Form + Zod validation (`src/lib/validations/ppdb.ts`)
  - Native HTML `<select>` for gender and program dropdowns (consistent UI)
  - Client-side validation with Indonesian error messages
  - Server-side validation in API route

- ✅ **PPDB API Route** (`src/app/api/ppdb/route.ts`):
  - Zod validation on server-side
  - Supabase database insertion to `registrations` table
  - Auto-generated registration number (REG-YYYY-XXXX format)
  - Resend email notifications:
    - Admin notification with full registration details
    - Parent confirmation email with registration number
  - Graceful handling when Resend API key not configured

- ✅ **Admin Portal Dashboard** (`/dashboard`):
  - Isolated `(admin)` route group with dedicated layout (no Navbar/Footer, noindex/nofollow)
  - Stats cards: Total Inquiries, Total PPDB, Verified, Accepted
  - **Inquiries Table**: Date, Parent, Child, WhatsApp, Visit Date, Status badge, Actions (view, status dropdown)
  - **Registrations Table**: Date, Reg Number, Parent, Child, Program, Status badge, Actions (view, status dropdown)
  - Search inputs and status filter dropdowns (native `<select>`) for both tables
  - Consistent native `<select>` components with PPDB form

- ✅ **UI Components** (reusable, native `<select>` based):
  - `Input`, `Label`, `Textarea`, `Card`, `Badge`, `Table`, `Select` (wrapper for native `<select>`)
  - No compound `SelectTrigger/SelectContent/SelectItem` — all use native HTML `<select>` + `<option>`
  - Consistent styling: `field` class, dark/light mode support, error states

### Files Created
- `supabase/migrations/02_ppdb_and_auth.sql`
- `src/lib/validations/ppdb.ts`
- `src/app/api/ppdb/route.ts`
- `src/components/ppdb/PPDBForm.tsx`
- `src/app/(public)/ppdb/page.tsx`
- `src/app/(admin)/layout.tsx`
- `src/app/(admin)/dashboard/page.tsx`
- `src/components/ui/input.tsx`
- `src/components/ui/label.tsx`
- `src/components/ui/textarea.tsx`
- `src/components/ui/select.tsx` (native select wrapper)
- `src/components/ui/table.tsx`
- `src/components/ui/card.tsx` (re-export)
- `src/components/ui/badge.tsx` (re-export)

### Files Modified
- `next.config.ts` — removed `cacheComponents` and `partialPrefetching` to support dynamic admin dashboard
- `TODOS.md` — marked all Phase 3 tasks complete

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes (strict mode, no `any`)
- ✅ Next.js 16.4.3 with Turbopack compiles without errors
- ✅ All routes compile:
  - Static: `/`, `/ppdb`, `/robots.txt`, `/sitemap.xml`
  - SSG/ISR: `/program/[slug]` (4 paths), `/guru/[slug]` (6 paths)
  - Dynamic: `/dashboard`, `/api/contact`, `/api/ppdb`, `/studio/[[...tool]]`
- ✅ All 6 free-tier services integrated and build-verified

---

## 2026-10-24: Phase 4 Complete — Enterprise Playful-Luxury Visual Overhaul (DESIGN-POLICY.md)

### Completed Tasks
- ✅ **Design System Foundation**
  - Created `FloatingOrnaments.tsx` component with stars, clouds, bubbles, and doodle animations.
  - Added custom animations to `globals.css` (float, float-slow, pulse-slow, doodle).
  - Defined color palette: Minty Emerald, Bubblegum Pink, Butter Yellow, Peach Coral, Lavender Purple.
  - Established claymorphism & 3D depth patterns (border-b-4 buttons, thick borders, layered shadows).

- ✅ **HeroSection.tsx** - Complete redesign
  - Multi-tone diagonal gradient background with polka-dot texture.
  - Giant H1 with font-black and gradient text highlights.
  - 3D Push Buttons (primary: amber/orange, secondary: emerald glassmorphic).
  - Stats cards with tilt angles, 3D icons, floating star ornaments.
  - FloatingOrnaments integration (30 particles).

- ✅ **ProgramsSection.tsx** - Complete redesign
  - 4 program cards with distinct themes (Emerald, Pink, Amber, Purple).
  - Alternating tilt angles (rotate-1, -rotate-1, etc.).
  - 3D checkmark bullets, claymorphic cards with thick borders.
  - 3D Push Button CTAs with border-b-4 and glow shadows.
  - FloatingOrnaments per card (6 particles each).

- ✅ **FacilitiesSection.tsx** - Complete redesign
  - Polaroid-style facility cards with 6 distinct color themes.
  - CCTV LIVE badge with pulsing animation.
  - Safety section in dark playful mode (slate-900) with glowing shields.
  - FloatingOrnaments throughout both sections.

- ✅ **TeachersSection.tsx** - Complete redesign
  - Teacher cards with thick patterned pastel border circles.
  - Speech bubble micro-interaction on hover ("Halo! Mari Belajar Bersama 👋").
  - Pastel pill specialty tags with icons.
  - 3D Push Button "Lihat Profil" with theme-matched colors.
  - FloatingOrnaments per card.

- ✅ **ContactSection.tsx** - Complete redesign
  - White Clay Container form (bg-white border-4 border-amber-200 rounded-[40px]).
  - Jumbo inputs (h-16, rounded-[16px], thick borders, pastel bg).
  - Focus states with purple/pink glow rings.
  - Labels with emoji prefixes (👤, 👶, 📱, 📅, 📧).
  - Campus Map in giant rounded frame (rounded-[36px] border-8).
  - 3D Push Buttons for submit and WhatsApp CTAs.

- ✅ **PPDBForm.tsx** - Complete redesign
  - Multi-step form with themed progress indicators.
  - Native select dropdowns with 3D styling.
  - Form inputs matching ContactSection design language.
  - Success/Error states with claymorphic containers.
  - FloatingOrnaments throughout.

- ✅ **CampusMap.tsx** - Updated styling
  - Rounded-[24px] container with enhanced shadow.
  - Updated control buttons with new design language.

- ✅ **Home Page (/(public)/page.tsx)** - CTA section redesign
  - Consistent gradient background, 3D buttons, floating ornaments.
  - Trust indicators with Shield/Sparkles icons.

- ✅ **PPDB Page (/(public)/ppdb/page.tsx)** - Full page redesign
  - Hero header with themed gradient, floating ornaments.
  - Info cards with distinct themes and hover effects.
  - Form container matching new design language.

### Files Created
- `src/components/ui/FloatingOrnaments.tsx`
- `src/components/ui/FloatingOrnaments.tsx` (exports: FloatingStars, FloatingClouds, FloatingBubbles)

### Files Modified
- `src/app/globals.css` — added custom animations (float, float-slow, pulse-slow, doodle)
- `src/components/HeroSection.tsx` — complete redesign with claymorphism, 3D buttons, ornaments
- `src/components/sections/ProgramsSection.tsx` — complete redesign with themed cards, tilt, 3D buttons
- `src/components/sections/FacilitiesSection.tsx` — complete redesign with polaroid cards, dark safety section
- `src/components/sections/TeachersSection.tsx` — complete redesign with speech bubbles, specialty pills
- `src/components/sections/ContactSection.tsx` — complete redesign with clay container, jumbo inputs, 3D buttons
- `src/components/ppdb/PPDBForm.tsx` — complete redesign with progress steps, clay inputs, 3D buttons
- `src/components/ui/CampusMap.tsx` — updated styling to match new design
- `src/app/(public)/page.tsx` — CTA section redesign with consistent design language
- `src/app/(public)/ppdb/page.tsx` — full page redesign with hero, info cards, form

### Verification
- ✅ `npm run build` passes successfully
- ✅ TypeScript compilation passes (strict mode, no `any`)
- ✅ Next.js 16.4.3 with Turbopack compiles without errors
- ✅ All 19 routes compile:
  - Static: `/`, `/ppdb`, `/robots.txt`, `/sitemap.xml`
  - SSG/ISR: `/program/[slug]` (4 paths), `/guru/[slug]` (6 paths)
  - Dynamic: `/dashboard`, `/api/contact`, `/api/ppdb`, `/studio/[[...tool]]`
- ✅ Zero sharp corners (minimum rounded-[16px] to rounded-[40px])
- ✅ All buttons are 3D Push Buttons with depth (border-b-4, shadow glows, press effects)
- ✅ Rich floating ornaments on every section (stars, clouds, bubbles, doodles)
- ✅ Playful typography with font-black and gradient highlights
- ✅ All 6 free-tier services integrated and build-verified
## 2026-12-13: Document E2E Verification — Isolated Tests (PR #15 follow-up)

### Completed Tasks
- ✅ Closed the document-feature E2E verification gap with isolated `node --test` suites on branch `Sprazuto/mxdp-p2-doc-verify`. No production code changed.
- ✅ New test infrastructure (`src/testing/`):
  - `node-resolve-hooks.mjs` + `register-hooks.mjs` — `module.register()` ESM hooks mapping `@/` → `src/`, `next/server` → `next/server.js` and extensionless specifiers, so tests import real route handlers in-process.
  - `fake-supabase.mjs` — localhost HTTP server emulating PostgREST (`/rest/v1/*`), Storage (`/storage/v1/object*`, signed URLs) and the `check_rate_limit` RPC, recording every request for assertions.
- ✅ Mock boundary is explicit: the ONLY fake is the Supabase HTTP service; route handlers, `createServiceRoleClient`, supabase-js and MIME sniffing run shipped code with real bytes on the wire. Live Supabase (`xfuhblvopseswfownnmf`) is never contacted.

### Coverage added
- ✅ `src/app/api/ppdb/documents/route.test.mjs` — credential lookup query shape, real byte upload (key convention, content-type, `x-upsert`), metadata insert, MIME-bytes spoofing, 4 MiB cap (pre-lookup), 6-doc cap, insert-failure storage cleanup, rate-limit 429, filename sanitization, missing-env 503.
- ✅ `src/app/api/ppdb/documents/route.demo.test.mjs` — demo mode 503 with zero requests reaching the Supabase boundary.
- ✅ `src/app/api/ppdb/status/route.test.mjs` — status view shape, docs oldest-first, indistinguishable 404s, doc-list failure degrades to `[]`.
- ✅ `src/lib/supabase/registration-lookup.test.mjs` — format gate before DB, null-equality of all mismatch modes, phone normalization; real-client integration vs fake server.
- ✅ `src/lib/admin/documents.test.mjs` — listing order/filters, missing-table→`[]`, 60 s signed URL as download, delete ordering; integration: sign → fetch → byte-identical download.
- ✅ `src/lib/admin/actions.test.mjs` — document server actions fail closed outside a request context, zero Supabase calls.
- ✅ `e2e/admin.spec.ts` — signed-out `/admin/registrations[/id]` redirects to login, never renders `adm-docs`/`Unduh`.

### Verification
- ✅ `npm test` — 129/129 pass (92 pre-existing + 37 new)
- ✅ `npx playwright test` — 20/20 pass
- ✅ `npx tsc --noEmit` — clean
- ✅ `npm run lint` — 0 errors (warnings pre-existing in vendored/minified files only)
- ✅ `npm run build` — all routes compile

### Known remaining gaps
- ⏳ Real-Supabase integration (RLS, bucket policies, `check_rate_limit` RPC, actual storage) still unverified — needs authorization for a disposable test project or explicit owner sign-off plus seeded test data; would require live writes.
- ⏳ Document count cap (6) is enforced only in the route — a concurrent-upload race could exceed it (TOCTOU); low risk behind the 10-req/10-min/IP limiter, but a DB-side guard is a possible hardening.
- ⏳ Positive admin session flow (login → list → download) can't run without a real Auth session — needs a test Supabase project or seeded admin user.

## 2026-12-14: Atomic Document-Count Guard (TOCTOU fix, PR #15 follow-up)

### Completed Tasks
- ✅ Closed the concurrent-upload TOCTOU on the 6-document cap: new idempotent migration `supabase/migrations/06_document_count_guard.sql` adds BEFORE INSERT trigger `registration_documents_limit` → `enforce_registration_document_limit()`, which `SELECT ... FOR UPDATE`s the parent `registrations` row (serializing same-registration inserts under READ COMMITTED) then counts; rejects with ERRCODE `23514` + `document_count_exceeded` marker. Guards every insertion path, not just the route.
- ✅ `src/app/api/ppdb/documents/route.ts` — the pre-upload count check is now documented as advisory; the insert path maps `23514`/`document_count_exceeded` back to the same `400 Maksimal 6 dokumen` response (after storage cleanup). Other errors still surface as 500.
- ✅ Fake Supabase now emulates the trigger atomically (sync handler = serialized inserts), and `route.test.mjs` adds: guard-error→400 mapping + object cleanup, non-guard 23514→500, and a 3-way concurrent-upload regression at 5 seeded docs (exactly 1 succeeds, table ends at 6, losing objects removed).
- ✅ Provisioning updated for 06: `provision.mjs` titles `01..06`, ledger check `>= 6`, object check now asserts the trigger exists; `docs/NEW-CLIENT.md` describes six migrations.

### Verification
- ✅ `npm test` — 132/132 pass
- ✅ `npx tsc --noEmit` — clean
- ✅ `npx eslint src` — clean
- ✅ `npx playwright test` — 20/20 (2 cold-start timeouts passed on isolated re-run)
- ✅ `npm run build` — all routes compile

### Remaining gaps
- ⏳ The trigger's real Postgres serialization (FOR UPDATE blocking) is proven by design + contract-level tests; verifying on live Postgres still needs a disposable project or owner-authorized writes.
- ⏳ Migration 06 is NOT yet applied to project xfuhblvopseswfownnmf — execution plan, backup and rollback notes are in the migration header and PR body awaiting owner confirmation.

## 2026-12-14: Parent Onboarding — Invite/Recovery Link + Set-Password Flow (Phase 3)

### Completed Tasks
- ✅ Admin-issued credential links replace the manual "create user in Supabase dashboard" step: `parentOnboardingAction` on the registration detail page resolves the account (unique-email scan, explicit-UUID fallback for ambiguous/incomplete lookups), calls `auth.admin.generateLink` — `invite` creates the auth user, `recovery` refreshes an existing one — and returns an app-side `/auth/confirm?token_hash=…` URL shown ONCE plus a prefilled wa.me message to the registration's stored phone for out-of-band delivery. No email (Resend sender unverified), no token persisted, no auto-linking (link stays a separate explicit admin step).
- ✅ `GET /auth/confirm` route handler: per-IP distributed throttle, strict type allowlist (`invite`|`recovery`) and token-hash input gate before GoTrue, `verifyOtp` for single-use redemption, then stamps a signed, user-bound, 1-hour onboarding-grant cookie (`mx-po`, HMAC keyed on the service-role key) and 307s to `/dasbor/sandi`. Every failure mode is one generic `?error=tautan` redirect; responses are `no-store` + `no-referrer`; tokens never reach logs or the Location header.
- ✅ `/dasbor/sandi` set-password page + `completeParentOnboarding` server action: requires BOTH an authenticated session AND the unexpired grant (a stolen/ordinary session alone can never set a password — updateUser would accept any session), server-side password policy (≥10 chars, letter+digit, ≤128) + confirmation, per-account distributed throttle, `updateUser({password})`, grant cookie burned, `signOut({scope:'others'})` revokes other sessions, then lands on a sanitized `next` inside `/dasbor`. The page displays which account's password is being set.
- ✅ Fake Supabase grew GoTrue coverage (`/verify` token_hash single-use+expiry, `/token` password grant, `/admin/generate_link` invite/recovery semantics, `GET/PUT /user`, `/logout`) — the ONLY mock layer; real supabase-js + real route handler run on real HTTP.
- ✅ proxy matcher covers `/dasbor/:path*`; login page documents the school-issued reset path (honest — no fake "email sent" flow).

### Verification
- ✅ `npx tsc --noEmit` — clean
- ✅ `npx eslint src` — clean
- ✅ `npm test` — 179/179 (incl. confirm-route E2E vs fake GoTrue: happy path, replay, expiry, wrong-type, malformed, hostile next, limiter deny, unconfigured)
- ✅ `npm run build` — 24 routes compile (`/auth/confirm`, `/dasbor/sandi` dynamic)
- ✅ `npx playwright test` — 39/39 (incl. 10 new onboarding specs at 390/1440)

### Remaining gaps
- ⏳ Live-path verification (real GoTrue generateLink→verifyOtp→updateUser, real RLS isolation between two parent accounts) still needs an authorized disposable project or owner sign-off — the fake proves the shipped code paths, not the live config.
- ⏳ Invite/recovery token TTL is whatever the live project's mailer OTP expiry is configured to (GoTrue-side setting, not ours).
- ⏳ No issuance audit trail — link generation is rate-limited but not journaled; a lightweight `parent_onboarding_events` table is a possible follow-up.

## 2026-12-14: Onboarding Security Hardening — Scanner-Safe Redemption + Recipient Binding (PR #18 review #1)

### Completed Tasks
- ✅ **Scanner-safe two-step redemption (BLOCK 1):** `GET /auth/confirm` no longer calls `verifyOtp` — a chat preview fetch, mail scanner, prefetch or HEAD used to burn the single-use token before the parent tapped the link. GET now only validates shape/type, stages `type|tokenHash|next` in a `SameSite=Strict` + `HttpOnly` + 10-min `mx-ct` cookie (path-scoped to `/auth/confirm`), and renders a minimal no-store/no-referrer/noindex click-through page. Only the explicit same-site `POST` redeems via `verifyOtp` — the Strict cookie absent cross-site is the CSRF control, backed by an Origin-match check; the grant-signing secret is verified BEFORE GoTrue is touched, and the staging cookie is cleared on every outcome.
- ✅ **Recipient/account binding on link minting (BLOCK 2):** `parentOnboardingAction` is now resolve→confirm: "Periksa akun" shows the resolved kind/email/userId/registration and mints nothing; "Buat tautan" re-resolves server-side and requires the verified-recipient checkbox. Recovery requires an existing `registration_parents` link to THIS registration (stranger-account credentials refused); allowlisted-admin accounts are refused on every path (invite to an admin email would mint a privileged portal identity); a typed email must equal the registration's verified `parent_email` when one exists (typo lookalikes blocked; no-email registrations still gated by the confirm checkbox). Resolution logic lives in `lib/admin/parents.ts` for unit-testing.
- ✅ **wa.me bearer delivery removed:** the prefilled WhatsApp URL carried the token in a third-party URL whose preview fetch would consume it; the grant display now offers the link + a copyable message template for manual paste into the verified channel, with a do-not-paste-into-third-party warning.
- ✅ Honest `signOut({scope:'others'})` failure handling (logged, never claimed); grant documented accurately as bearer-until-expiry (true single-use needs a consumed-jti table — migration not done); NUL byte in `onboarding.test.mjs` replaced with an escaped literal (file renders as text in diffs again).
- ✅ No registration-status gating added — not a decision this change should make.

### Verification
- ✅ `npx tsc --noEmit` — clean
- ✅ `npx eslint src` — clean
- ✅ `npm test` — 194/194 (new coverage: GET/HEAD/prefetch zero-verify, interstitial markup sans token, Strict/HttpOnly staging cookie, POST single redemption, replay, forged/absent/cross-site cookie denial, secret-ordering, staging codec, 9 resolver cases incl. link-required recovery + admin refusal + email-mismatch block, zero generate_link during resolve)
- ✅ `npm run build` — all routes compile
- ✅ `npx playwright test` — 41/41 (interstitial staging assertions + bare-POST denial + click-through flow)

### Remaining gaps
- ⏳ Live-path verification (real GoTrue generateLink→verifyOtp→updateUser, real RLS isolation, real SameSite=Strict cookie behavior over https) still needs an authorized disposable project or owner sign-off.
- ⏳ The onboarding grant remains bearer-until-expiry within its 1h TTL — a server-side consumed-jti store would close replay within the TTL but requires a table migration (proposed follow-up, not applied).

## 2026-12-14: Final Hardening — Framework-Level /auth/confirm Headers + Signed Staging (PR #18 review #2)

### Completed Tasks
- ✅ **Route-specific headers fixed at framework level:** `next.config.js` headers() gained a `/auth/confirm` source (after the `/:path*` global so its keys win for this path only): `Cache-Control: no-store`, `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`. The re-review found the global `strict-origin-when-cross-origin` + site CSP were overriding the route-set values on real responses — verified live on `next start` that GET/HEAD/POST now all emit the lockdown set while global hardening (nosniff, XFO, Permissions-Policy, HSTS) still applies.
- ✅ **Staging cookie is now HMAC-signed** (`v1|<iat>|<type>|<tokenHash>|<encodedNext>|<sig>`, same service-role-key discipline as the grant) with a server-enforced 10-min issued-at expiry — a forged or cookie-tossed staging value is refused before GoTrue; expiry no longer relies on client Max-Age. Decode splits on `|` first and tolerates a single outer percent-decode (parser-dependent), preserving the signed inner encoding. Documented residual: this cannot stop login-CSRF via a legitimate attacker-owned token — inherent to staging designs; /dasbor/sandi still displays the target account.
- ✅ **Framework-level regression tests** in `e2e/onboarding.spec.ts` assert the effective response headers for GET, HEAD and POST against the real server — no-store, no-referrer, noindex, lockdown CSP, plus global nosniff/XFO intact.

### Verification
- ✅ `npx tsc --noEmit` — clean; `npx eslint src` — clean; `npm test` — 195/195; `npm run build` — clean; `npx playwright test` — 44/44
- ✅ Live `next start` probe: GET/HEAD/POST `/auth/confirm` → `CSP: default-src 'none'; style-src 'unsafe-inline'`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`

### Remaining gaps
- ⏳ Same live-scope residuals as before: real GoTrue/RLS/https-cookie behavior unproven without an authorized disposable project; grant still bearer-until-expiry (consumed-jti store = migration follow-up, not applied).

## 2026-12-14: PR #18 Released to Production

- **Merged:** PR #18 → main via merge commit `505f2d4` (head `28e844c`); feature branch `Sprazuto/phase3-parent-onboarding` retained.
- **Backup:** tag `backup/pre-merge-main-202612141133` → `d0cb6cd` (pre-merge main), pushed + verified.
- **Deploy:** Vercel commit status on `505f2d4` = success (deployment `J1AKAJBBmfzsAXyFmVqjpK5TfEeE`); main CI run 49213168971 green (Playwright + tsc/lint/unit/build).
- **Live verification (https://mxdp.vercel.app):**
  - `node scripts/new-client/verify.mjs` → 8/8 PASS (home 200, brand clean, CSP `default-src 'self'`, /admin→307 /admin/login, robots, sitemap, both form APIs 503 demo no-write)
  - `GET /auth/confirm?token_hash=<invalid>&type=recovery` → 200 interstitial, ZERO GoTrue redemption; headers live: `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `CSP: default-src 'none'; style-src 'unsafe-inline'`, `X-Robots-Tag: noindex`, nosniff, XFO DENY; staged `mx-ct` cookie signed, HttpOnly+Secure+SameSite=strict, path `/auth/confirm`, 600s; token absent from markup
  - `HEAD /auth/confirm` → same lockdown header set
  - `POST` bare / unsigned-cookie / cross-site Origin → all 307 `?error=tautan`, denied before GoTrue
  - `GET /pendaftaran/masuk` → 200; `GET /dasbor` + `/dasbor/sandi` unauth → 307 `/pendaftaran/masuk`
  - Browser 390px + 1440px (real Chromium): login/interstitial/sandi-redirect — no horizontal overflow, zero console errors
- **Residual (as documented):** real GoTrue TTL/single-use/RLS/`signOut('others')`/Secure-cookie semantics untested at live boundary (no accounts/data created — owner deferred live tests); `mx-po` grant is bearer-until-expiry (60 min), not server-single-use; signed staging cannot stop login-CSRF via a legitimate attacker-owned token (inherent design limit); proxy unauth redirect hardcodes `next=/dasbor` (pre-existing, deep path not preserved).

## 2026-12-14: Internal Billing Increment — Invoices + Manual Payments (Phase 3)

### Completed Tasks
- ✅ **Migration `08_billing_invoices.sql` (NOT yet applied):** `public.invoices` (INV-YYYY-XXXXXX unique number, registration_id FK RESTRICT, title, description, whole-rupiah `amount_idr` BIGINT CHECK > 0, `due_date` DATE, status DRAFT/SENT/PAID/VOID) and `public.invoice_payments` (amount, paid_on, method CASH/TRANSFER/OTHER, note, `recorded_by` audit). Two triggers mirror the app rules at the DB layer: `enforce_invoice_lifecycle` (forward-only transitions, VOID terminal, PAID→SENT only for payment correction, financial fields frozen off-DRAFT, only DRAFT deletable) and `enforce_invoice_payment_guard` (inserts only on SENT invoices, payments immutable, deletes only on SENT/PAID). RLS: `authenticated` gets SELECT only — invoices limited to the caller's `registration_parents` links and non-DRAFT; payments limited to visible invoices. Grants are column-scoped — `created_by`/`status_changed_by`/`recorded_by` never reach a parent payload even via `select(*)`; both trigger functions pin `SET search_path = ''`. No write grants for any public role — all writes are service-role behind `requireAdmin()`.
- ✅ **Types + pure core** (`src/types/billing.ts`, `src/lib/billing/core.ts`): row shapes mirroring the migration; `parseIdrAmount` (digits or dotted thousands, rejects decimals/commas/negatives/0/overflow), strict `isIsoDate` (round-trips components so 2026-02-30 fails), `isValidPaidOnDate` (no future dates), transition allowlist, derived OVERDUE display state (never stored), IDR formatting, `INV-` number generator, payment totals.
- ✅ **Data + actions** (`src/lib/billing/{data,actions,parent}.ts`): admin list (OVERDUE→SENT+past-due filter, registration-number-aware OR search, overshoot-refetch pagination), create with unique-number retry (23505), DRAFT-conditioned edits/deletes, expected-status conditional transitions, manual `recordPayment` (SENT-only, auto-PAID when covered) and `deletePayment` (auto-reopen PAID→SENT); both write the acting admin into `status_changed_by`, `createInvoice` writes `created_by`, and `recordPayment` refuses inserts that would overpay (`recorded + amount > amount_idr`) before touching PostgREST. Billing dates (`todayIso`) are computed in Asia/Jakarta, not server-local. All actions `requireAdmin()` + service-role + `isUuid` gates. Parent reads reuse `listLinkedRegistrationIds` and scope every query to the caller's links + non-DRAFT twice (`.neq` + app filter); cross-family/draft detail reads are indistinguishable from not-found.
- ✅ **Admin UI:** nav "Tagihan"; `/admin/billing` table (no. invoice, registrasi/anak, judul, jatuh tempo, total, terbayar, status chip incl. OVERDUE); `/admin/billing/new` (+ `?reg=` preselect, linked from the registration detail "Buat Invoice" button); `/admin/billing/[id]` detail with transition buttons (VOID behind AlertDialog), draft edit/delete (delete behind dialog), and the payment ledger (`PaymentSection` — record form shown only on SENT, delete corrections behind dialog); `/admin/billing/[id]/edit` for drafts. Pages degrade honestly pre-migration-08.
- ✅ **Parent UI:** `/dasbor/tagihan` cards + `/dasbor/tagihan/[id]` detail with status copy, amounts, due date, payment history; explicit "no online payment" note; "Lihat Tagihan" link on `/dasbor`. Read-only — no payment writes anywhere.
- ✅ **Fake Supabase:** added `invoices`/`invoice_payments` tables, `neq`/`lt` filters, PATCH support, invoice_number unique emulation, and trigger emulation (lifecycle transitions, content freeze, not-draft delete, payable/immutable/frozen payment guards).
- ✅ **Provisioning/docs:** `provision.mjs` titles 01..08, ledger `>= 8`, object check now asserts invoices/invoice_payments + both triggers, RLS verify expects 4 parent SELECT policies + 7 RLS tables; `docs/NEW-CLIENT.md` updated to match.

### Verification
- ✅ `npx tsc --noEmit` — clean
- ✅ `npx eslint src` — clean
- ✅ `npm test` — 235/235 (40 new: money/date/transition/access coverage incl. full lifecycle integration vs emulated triggers, Jakarta-date, overpayment guard, column-list assertions)
- ✅ `npm run build` — 29 routes compile (`/admin/billing*`, `/dasbor/tagihan*`)
- ✅ `npx playwright test` — 50/50 (6 new auth-gate specs)
- ✅ `npm run build:scrollcraft` — no diff

### Remaining gaps
- ⏳ Migration 08 is NOT applied to the live project — apply via Supabase Management API (`POST /v1/projects/<ref>/database/query`), then run the 3.3 read-only RLS verification; admin billing pages show an honest "belum diterapkan" state until then.
- ⏳ Live-path verification (real RLS isolation between two parent accounts, real trigger serialization) still needs an authorized disposable project or owner sign-off — the fake proves shipped code paths, not live config.
- ⏳ No notification on publish/payment (email/WA) — deliberate scope cut; add when a verified sender/channel exists.
- ⏳ Overpayment is now guarded app-side (recorded + new > amount is refused), but check → insert is still not one transaction; a truly simultaneous double-record could overshoot (harmless overage, correctable via delete). An RPC transaction is a possible hardening follow-up.

## 2026-12-14: Phase 3 Attendance (Kehadiran) — Admin Workflow + Parent Read-Only View

> Integrated onto the billing tree as migration **09** (`09_attendance.sql`);
> every code/doc reference was renumbered from the PR's original `08`.

### Completed Tasks
- ✅ **`supabase/migrations/09_attendance.sql` (NOT YET APPLIED):** new `public.attendance_entries` — `registration_id` FK CASCADE, `attendance_date`, `session` ('PAGI'/'SIANG'), `status` ('HADIR'/'SAKIT'/'IZIN'/'ALPA' — uppercase TEXT+CHECK enums matching registrations.status/gender semantics), parent-facing `notes` (≤1000, CHECK-enforced), audit columns (`created_at`, `updated_at`, `recorded_by`, `updated_by` → auth.users SET NULL), UNIQUE (registration_id, date, session). RLS: `authenticated` SELECT via EXISTS on `registration_parents` (same pattern as the registrations policy) + column-level grant `SELECT (id, registration_id, attendance_date, session, status, notes)` — audit columns stay service-role only. No write grant/policy for anon/authenticated — parents cannot record attendance. Idempotent; documented exact-rollback block.
- ✅ **Admin workflow:** `lib/admin/attendance.ts` (validation `isAttendanceDate`/`parseAttendanceInput`, `listAttendance`, read-then-write `saveAttendance` — recorded_by = first writer, updated_by = last editor — and registration-scoped `deleteAttendance`); `attendanceEntryAction` server action (intent save/delete, `requireAdmin()` first, registration must resolve); `AttendancePanel` client component on `/admin/registrations/[id]` using the custom DatePicker + FormSelect controls (hidden inputs carry values into FormData). Degrades to a "migration 09 not applied" note when the table is missing.
- ✅ **Parent read-only view:** `listLinkedAttendance` in `lib/parent/data.ts` — explicit `.in('registration_id', linkedIds)` belt-and-braces on top of RLS, selects only the granted columns, bounded at 100 rows. `/dasbor` cards show a `Kehadiran` strip (10 most recent entries/child, chip tones consistent with admin StatusChip); a failed read degrades to a muted note, never blanks the card.
- ✅ **Consistency:** attendance statuses mapped into the shared `StatusChip` tone map; `ATTENDANCE_*_LABELS` in `lib/admin/format.ts`; mobile-first flex-wrap lists on both surfaces.
- ✅ **Provisioning/docs (integration):** `provision.mjs` titles 01..09, ledger `>= 9`, object check asserts `attendance_entries`, RLS verify expects 5 parent SELECT policies + 8 RLS tables and extends the audit-column check to `attendance_entries`; `docs/NEW-CLIENT.md` updated to match.

### Files Created
- `supabase/migrations/09_attendance.sql` (renumbered from PR #19's `08_attendance.sql`)
- `src/lib/admin/attendance.ts` + `src/lib/admin/attendance.test.mjs`
- `src/components/admin/AttendancePanel.tsx`

### Files Modified
- `src/types/admin.ts`, `src/types/parent.ts` (attendance row + parent-visible subset)
- `src/lib/admin/format.ts` (labels), `src/lib/admin/actions.ts` (action), `src/components/admin/ui.tsx` (chip tones — union with billing statuses)
- `src/app/admin/(protected)/registrations/[id]/page.tsx` (panel wiring)
- `src/lib/parent/data.ts`, `src/app/(public)/dasbor/page.tsx` (read-only view)
- `src/app/globals.css` (`.adm-att__*`, `.dasbor-att__*`)
- `src/testing/fake-supabase.mjs` (`attendance_entries` table, PATCH handler, multi-column order — merged with billing emulation)
- `src/lib/parent/data.test.mjs`, `src/lib/admin/actions.test.mjs`, `e2e/admin.spec.ts`
- `scripts/new-client/provision.mjs`, `docs/NEW-CLIENT.md` (renumbered provisioning deltas)
- `TODOS.md`

### Verification
- ✅ `npx tsc --noEmit` — clean
- ✅ `npx eslint src` — clean
- ✅ `npm test` — 207/207 (new coverage: date/enum/notes validation, insert→upsert-edit→delete lifecycle with audit-column assertions over real PostgREST-shaped HTTP, registration-scoped delete, parent column-grant + link-scoping + unlinked-account isolation for attendance, fail-closed action boundary)
- ✅ `npm run build` — all routes compile (`/admin/registrations/[id]`, `/dasbor` dynamic)

### Remaining gaps / live prerequisites
- ⏳ Migration 09 must be applied remotely via the Management API (`POST /v1/projects/<ref>/database/query`, same method as 03–08) — until then the admin panel shows the degrade note and parents see no attendance strip.
- ⏳ Real cross-parent RLS isolation still unverified at the live boundary (fake proves the shipped query paths; RLS needs a live or disposable project).
- ⏳ `notes` is parent-visible by design — admins must not put internal-only comments there.
- ⏳ Attendance records have no notification/email path (out of scope — `notifyResult` only covers status changes).
## 2026-12-14: Phase 3 Daily Activities Increment — Admin Authoring + Parent Read-Only Feed

> Integrated as migration **10** (`10_daily_activities.sql`); every code/doc
> reference was renumbered from the PR's original `08`.

### Completed Tasks
- ✅ **Migration 10 (`supabase/migrations/10_daily_activities.sql`, idempotent, NOT applied live):** `activity_posts` (activity_date, title, body, status DRAFT/PUBLISHED, published_at, created_by audit) + `activity_post_targets` (post_id ↔ registration_id — the school-selected audience is always an explicit per-registration selection; no broadcast audience exists). RLS: parents (`authenticated`) SELECT only PUBLISHED posts whose targets intersect their own `registration_parents` links (migration 07), column-granted to the portal surface (created_by/updated_at stay service-role); targets readable only for own-linked registrations, which is also what lets the posts policy's EXISTS resolve under RLS. Zero write grants for anon/authenticated — service role only. Manual rollback documented.
- ✅ **Types** `src/types/activity.ts` mirror the migration; `ParentActivity` enumerates exactly the granted columns.
- ✅ **Admin authoring** `/admin/activities` (list + status filter + title/body search + pagination + target counts), `/admin/activities/new`, `/admin/activities/[id]` (edit + confirmed permanent delete) via `ActivityForm`/`DeleteActivityButton` (custom DatePicker/FormSelect/base-ui Checkbox, hidden-input FormData mirroring). Server actions in `lib/admin/activity-actions.ts` — `requireAdmin()` + service role + full server-side validation (publish requires ≥1 target; draft may be untargeted; targets verified against registrations; published_at stamps first publish only). Nav link added to the admin shell.
- ✅ **Parent read-only feed** on `/dasbor`: "Aktivitas Harian" section under the registration cards — published posts for the parent's linked registrations with per-child name chips, per-request session verification unchanged. `lib/parent/activities.ts` is link-scoped at the query layer on top of RLS.
- ✅ **Testing:** `fake-supabase.mjs` gained PATCH, upsert-resolution, `not.in` delete filters, `or(ilike)` search, PK defaults and post-delete cascade. Unit tests `lib/admin/activities.test.mjs` + `lib/parent/activities.test.mjs` (stub-layer query-shape proofs + real-client fake-server lifecycle; cross-family/draft denial proven at query layer — RLS itself is migration-asserted). E2E `e2e/activities.spec.ts` — signed-out redirects + no form leak at 390/1440 (mock-level only; no authorized session is possible without env).
- ✅ **Degradation honesty:** pre-migration-10, admin pages show a "migration not applied" state and the parent feed returns empty — no crashes on the pre-10 schema.

### Verification
- ✅ `npx tsc --noEmit` — clean; `npx eslint src` — clean; `npm test` — 211/211; `npm run build` — all routes compile; `npx playwright test e2e/activities.spec.ts` — 6/6; `npm run build:scrollcraft` — no diff
- ✅ Live `next start` probe: `/admin/activities*` unauth → 307 `/admin/login?error=config` (proxy), identical to sibling admin pages

### Remaining gaps
- ⏳ Migration 10 requires migrations 02+07 already applied live; apply via Management API (same method as 03–09) — NOT applied, no seed data created.
- ⏳ No images/attachments (smallest safe scope — avoids a storage bucket + signed-URL pipeline); text-only posts. Broadcast/program-wide audience, parent read-receipts and per-registration inboxes are product follow-ups.
- ⏳ Real RLS isolation and authorized admin/parent flows still need an authorized disposable project or owner sign-off; fake-server tests cover shipped code paths, not live policies.

## 2026-12-14: PR #22 Phase 3 Integration Released — Billing + Attendance + Activities

- **Scope:** one integration branch (`Sprazuto/phase3-integration`) merged PRs #21 (billing, `08_billing_invoices.sql`), #19 (attendance, renumbered `09_attendance.sql`), #20 (daily activities, renumbered `10_daily_activities.sql`) onto main. PRs #19/#20/#21 auto-marked merged by GitHub at merge time; feature branches retained.
- **Pre-migration backup (verified, 0600, outside git):** `workspaces/mxdp-app/backups/mxdp-pre-migration-08-09-10-2026-12-14-0814.json`, sha256 `3742f856bef7fcf88bad3957d3c896394158ec7348c57653a1d1e468a70f0050` — policies/grants/column privileges/RLS flags/indexes/triggers/functions/bucket/columns + per-table count+md5 data snapshot; baseline confirmed clean (5 new tables absent, 0 billing triggers).
- **Migrations applied (dev project `xfuhblvopseswfownnmf`, Management API per-file, in order):** `08_billing_invoices.sql` → 201, `09_attendance.sql` → 201, `10_daily_activities.sql` → 201. No `supabase link`; no re-run of 01–07.
- **Post-apply read-only verification:** RLS on all 10 public tables; exactly 7 parent SELECT policies, 0 unexpected non-INSERT policies; audit columns (`created_by`/`status_changed_by`/`recorded_by`/`updated_by`/attendance timestamps) absent from `authenticated` column privileges; `attendance_entries` UNIQUE (registration_id, attendance_date, session) present; activity policy publish-gate `status='PUBLISHED'` present; `invoice_lifecycle` + `invoice_payment_guard` triggers live; all new tables 0 rows; pre-existing data untouched.
- **Merge:** PR #22 → main merge commit `1439836`; main CI run 49242367798 green (tsc/lint/unit/build + Playwright 56); Vercel deployment `7J2heiU5wimJD2DJ3jXyFLNM7XuF` = success on merge SHA.
- **Production verification (https://mxdp.vercel.app):** `node scripts/new-client/verify.mjs` → 8/8 PASS (home 200, brand clean, CSP, /admin→307, robots, sitemap, both form APIs 503 demo no-write); `/dasbor`, `/dasbor/tagihan`, `/dasbor/tagihan/[id]` unauth → 307 `/pendaftaran/masuk`; `/admin/activities`, `/admin/activities/new`, `/admin/billing`, `/admin/billing/new`, `/admin/registrations/[id]` unauth → 307 `/admin/login`; real Chromium 390px + 1440px home + `/pendaftaran/masuk` — no horizontal overflow, zero console errors.
- **Residual (as documented):** real GoTrue/RLS positive live test still not done (no parent/test accounts or seed data created — owner deferred); admin overpayment race guarded at app level only (check → insert not one transaction); no notification path on publish/payment/attendance; `notes` on attendance is parent-visible by design.

## 2026-12-16: Client Identity — KB Zakiyatul Athfal (NPSN 70010575)

- **Fakta terverifikasi (owner + sumber publik):** nama KB ZAKIYATUL ATHFAL, NPSN 70010575, bentuk KB swasta, alamat Perum Bumi Padma Jl. Raya Pacet–Majalaya Km. 7, Desa Cipeujeuh, Kec. Pacet, Kab. Bandung 40385, Yayasan Sarimekar Sejahtera, akreditasi B — dikonfirmasi sekolah.data.kemendikdasmen.go.id, referensi.data.kemendikdasmen.go.id, sekolah.bandungkab.go.id, paudpedia.id. Telepon/email/website/sosial: tidak tercatat di sumber resmi — dibiarkan kosong (tidak ada klaim kontak palsu).
- **Backup sebelum mutasi Sanity (terverifikasi, di luar git):** `workspaces/mxdp-app/_backups/zakiyatul-athfal/sanity-production-20261216-183816/` — export NDJSON penuh + JSON dokumen konten.
- **Mutasi Sanity `soxlvdnq`/production (tanpa hapus):** `siteSettings` — siteName/deskripsi/alamat/SEO ke fakta klien, kontak demo palsu (email `.example`, telepon `+62 21 0000`, WA `620000000000`, jam) di-unset; `homePage` — badge/lede ke fakta KB, label "Contoh ·" diganti "Ilustrasi ·" pada materi generik; `program` — KB diaktifkan dengan slug `kelompok-bermain`, contoh TK A/TK B dinonaktifkan (`isActive:false`, dokumen dipertahankan).
- **Kode (tetap white-label, tanpa hardcode tenant):** wordmark sub memakai `site.tagline` (header + mobile nav, sebelumnya hardcode "Kelompok Bermain & TK"); footer brand memakai `site.description`; `EducationalOrganizationJsonLd` menyusun `hasOfferCatalog` dari daftar program yang sama dengan beranda (sebelumnya 4 program hardcode termasuk TK) dan `slogan` dari `site.tagline`; alias slug `kelompok-bermain` di `PROGRAM_ART`; keywords metadata dibuat netral PAUD/KB.
- **Identitas env:** `.env.local` lokal diisi `NEXT_PUBLIC_SITE_NAME=KB Zakiyatul Athfal`, `NEXT_PUBLIC_SITE_TAGLINE=Kelompok Bermain`; `clients/zakiyatul-athfal.json` (gitignored) mendokumentasikan konfigurasi provisioning. `NEXT_PUBLIC_DEMO_FORMS` tetap `true`.
- **Tes:** `npx playwright test e2e/smoke.spec.ts` — `SITE_NAME` kini mengikuti env yang sama dengan `src/lib/site.ts`; `playwright.config.ts` memuat `.env.local` untuk proses test.
- **Verifikasi:** tsc clean, eslint 0 error, unit 326/326, build OK, Playwright 98/98 (snapshot header diregenerasi), Masuk CTA 44px desktop / 52px mobile, tidak ada tautan wa.me/tel/mailto, tidak ada teks "Sekolah Ceria"/"MXDP" pada halaman.
- **Gaps:** var env Vercel produksi belum di-set (perlu dashboard/CLI Vercel); domain produksi klien belum ada; tidak ada kontak/jam/logo resmi sampai owner mengisi di Studio.

## 2026-12-21: Phase 5 — Content Lifecycle CLI + Verified-Data Guard + Security Check

### Completed Tasks
- ✅ **`scripts/client-content.mjs`** — siklus hidup konten Sanity per klien via file JSON:
  `export` (snapshot read-only, auto-tag provenance dari manifest + marker contoh), `validate`
  (offline: target, tipe terkelola, `_id` unik, provenance, field sistem terlarang, pola secret
  `sbp_`/`sk…`/JWT/`sb_secret_`/`re_…` ditolak), `preview` (diff plan read-only), `apply`
  (`--yes` wajib; backup terverifikasi 0600+sha256 dulu — file backup adalah file konten valid →
  restore = apply; update via patch SET/UNSET non-destruktif + `unset` eksplisit; create via
  createOrReplace → idempoten; verifikasi nilai pasca-mutasi), `verify`/`unverify` (manifest).
  Guard: target file harus == env projectId/dataset (+`--expect-*`), dokumen di manifest
  verified menolak provenance non-verified, `drafts.*` ditolak, tidak ada op delete.
- ✅ **Format & template:** `clients/content.schema.json`, `clients/verified.schema.json`,
  `clients/example.content.json` (seed demo realistis — kontak +62 800-0000-*, marker "(Contoh)"
  di field identitas agar ikut `dummy:clean --with-sanity`, durasi/jadwal ditandai "contoh —
  bukan ketetapan resmi"). `.gitignore` memperbolehkan ketiganya; `clients/zakiyatul-athfal.
  verified.json` lokal (gitignored) menandai 11 dokumen (siteSettings, homePage,
  program-montessori, 5 teacher, + 3 `program-contoh-*` yang ternyata id program
  nyata KB/TK A/TK B — **bukan dummy, jangan dihapus**) — `content:preview` pada
  file demo membuktikan `BLOCKED`.
- ✅ **npm commands:** `content:export|validate|preview|apply|verify`.
- ✅ **Docs:** `docs/CLIENT-CONTENT.md`; `docs/NEW-CLIENT.md` §3.10 menunjuk alternatif CLI.
- ✅ **Tes:** `scripts/client-content.test.mjs` — 17 kasus (deepEqual, pola secret, validasi,
  manifest round-trip, plan termasuk guard verified + skenario dummy→nyata + idempotensi,
  mutasi patch, backup = file konten valid).

## Phase 5 (lanjutan): CMS-Editable Operational Fields (jadwal/biaya/syarat)

### Completed Tasks
- ✅ **Schema Sanity opsional:** `sanity/schemas/program.ts` + `schedule`, `fee`,
  `requirements[]`; `sanity/schemas/homePage.ts` → `admission` + `requirements[]`,
  `scheduleNote`, `feeNote`. Semua opsional — owner mengisi lewat `/studio` tanpa
  menyentuh kode; kosong = tidak dirender.
- ✅ **Types/projection/resolver:** `src/types/index.ts`, `src/lib/sanity/queries.ts`,
  `src/content/defaults.ts` (nonEmpty + filter blank).
- ✅ **Render kondisional:** `program-card__meta` (Jadwal/Biaya/Syarat) per kartu
  program + kartu `admissions-info` (Syarat pendaftaran + catatan Jadwal/Biaya) di
  section Admisi; styling di `globals.css`.
- ✅ **Redirect `/ppdb` → `/#kunjung`** (permanent di `next.config.mjs`) — rute
  PPDB lama (dihapus saat redesign) kembali hidup menuju formulir kunjungan.
- ✅ **Tes + bukti:** `defaults.test.mjs` + kasus field baru; `e2e/smoke.spec.ts` +
  regresi redirect `/ppdb`; screenshot CMS→render di `docs/screenshots/cms-content/`.
- ✅ **Template contoh Studio:** `sanity/templates.ts` — `initialValueTemplate`
  "Program — template contoh" (nilai perkiraan bermarker `(contoh)`, `isActive:
  false`); hanya berlaku saat dokumen dibuat — dokumen existing tidak terisi
  otomatis. Terdaftar di `sanity.config.ts` (`schema.templates` + item desk).
- ✅ **`resolvePrograms`** di `defaults.ts` — normalisasi blank → null/[] untuk
  field opsional program; dipakai `page.tsx`.
- ✅ **Fixture integration tests:** `src/lib/sanity/cms-fixtures.test.mjs` —
  fixture Sanity dimock eksplisit (bentuk persis hasil query asli) → resolver →
  gate render + kontrak template. Edit authenticated Studio belum terverifikasi
  manual (butuh login owner; screenshot login bukan bukti alur edit).
- ✅ **Brand-guard e2e diperbaiki minimal:** `expectedSiteName()` mengikuti urutan
  `resolveSite` (NEXT_PUBLIC_SITE_NAME → CMS `siteSettings.siteName` via read-only
  query API → fallback `Sekolah Ceria`); assert identitas + anti-MXDP utuh.
  Repro gagal dengan env nyata → kini pass pada mode env-nyata dan fallback.
- ⚠️ **Visual snapshot drift (pre-existing, bukan regresi):** 3 tes
  `e2e/visual.spec.ts` (site-header 390/1440, form-card 390) gagal identik pada
  build HEAD tanpa patch ini — variansi AA font + tinggi 1px vs baseline
  committed; perlu regen baseline `npx playwright test e2e/visual.spec.ts
  --update-snapshots` pada keputusan reviewer.

### Security check (prioritas)
- ✅ Scan boolean HTML publik `mxdp.vercel.app` + `zakiyatul-athfal.pages.dev` (home, /admin,
  /dasbor, /pendaftaran/masuk, /studio): **0** pola `sbp_*`, `sb_secret_*`, JWT `eyJ*`, `sk*`,
  `re_*` — tidak ada kebocoran di HTML publik saat ini.
- ⏳ **Token Management API yang bocor dulu:** token "Supabase CLI" yang tersimpan lokal kini
  DITOLAK oleh Management API (GET /v1/projects/<ref> → 401) — konsisten dengan pencabutan/
  kedaluwarsa, tapi TIDAK membuktikan token yang bocor itu sendiri sudah dicabut. Tidak ada
  catatan revoke di repo. **Butuh owner:** cek & cabut di
  https://supabase.com/dashboard/account/tokens (hapus token lama → buat baru → `supabase login`
  ulang di mesin kerja agar `dummy-data.mjs`/`provision.mjs` jalan lagi). Jangan klaim revoked
  tanpa ini.

### Verification
- ✅ `npx tsc --noEmit` clean; `npx eslint src scripts` clean (0 error); `npm test` 356/356;
  `npm run build` semua route compile.
- ✅ `npx playwright test` full suite pada `next start` (fallback env): **102 pass,
  8 skip, 3 fail** — ketiga fail adalah snapshot `visual.spec.ts` yang TERBUKTI
  gagal identik pada build HEAD tanpa patch (drift baseline, bukan regresi).
  `smoke.spec.ts` 8/8 pada mode env-nyata DAN fallback (brand-guard kini
  mengikuti identitas CMS).
- ✅ Latihan nyata (read-only): `validate` template lolos; `preview` example.content ditolak
  guard target; `export` live → 11 dokumen; `verify` → manifest 11 id; `preview`/`apply` file
  demo → BLOCKED pada verified, `keep` dokumen lain; `apply` tanpa `--yes` → exit 2.
- ✅ Build+serve lokal dengan env Sanity nyata: beranda merender data CMS live; `/ppdb` →
  308 `/#kunjung`; preview field baru via injeksi demo sementara (direvert) membuktikan
  `program-card__meta` + `admissions-info` tampil hanya bila terisi — screenshot di
  `docs/screenshots/cms-content/`.

### Remaining gaps / needs owner
- ⏳ Revoke & rotasi token Management API (lihat di atas) + `supabase login` ulang — tanpa itu
  `dummy:*`/`provision.mjs`/migrate Management-API tidak bisa jalan.
- ⏳ `content:apply` ke dataset live belum dijalankan (butuh persetujuan mutasi spesifik) —
  hanya preview/validate/export yang dieksekusi.
- ⏳ Studio `/studio` butuh login akun Sanity owner — alur edit authenticated belum
  terverifikasi manual (tidak di-workaround); owner boleh mengisi nilai perkiraan
  lewat template "Program — template contoh" atau field langsung, wajib bermarker
  "(contoh — bukan ketetapan resmi)" sampai ada ketetapan resmi.

## 2026-12-21: Multi-Client Isolation Readiness — Provisioning Audit + Runbook Completion

### Completed
- ✅ **Audit `scripts/new-client/` vs CLI nyata** (vercel@68.6.0, sanity@6.20.0,
  supabase CLI 2.122.0): alias `project ls/add`, `env add <name> <env>` posisional,
  dan `dataset`/`--project-id` masih berfungsi tapi deprecated → migrasi ke bentuk
  kanonik (`project ls --json`, `project create`, `env add -e production`,
  `env ls -e production`, `datasets …`, `--project`).
- ✅ **Fix kebocoran kredensial provisioner** — `vercel-project` step dulu menyalin
  SEMUA var dari file env klien ke Vercel, termasuk `SUPABASE_ACCESS_TOKEN`/
  `SUPABASE_DB_PASSWORD`/`VERCEL_TOKEN`/`ADMIN_USER_PASSWORD` bila ada → sekarang
  dilewati eksplisit (`PROVISIONER_ONLY_ENV` di `lib.mjs`, dilaporkan di log);
  `check-env.mjs` mencetak INFO non-fatal untuk var tersebut.
- ✅ **Resolusi VERCEL_ORG_ID** — fallback `vercel project inspect` tidak pernah
  memuat org id → ditambah jalur `vercel link` di direktori sementara
  (`.vercel/project.json` dibaca lalu dir temp dihapus; checkout tidak disentuh).
- ✅ **`loadConfig`** — error ramah bila file config tidak memuat objek `client`.
- ✅ **Runbook `docs/NEW-CLIENT.md`** — model kepemilikan per klien (§2), pembuatan
  proyek Sanity + pengambilan API keys via Management API (§2/§3.1), langkah
  domain Resend + DNS (§3.12), pointer CLI konten (§3.10), **§6 verifikasi
  isolasi antar-klien** (tabel batas→bukti→cara + uji fungsional dua-akun), dan
  **§7 rollback & teardown** (resume idempoten, `vercel rollback`, dump DB,
  restore konten, teardown destruktif berurutan). Checklist go-live ditambah
  item isolasi + backup baseline.
- ✅ **`docs/CLIENT-CONTENT.md`** — runbook siklus konten per klien (export/
  validate/preview/apply/verify) disertakan untuk melengkapi langkah seed §3.10.
- ✅ **Tes**: 23/23 unit `scripts/new-client/` (3 kasus baru: parser
  `project ls --json`, denylist provisioner); dry-run `provision.mjs` hijau.

### Gaps (butuh akun/keputusan owner)
- `supabase projects list --output json` belum tervalidasi live (CLI lokal belum
  login); shape diasumsikan `[{id,name,…}]`.
- Verifikasi isolasi in-tenant penuh butuh dua akun uji + seed per klien
  (pola `verify-parent-rls-live.mjs` belum diparametrikan per klien).
- Keputusan model kepemilikan (akun klien vs akun operator) per klien.
- Path deploy Cloudflare Pages proxy/Workers (tenant Zakiyatul Athfal) belum
  didokumentasikan di runbook — runbook menargetkan Vercel per klien.

## Public API v1 read-only (`/api/public/v1/*`) — branch Sprazuto/lobster
- ✅ **`src/lib/public-api/`** — handler factory di atas Request/Response web
  standar (identik di front Vercel & Workers; unit-testable tanpa
  next/server): rate limit 60/mnt/IP scope `public-api` via
  `checkRateLimitDistributed` (degrade → instance-local, logged), strong ETag
  SHA-256 + `If-None-Match`→304, `Cache-Control: public, max-age=60,
  s-maxage=300, stale-while-revalidate=600`, CORS `*` tanpa credentials
  (data memang publik), envelope `{data}` / `{error:{code,message}}`, 405
  JSON untuk verb tulis.
- ✅ **`serializers.ts`** — proyeksi aman: membuang `_id`/`_type`/`_ref`/
  `isActive`/`order`/objek gambar mentah/blok PT; `{site}` di-interpolasi,
  marker `*em*` dibersihkan; `whatsappStep` mengikuti aturan homepage.
- ✅ **Routes** — `/api/public/v1` (indeks), `/site`, `/programs`,
  `/admissions`; data = `getSite()`/`resolvePrograms(getPrograms())`/
  `resolveHomePage(getHomePage())` — sumber yang sama dengan halaman.
- ✅ **Tes** — 14 unit (`index.test.mjs` + `serializers.test.mjs`) + e2e
  `public-api.spec.ts` (envelope, ETag/304, CORS, 405, higienisasi).
- ✅ **Dok** — `docs/PUBLIC-API.md`: endpoint, contoh curl, kebijakan
  CORS/cache/rate-limit/error.

## 2026-12-21: PWA Foundation

### Completed Tasks
- ✅ **Manifest dinamis** — `src/app/manifest.ts` → `/manifest.webmanifest`,
  name/short_name/theme mengikuti `getSite()` (per-klien), `theme_color` =
  anchor pastel `theme.sky`, `background_color` = canvas `#fbf7f1`,
  `display: standalone`, kategori `education`, `id/scope/start_url` = `/`.
- ✅ **Ikon PWA** — `public/icons/` digenerate dari `public/logo.png` via
  `sips`: `icon-{192,512}` (purpose `any`, alpha utuh), `maskable-{192,512}`
  (logo ±66% dalam safe zone di atas `#fbf7f1`), `apple-touch-icon.png`
  (180² padded).
- ✅ **Service worker** — `public/sw.js`: navigasi network-first tanpa
  menyimpan HTML (fallback `/offline.html`), cache-first untuk
  `/_next/static` + `/icons` + `/logo.png`, stale-while-revalidate untuk
  `/scrollcraft` + gambar `cdn.sanity.io` (trim 80 entri); `/api/*` dan
  non-GET tidak pernah diintersep. Update: `skipWaiting` + `clients.claim`
  + purge cache `mxdp-*` versi lama; HTML tak pernah ter-cache jadi worker
  baru tak bisa menyajikan markup basi.
- ✅ **Registrasi SW** — `ServiceWorkerRegister` (client component,
  `window.load`, production-only) dipasang di root layout; meta
  `appleWebApp` + `apple-touch-icon` ditambahkan di `generateMetadata`.
- ✅ **Offline shell** — `public/offline.html` mandiri (inline CSS, hanya
  `/icons/icon-192.png`), precached saat install.
- ✅ **Headers** — `/sw.js` mendapat `Cache-Control: public, max-age=0,
  must-revalidate` + `Service-Worker-Allowed: /` di `next.config.mjs`.
- ✅ **Docs** — `docs/PWA.md` merangkum arsitektur, kontrak cache, dan
  strategi update.

### Verification
- ✅ `tsc --noEmit` bersih; `eslint src` 0 error; unit 370/370; `next build` hijau.
- ✅ `e2e/pwa.spec.ts` 5/5: bentuk manifest, meta apple/theme, header sw.js,
  registrasi + fallback offline, kontrak tidak-cache untuk `/api`, `/admin`,
  `/studio`, dan HTML.
- ℹ️ `e2e/visual.spec.ts` form-card gagal lokal hanya karena widget Turnstile
  render dengan key `.env.local` nyata (+91px vs baseline pre-Turnstile) —
  env-dependent, bukan regresi; CI tanpa key tetap sesuai baseline.

## 2026-12-21: Pengumuman internal staf + rekap harian kepsek (migrasi 17)

### Completed Tasks
- ✅ **`supabase/migrations/17_staff_announcements.sql`** — tabel
  `staff_announcements` (author_staff_id, title, body, pinned, published_at,
  expires_at opsional) + RLS: kepsek/admin menulis (author/authorship dipaksa
  caller via WITH CHECK), semua staf aktif membaca jendela live, parent/anon
  0 akses. RPC `staff_announcements_feed()` (SECURITY DEFINER) memberi nama
  penulis tanpa melebarkan visibilitas direktori staf untuk guru.
- ✅ **UI /staf** — halaman `/staf/pengumuman`: papan live untuk semua staf
  (pinned di atas) + kelola penuh (buat/ubah/sematkan/hapus) untuk kepsek &
  admin; kartu pengumuman di beranda; kartu "Rekap hari ini" di dasbor
  kepsek/admin — hadir/sakit/izin/belum staf + hadir/sakit/izin/alpa/belum
  siswa, dihitung server-side dari staff_attendance + attendance_entries.
- ✅ **Live** — backup terverifikasi (sha256
  `4b095a074fa906b50da3ef78a13e3d65911e1076ba7d6031fa85a5bdc9cac208`,
  `workspaces/mxdp-app/backups/mxdp-pre-migration-17-20261221114803.json`),
  migrasi 17 diterapkan via Management API → 201; 3 pengumuman real
  (seed_tag `staff-seed-2026`) tertayang.
- ✅ **Verifikasi** — `scripts/verify-announcements-rls-live.mjs`
  (`verify:ann-rls-live`): 21/21 PASS live (kepsek CRUD, guru baca-jendela-
  live saja + tulis ditolak, parent 0 baris, anon denied);
  `verify:staf-rls-live` tetap 30/30. `tsc`/`eslint`/`npm test` (418)/
  `next build`/e2e staf hijau.

## 2026-12-21: Pengajuan Cuti/Izin Staf + Approval Kepala Sekolah (migrasi 14)

### Completed Tasks
- ✅ **`supabase/migrations/14_leave_requests.sql`** — `leave_requests`
  (kind CUTI/IZIN/SAKIT, start_date..end_date ≤62 hari, reason ≤2000,
  attachment_url opsional ≤500, status + decided_by/decided_at/
  decision_notes dengan CHECK konsistensi dua arah). RLS: pemilik
  CRUD barisnya selama PENDING (SELECT/INSERT/UPDATE/DELETE), leader
  baca semua; tanpa policy UPDATE leader — keputusan hanya via RPC.
  `staff_attendance` CHECK diperluas dengan `CUTI`.
- ✅ **`decide_leave_request(uuid,text,text)`** — SECURITY DEFINER,
  EXECUTE untuk `authenticated` saja; menolak non-leader
  (`insufficient_privilege`), non-PENDING (`no_data_found`), status di
  luar APPROVED/REJECTED. APPROVED → upsert `staff_attendance` per hari
  kerja (ISODOW<6) dengan status = kind; konflik hanya ditimpa bila
  `check_in_at IS NULL` (absen hadir tercatat tidak pernah ditimpa).
- ✅ **`/staf/cuti`** — RSC: form pengajuan (jenis, rentang tanggal,
  alasan, tautan lampiran) + riwayat + tombol batalkan untuk staf;
  antrean persetujuan + keputusan terakhir + form keputusan (catatan)
  untuk leader; admin-fallback read-only. `LeaveRequestPanel`,
  `LeaveDecisionForm` (client); `parseLeaveInput`/`countLeaveWeekdays`
  pure + teruji.
- ✅ **`scripts/staff-seed.mjs`** — seed 5 pengajuan realistis
  (2 disetujui termasuk CUTI, 2 PENDING, 1 ditolak) + penandaan
  `staff_attendance` yang mencerminkan RPC; `status`/`clean` ikut
  mencakup `leave_requests`.
- ✅ **`scripts/verify-staff-rls-live.mjs`** — +18 cek live: guru CRUD
  miliknya-saat-pending, PATCH status ditolak, decide ditolak, INSERT
  untuk staf lain ditolak, kepsek approve via RPC menandai 2 hari kerja,
  re-decide & PATCH langsung ditolak, delete atas keputusan ditolak,
  parent/anon nol.

### Verification
- ✅ `tsc --noEmit` bersih; `eslint src` 0 error; unit 420/420; `next build` hijau.
- ✅ `e2e/staf.spec.ts` 10/10 (redirect anon `/staf/cuti` + tanpa kebocoran).
- ✅ Backup pra-migrasi: `workspaces/mxdp-app/backups/mxdp-pre-migration-14-202612211148.json` (sha256 d21aa66e…).
- ✅ Migrasi 14 diterapkan ke proyek live `xfuhblvopseswfownnmf` via
  Management API — 4 policy + RLS aktif + RPC terpasang.
- ✅ `verify-staff-rls-live.mjs` live: **45/45 PASS**.
- ✅ Smoke render: guru melihat form+riwayat; kepsek melihat antrean
  2 pending + keputusan terakhir.
## 2026-12-21: Laporan Perkembangan Siswa per Periode (portal staf + dasbor orang tua)

### Completed
- ✅ **Migrasi 16** `supabase/migrations/16_progress_reports.sql`: tabel
  `progress_reports` (registration_id, rombel_id, staff_id, period, aspects
  JSONB 5 aspek PAUD, notes, status DRAFT/PUBLISHED, published_at) + RLS —
  guru CRUD scoped ke rombelnya (staff_id dipaksa miliknya, EXISTS pin
  siswa↔rombel, delete draft-only), kepsek/admin baca semua, orang tua baca
  hanya PUBLISHED untuk anak tertaut (registration_parents), anon nol.
- ✅ **UI /staf/laporan** — guru: rombel → kelas → siswa → editor
  (buat/ubah/terbit/tarik/hapus draft); leaders: indeks read-only
  school-wide + detail laporan.
- ✅ **Dasbor orang tua** — strip `Laporan Perkembangan` per kartu anak,
  collapsible `<details>` per laporan, degrade sama seperti AttendanceStrip.
- ✅ **Seed** `scripts/report-seed.mjs` — 19 baris realistis (17 terbit
  lintas 5 rombel + draft + fixture verifikasi orang tua).
- ✅ **Verify live** `scripts/verify-report-rls-live.mjs` — 27/27: guru
  scope, forge/cross-rombel ditolak, kepsek read-only, orang tua hanya
  PUBLISHED anaknya (bukan draft/milik anak lain), anon kosong.

### Verification
- ✅ `tsc --noEmit` bersih; `eslint src` 0 error; unit 419/419; `next build` hijau.
- ✅ `e2e/laporan.spec.ts` 4/4 (redirect signed-out untuk 4 rute baru).
- ✅ RLS live 27/27 positif+negatif.


## 2026-12-21: Jadwal Mengajar Mingguan (/staf/jadwal) — migrasi 15

### Completed
- ✅ **`supabase/migrations/15_teaching_schedules.sql`** — tabel
  `teaching_schedules` (staff_id, rombel_id, day_of_week 1–5 Senin–Jumat,
  start_time/end_time, subject opsional, audit + seed_tag), RLS (kepsek/admin
  CRUD penuh — surface pertama di mana kepsek menulis; guru baca jadwalnya
  sendiri + jadwal rombelnya; orang tua/anon 0 akses), trigger bentrok
  `pg_advisory_xact_lock` + overlap check (guru ATAU rombel double-booked →
  tolak; back-to-back aman), UNIQUE(rombel_id, day_of_week, start_time).
- ✅ **`/staf/jadwal`** — grid mingguan 5 kolom pastel (`jadwal.css` terpisah,
  globals.css tak disentuh): kepsek/admin toggle Per rombel/Per guru + CRUD
  via form inline + AlertDialog hapus; guru lihat "Pekan saya" + rombelnya
  (read-only). Embed staff/rombel lewat RLS (nama rekan guru → '—' untuk
  guru lain, sesuai boundary migrasi 13).
- ✅ **`scripts/schedule-seed.mjs`** — 125 baris realistis (5 rombel × 5 hari
  × 5 slot) per jenjang; seed_tag='staff-seed-2026'.
- ✅ **`scripts/verify-schedule-rls-live.mjs`** — 18/18 PASS live: kepsek
  CRUD, bentrok rombel+guru ditolak, back-to-back lolos, guru scoped +
  tanpa efek tulis (RLS 204), parent 0 baris, anon denied.

### Verification
- ✅ Live: backup `workspaces/mxdp-app/backups/mxdp-pre-migration-15-*.json`
  (sha256 fb3c8c48…) → migrasi diterapkan via Management API → seed 125
  baris → verify-schedule 18/18 + verify-staff-rls 30/30 (regresi bersih).
- ✅ tsc/eslint(0 err)/unit 418/build/e2e staf green; UI dicek real session
  (kepsek CRUD grid + guru read-only + mobile 390px tanpa overflow).

<<<<<<< HEAD
## 2026-12-21: Pesan Dua Arah Orang Tua ↔ Guru/Staf (/dasbor/pesan + /staf/pesan) — migrasi 22

### Completed
- ✅ **`supabase/migrations/22_parent_staff_messaging.sql`** — tabel
  `message_threads` (registration_id, parent_user_id, staff_id NULL=inbox
  sekolah, subject, status OPEN/CLOSED) + `messages` (sender_role
  PARENT/STAFF, sender_staff_id, body, read_at) + RLS: orang tua hanya
  thread anak tertautnya (insert dipaksa parent_user_id=auth.uid(),
  addressee divalidasi inbox/ADMIN/guru rombel anak via SECURITY DEFINER),
  guru hanya thread rombelnya yang ditujukan ke guru rombel yang sama,
  kepsek/admin semua, anon 0 grant. Thread CLOSED menolak pesan baru;
  read_at hanya bisa di-set sisi penerima dan tak bisa dikembalikan NULL.
  6 RPC feed (recipients/threads/detail/messages/unread) SECURITY DEFINER
  untuk nama tampilan yang tak bisa di-join caller.
- ✅ **Portal orang tua** — `/dasbor/pesan` (inbox + unread badge),
  `/dasbor/pesan/baru` (pilih anak→tujuan: wali kelas/guru rombel/admin),
  `/dasbor/pesan/[id]` (bubble + balas + buka/tutup + mark-read),
  badge unread di kartu Pesan dasbor.
- ✅ **Portal staf** — `/staf/pesan` inbox per peran (leader semua thread,
  guru hanya rombelnya yang dituju ke guru sesama rombel), detail + balas +
  buka/tutup, badge unread di nav staf.
- ✅ **Seed** `scripts/messages-seed.mjs` — 3 thread demo realistis
  (orangtua.dummy↔wali KB Ceria, →inbox sekolah, orangtua.dummy2↔wali
  TK A Melati) seed_tag='pesan-seed-2026'.
- ✅ **Verify live** `scripts/verify-messages-rls-live.mjs` — 41/41 PASS.

### Verification
- ✅ Backup pra-migrasi: `workspaces/mxdp-app/backups/mxdp-pre-migration-17-20261221143735.json` (sha256 0291f29f…).
- ✅ Migrasi 22 diterapkan ke proyek live via Management API; seed 3 thread.
- ✅ tsc/eslint(0 err)/unit 446/build/e2e pesan 4/4 hijau.
- ✅ RLS live 41/41 positif+negatif (parent A≠B, guru scoped rombel,
  CLOSED menolak reply, anon nol).
=======
## 2026-12-21: Halaman Legalitas Publik (/legalitas)

### Completed
- ✅ **Tipe Sanity `legalDocument`** (`sanity/schemas/legalDocument.ts`) —
  `title` wajib; `summary`, `documentNumber`, `issuer`, `issuedDate`,
  `order` opsional (kosong = tidak dirender); `file` = berkas asli
  (PDF/gambar) yang diunggah owner; `provenance` internal mengikuti pola
  contoh/terverifikasi. Muncul otomatis di desk structure Studio.
- ✅ **Halaman `/legalitas`** — kartu unduh per dokumen. `file` terisi →
  badge "Dokumen asli" + unduh berkas; `file` kosong → badge "Data
  registry" + unduh **PDF "Ringkasan Data Registry"** yang dibuat otomatis
  dari field registry (`/legalitas/ringkasan/[id]`, generator tanpa
  dependensi di `src/lib/legal-pdf.ts`). Berlabel jelas sebagai data —
  tidak pernah mengaku pindai dokumen. Status kosong sopan bila belum ada
  dokumen terbit.
- ✅ **Render kondisional** — tautan "Legalitas" di footer (kolom
  Jelajahi) dan tautan di bagian Profil beranda hanya muncul bila ada
  minimal satu dokumen terbit. `/legalitas` masuk sitemap.
- ✅ **Resolver** `src/lib/legal.ts` — normalisasi + strip provenance;
  `formatLegalDate` (id-ID); `ringkasanFileName` (slug ASCII).
- ✅ **Seed** `scripts/update-legalitas.mjs` — backup dataset penuh ke
  `_backups/zakiyatul-athfal/sanity-dataset-20261221-pre-legalitas.json`
  (42 docs) lalu `createOrReplace` 4 dokumen terverifikasi: SK pendirian
  421.1/1179.2-Disdik/2021 (15 Apr 2021), akreditasi B, NPSN 70010575,
  yayasan Sarimekar Sejahtera. Semua `provenance: terverifikasi`, `file`
  dibiarkan kosong.
- ✅ **Tanpa migrasi Supabase** — murni Sanity + kode front.

### Verification
- ✅ tsc bersih, eslint 0 error, unit 451/451 (termasuk 12 kasus baru:
  resolver/schema legal + struktur & label PDF ringkasan).
- ✅ e2e `legalitas.spec.ts` — render tanpa overflow/console error, badge
  Dokumen asli vs Data registry, route ringkasan 200+PDF / id asing 404.
>>>>>>> a5f1b5b (feat(web): halaman legalitas publik dengan kartu unduh CMS)
