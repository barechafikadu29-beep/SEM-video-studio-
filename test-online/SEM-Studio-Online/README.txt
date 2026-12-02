SEM STUDIO ONLINE — FIRST CLOUD-CONNECTED VERSION

PUBLISH
1. Extract this ZIP file.
2. Publish the folder's index.html using an HTTPS static host (for example, Netlify Drop).
3. Copy the published HTTPS address. In Supabase Dashboard > Authentication > URL Configuration, set Site URL to that address and add it to Redirect URLs.
4. Open the published HTTPS website.

ACCOUNT AND DATA
5. Select Create account, enter your email and a password of at least 6 characters.
6. If email confirmation is enabled, confirm the email and then sign in.
7. To move your existing SEM Studio data, open the old app, choose Settings > Export workspace backup. In the new app, choose Settings > Import old backup. The imported records will sync to your cloud account.
8. On your phone or another computer, open the same published HTTPS address and sign in with the same account.

IMPORTANT
- This version syncs episode scripts, content plans, and media-library records to Supabase.
- Media records store a URL/filename; uploading large video files to cloud storage is not included yet.
- The approval queue changes script status only. Nothing is published to TikTok, YouTube, Facebook, or Instagram.
- AI script generation, translation, voice/video rendering, and automatic social publishing are not connected yet.
- Keep your account password private. The browser app contains only the public publishable API key; never add a Supabase secret/service-role key to this file.
