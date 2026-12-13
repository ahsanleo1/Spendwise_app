# Spendwise - setup (about 15 minutes)
1. Supabase > SQL Editor > paste supabase/schema.sql > Run.
2. Supabase > Authentication > Providers > Email > turn OFF "Confirm email" (easier testing).
3. Supabase > Project Settings > API: copy Project URL and anon/publishable key.
4. Upload this folder to a new GitHub repo.
5. vercel.com > Add New Project > import the repo > Environment Variables:
   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY > Deploy.
6. Supabase > Authentication > URL Configuration: set Site URL to your Vercel URL.
