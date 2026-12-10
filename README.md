# Creative Online Typing Test

A static web app for Creative Institute of Computer Education, Nohar. Frontend hosting: Netlify. Authentication and database: Supabase.

## Included features
- Student registration and email/password login
- Admin role and paragraph management
- Hindi and English paragraphs
- 1, 5, 10 and 15 minute tests
- Auto-submit when the timer ends
- Gross WPM, net WPM, accuracy and character mistake calculation
- Daily, weekly, monthly and overall leaderboard
- Student result history
- Responsive layout for desktop and mobile

## 1. Create Supabase project
1. Open https://supabase.com/ and create a project.
2. In the project, open **SQL Editor**.
3. Open `schema.sql` from this folder, copy all SQL, paste it into SQL Editor and click **Run**.
4. Open **Project Settings > API** (or API Keys).
5. Copy the Project URL and the `anon` / publishable public key.

## 2. Configure the website
1. Open `config.js`.
2. Replace `YOUR_SUPABASE_PROJECT_URL` with your Supabase Project URL.
3. Replace `YOUR_SUPABASE_ANON_KEY` with the anon/public key.
4. Save the file.

Never put a Supabase `service_role` / secret key in browser files.

## 3. Create your admin account
1. Deploy the website and open its URL.
2. Choose **Student Registration** and register your own account.
3. Confirm your email if Supabase email confirmation is enabled.
4. In Supabase, open **SQL Editor** and run this command after replacing the email:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'YOUR_EMAIL');
   ```
5. Sign out and sign in again. The Admin Panel tab should appear.

## 4. Deploy to Netlify (simple drag-and-drop)
1. Extract `creative-typing-test.zip` on your computer.
2. Open https://app.netlify.com/ and choose **Add new project** / **Deploy manually** (wording may vary).
3. Drag the extracted `creative-typing-test` folder (the folder containing `index.html`) into the deploy area. You can also drag a ZIP if Netlify's deploy area accepts it.
4. Wait for deployment. Open the generated `*.netlify.app` URL.

If you already created an empty Netlify app, open it and use the deploy/upload option to upload the extracted site folder.

## 5. Important notes
- Netlify hosts the frontend only. Supabase stores users, paragraphs and results.
- Keep the project URL and anon/public key in `config.js`; this public key is designed for browser use when Row Level Security is correctly enabled.
- Do not share the Supabase service-role key.
- For a real public leaderboard, authenticated users can see student display names and test scores. Avoid storing unnecessary personal information.
- The current starter uses character-by-character comparison and WPM = characters / 5 / minutes. Net WPM is based on correct characters minus errors. If your institute uses a different official marking formula, it can be adjusted.
- This starter is a foundation. Before a high-stakes exam, add server-side validation, anti-cheating controls, rate limits and stronger result integrity checks. Browser-calculated scores can be manipulated by a technically skilled user.
- Supabase free-plan quotas and Netlify free-plan limits apply and can change over time.
