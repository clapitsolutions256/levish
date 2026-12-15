// Uploads the Android app to storage, where the website's "Download app" button points.
// Run: node --env-file=.env scripts/upload-app-apk.mjs ~/Desktop/Levish.apk
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const file = process.argv[2];
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { db: { schema: process.env.SUPABASE_SCHEMA }, auth: { persistSession: false } });
const bucket = process.env.SUPABASE_BUCKET;
const path = 'app/Levish.apk';
const result = await db.storage.from(bucket).upload(path, readFileSync(file), { contentType: 'application/vnd.android.package-archive', cacheControl: '300', upsert: true });
if (result.error) throw result.error;
console.log(db.storage.from(bucket).getPublicUrl(path).data.publicUrl);
