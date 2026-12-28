
const SUPABASE_URL = window.SECURECARE_CONFIG.supabaseUrl;
const SUPABASE_KEY = window.SECURECARE_CONFIG.supabaseKey;

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);
