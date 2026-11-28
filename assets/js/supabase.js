import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Replace these with your Supabase project's Project URL and publishable key.
// Never put a service_role or secret key in browser code.
const SUPABASE_URL = "https://ogaisvyonvfgiwurhzrn.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable__gEnlEVGCUfYGNNbSZp6og_Lr2sWRW0";

export const isConfigured = !SUPABASE_URL.startsWith("YOUR_") &&
  !SUPABASE_PUBLISHABLE_KEY.startsWith("YOUR_");

export const supabase = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;

export const MEDIA_BUCKET = "vault-media";
