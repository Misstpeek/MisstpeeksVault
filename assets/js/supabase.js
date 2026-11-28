import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Replace these with your Supabase project's Project URL and publishable key.
// Never put a service_role or secret key in browser code.
const SUPABASE_URL = "YOUR_SUPABASE_PROJECT_URL";
const SUPABASE_PUBLISHABLE_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";

export const isConfigured = !SUPABASE_URL.startsWith("YOUR_") &&
  !SUPABASE_PUBLISHABLE_KEY.startsWith("YOUR_");

export const supabase = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;

export const MEDIA_BUCKET = "vault-media";
