/* Row shapes mirror supabase/migrations/08_daily_activities.sql
   column-for-column; keep in sync with the migration. */

export const ACTIVITY_STATUSES = ['DRAFT', 'PUBLISHED'] as const
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number]

/* Admin-side row (service role reads all columns). `created_by` is the
   authoring admin's auth.users id — audit only, never rendered to parents. */
export interface ActivityPost {
  id: string
  created_at: string
  updated_at: string
  activity_date: string
  title: string
  body: string
  status: ActivityStatus
  published_at: string | null
  created_by: string | null
}

export interface ActivityPostTarget {
  post_id: string
  registration_id: string
}

/* Exactly the columns migration 08 grants to the `authenticated` role on
   public.activity_posts — selecting anything else errors at PostgREST. RLS
   guarantees every row a parent sees is PUBLISHED and targeted at one of
   their explicitly linked registrations. */
export interface ParentActivity {
  id: string
  created_at: string
  activity_date: string
  title: string
  body: string
  status: ActivityStatus
  published_at: string | null
}

/* A post joined with the linked-registration ids a parent can see it
   targets — used to label "untuk: <anak>" chips on /dasbor without ever
   exposing other families' registrations. */
export interface ParentActivityView extends ParentActivity {
  childNames: string[]
}
